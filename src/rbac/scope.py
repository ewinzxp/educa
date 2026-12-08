"""数据权限：四档范围折叠 + 六类资源的 SQL 片段构造器（数据权限-plan）。

本模块交付的是**库**，不是端点。调用形态固定三步：

    scope = resolve_scope_context(session, user_id, institution_id)
    apply_scope(scope, "order", where, params, "o")     # 列表与计数共用同一份条件
    assert_visible(session, scope, "order", order_id, ErrorCode.NOT_FOUND)

三条不可让步的规则：
- 范围外对外表现为 **404**，不是 403（D-05：不泄露资源存在性）。
- 归属链断裂（孤儿数据）→ 404，不得 500，不得放行（FR-IAM-24）。
- `campus` 档的校区集合必须由「授予 → 校区 → 所属机构 = 当前机构」推导，
  不能只比 `campus_id`：两个机构可以有同号校区，混算即跨机构泄露（FR-IAM-22）。

与计划书的两处实现差异（已登记在交付说明里）：
1. 计划说 `self` 档「不返回片段、由调用方追加 `user_id`」。实现改为**直接返回归属片段**：
   漏调用的后果是越权，多一层默认保护的代价为零。`self_clause()` 仍然保留。
2. `scope_count` 的入参从「完整 SQL 字符串」改为 `(from_sql, where, params)`：
   计划书假设全局连接与字符串拼接，本工程用显式会话 + 条件列表，才能保证
   「列表与计数同口径」不是靠人记得复制。
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from dataclasses import dataclass
from enum import StrEnum
from typing import Any

from sqlalchemy.orm import Session

import config
from core.error_codes import ErrorCode
from core.errors import not_found

from . import audit
from .authz import AuthContext, get_cached_context
from .role_matrix import SCOPE_RANK


class ScopeTier(StrEnum):
    SELF = "self"
    CAMPUS = "campus"
    INSTITUTION = "institution"
    ALL = "all"


@dataclass(frozen=True, slots=True)
class ScopeContext:
    user_id: int
    tier: ScopeTier
    institution_ids: frozenset[int]
    campus_ids: frozenset[int]
    degraded: bool = False
    degrade_reason: str | None = None


def tier_allows(scope: ScopeContext, required: ScopeTier) -> bool:
    """档位包含关系：all ⊇ institution ⊇ campus ⊇ self。"""
    return SCOPE_RANK[str(scope.tier)] >= SCOPE_RANK[str(required)]


# --------------------------------------------------------------------------- #
# 上下文折叠
# --------------------------------------------------------------------------- #


def resolve_scope_context(
    session: Session, user_id: int, institution_id: int | None = None
) -> ScopeContext:
    """把授予记录折叠成可直接用于过滤的范围上下文。

    `campus` 授予的机构由 `grant.institution_id`（解析时已由 `org_campus` 反查）给出，
    这里再与当前上下文机构比对一次：只有属于**当前机构**的校区才进 `campus_ids`。
    """
    context: AuthContext = get_cached_context(
        session, user_id, institution_id, require_role=False
    )
    tier = ScopeTier(context.scope_type)
    if tier is ScopeTier.ALL:
        return ScopeContext(
            user_id=user_id,
            tier=ScopeTier.ALL,
            institution_ids=frozenset(),
            campus_ids=frozenset(),
        )

    institution_ids: set[int] = set()
    campus_ids: set[int] = set()
    for grant in context.grants:
        if grant.scope_type == "institution":
            institution_ids.add(grant.scope_id)
            continue
        if grant.scope_type != "campus" or grant.institution_id is None:
            continue
        # 校区必须反查得到所属机构，且与当前机构一致才计入：
        # 两个机构下可能存在同号校区，不校验会把别家校区并进来。
        institution_ids.add(grant.institution_id)
        if grant.institution_id == context.institution_id:
            campus_ids.add(grant.scope_id)

    if tier is ScopeTier.SELF:
        return ScopeContext(
            user_id=user_id,
            tier=ScopeTier.SELF,
            institution_ids=frozenset(),
            campus_ids=frozenset(),
        )

    if tier is ScopeTier.CAMPUS and not campus_ids:
        # 有 campus 档却推导不出校区：校区已删或跨机构。退化为机构档，绝不放开成「全部」。
        return ScopeContext(
            user_id=user_id,
            tier=ScopeTier.INSTITUTION,
            institution_ids=frozenset(institution_ids),
            campus_ids=frozenset(),
            degraded=True,
            degrade_reason="campus_grant_without_campus",
        )

    return ScopeContext(
        user_id=user_id,
        tier=tier,
        institution_ids=frozenset(institution_ids),
        campus_ids=frozenset(campus_ids),
    )


# --------------------------------------------------------------------------- #
# 片段构造
# --------------------------------------------------------------------------- #

ALIAS_FALLBACK = "t"


def _placeholder() -> str:
    """位置占位符随方言走：SQLite 是 `?`，MySQL 是 `%s`。

    片段会被拼进调用方的 `WHERE`，用驱动层占位符才能同时兼容两者；改用 SQLAlchemy
    命名参数则要求调用方重写整条 SQL。
    """
    return "?" if config.database_url().startswith("sqlite") else "%s"


def _in_clause(column: str, values: Sequence[int]) -> tuple[str, list[Any]]:
    if not values:
        return "1 = 0", []
    placeholders = ", ".join([_placeholder()] * len(values))
    return f"{column} IN ({placeholders})", [int(value) for value in values]


def _institutions(scope: ScopeContext, alias: str) -> tuple[str, list[Any]]:
    return _in_clause(f"{alias}.institution_id", sorted(scope.institution_ids))


def _via_order_item(
    scope: ScopeContext,
    alias: str,
    *,
    item_column: str,
    resource_column: str,
    target: str,
    values: Sequence[int],
) -> tuple[str, list[Any]]:
    """经 `order_item → series_cohort` 的归属链路（`campus` / `institution` 两档共用）。

    `item_column` 是 `order_item` 侧列，`resource_column` 是当前资源侧列。两者写错会
    变成「永远不命中」或「命中别的行」，因此每个调用点都显式传，不用默认值。
    """
    clause, params = _in_clause(f"sc.{target}", values)
    sql = (
        "EXISTS (SELECT 1 FROM order_item oi "
        "JOIN series_cohort sc ON sc.id = oi.cohort_id "
        f"WHERE oi.{item_column} = {alias}.{resource_column} AND {clause})"
    )
    return sql, params


def order_scope_clause(scope: ScopeContext, alias: str = "o") -> tuple[str, list[Any]]:
    if scope.tier is ScopeTier.ALL:
        return "1 = 1", []
    if scope.tier is ScopeTier.INSTITUTION:
        return _institutions(scope, alias)
    if scope.tier is ScopeTier.CAMPUS:
        return _via_order_item(
            scope,
            alias,
            item_column="order_id",
            resource_column="id",
            target="campus_id",
            values=sorted(scope.campus_ids),
        )
    return f"{alias}.user_id = {_placeholder()}", [scope.user_id]


def payment_scope_clause(scope: ScopeContext, alias: str = "p") -> tuple[str, list[Any]]:
    if scope.tier is ScopeTier.ALL:
        return "1 = 1", []
    if scope.tier is ScopeTier.INSTITUTION:
        clause, params = _in_clause("o.institution_id", sorted(scope.institution_ids))
        return (
            f'EXISTS (SELECT 1 FROM "order" o WHERE o.id = {alias}.order_id AND {clause})',
            params,
        )
    if scope.tier is ScopeTier.CAMPUS:
        clause, params = _in_clause("sc.campus_id", sorted(scope.campus_ids))
        # SQL 拆成多行只为可读，但必须显式加括号：无括号的隐式拼接
        # 与「漏写逗号的两个元组元素」写法完全相同，读代码时无法区分。
        return (
            (
                'EXISTS (SELECT 1 FROM "order" o '
                "JOIN order_item oi ON oi.order_id = o.id "
                "JOIN series_cohort sc ON sc.id = oi.cohort_id "
                f"WHERE o.id = {alias}.order_id AND {clause})"
            ),
            params,
        )
    return (
        (
            'EXISTS (SELECT 1 FROM "order" o WHERE o.id = '
            f"{alias}.order_id AND o.user_id = {_placeholder()})"
        ),
        [scope.user_id],
    )


def refund_scope_clause(scope: ScopeContext, alias: str = "r") -> tuple[str, list[Any]]:
    if scope.tier is ScopeTier.ALL:
        return "1 = 1", []
    if scope.tier is ScopeTier.INSTITUTION:
        return _institutions(scope, alias)
    if scope.tier is ScopeTier.CAMPUS:
        return _via_order_item(
            scope,
            alias,
            item_column="id",
            resource_column="order_item_id",
            target="campus_id",
            values=sorted(scope.campus_ids),
        )
    return f"{alias}.user_id = {_placeholder()}", [scope.user_id]


def ticket_scope_clause(scope: ScopeContext, alias: str = "s") -> tuple[str, list[Any]]:
    if scope.tier is ScopeTier.ALL:
        return "1 = 1", []
    if scope.tier is ScopeTier.INSTITUTION:
        own, own_params = _institutions(scope, alias)
        chain, chain_params = _via_order_item(
            scope,
            alias,
            item_column="id",
            resource_column="order_item_id",
            target="institution_id",
            values=sorted(scope.institution_ids),
        )
        # 工单自身机构列优先；为空（历史数据）时回退到链路，两者都缺才算范围外。
        return (
            f"({own} OR ({alias}.institution_id IS NULL AND {chain}))",
            own_params + chain_params,
        )
    if scope.tier is ScopeTier.CAMPUS:
        return _via_order_item(
            scope,
            alias,
            item_column="id",
            resource_column="order_item_id",
            target="campus_id",
            values=sorted(scope.campus_ids),
        )
    return f"{alias}.user_id = {_placeholder()}", [scope.user_id]


def cohort_scope_clause(scope: ScopeContext, alias: str = "c") -> tuple[str, list[Any]]:
    if scope.tier is ScopeTier.ALL:
        return "1 = 1", []
    if scope.tier is ScopeTier.INSTITUTION:
        return _institutions(scope, alias)
    if scope.tier is ScopeTier.CAMPUS:
        return _in_clause(f"{alias}.campus_id", sorted(scope.campus_ids))
    return (
        (
            "EXISTS (SELECT 1 FROM student_cohort_rel r "
            f"WHERE r.cohort_id = {alias}.id AND r.user_id = {_placeholder()})"
        ),
        [scope.user_id],
    )


def _session_to_cohort(alias: str, session_column: str) -> str:
    return (
        "EXISTS (SELECT 1 FROM series_cohort_session ses "
        "JOIN series_cohort_course scc ON scc.id = ses.series_cohort_course_id "
        "JOIN series_cohort sc ON sc.id = scc.cohort_id "
        f"WHERE ses.id = {alias}.{session_column} AND "
    )


def learning_scope_clause(
    scope: ScopeContext, alias: str = "l", session_column: str = "session_id"
) -> tuple[str, list[Any]]:
    """学习记录（播放/作业/考试）：经 `session → 班次课程 → 班次`。"""
    prefix = _session_to_cohort(alias, session_column)
    if scope.tier is ScopeTier.ALL:
        return "1 = 1", []
    if scope.tier is ScopeTier.INSTITUTION:
        clause, params = _in_clause("sc.institution_id", sorted(scope.institution_ids))
        return f"{prefix}{clause})", params
    if scope.tier is ScopeTier.CAMPUS:
        clause, params = _in_clause("sc.campus_id", sorted(scope.campus_ids))
        return f"{prefix}{clause})", params
    clause, params = _in_clause("r.user_id", [scope.user_id])
    return (
        (
            f"{prefix}EXISTS (SELECT 1 FROM student_cohort_rel r "
            f"WHERE r.cohort_id = sc.id AND {clause}))"
        ),
        params,
    )


def attendance_scope_clause(scope: ScopeContext, alias: str = "a") -> tuple[str, list[Any]]:
    """考勤表自带 `cohort_id`，不必经课次，少两层 JOIN。"""
    if scope.tier is ScopeTier.ALL:
        return "1 = 1", []
    if scope.tier is ScopeTier.INSTITUTION:
        clause, params = _in_clause("sc.institution_id", sorted(scope.institution_ids))
        return (
            (
                "EXISTS (SELECT 1 FROM series_cohort sc "
                f"WHERE sc.id = {alias}.cohort_id AND {clause})"
            ),
            params,
        )
    if scope.tier is ScopeTier.CAMPUS:
        clause, params = _in_clause("sc.campus_id", sorted(scope.campus_ids))
        return (
            (
                "EXISTS (SELECT 1 FROM series_cohort sc "
                f"WHERE sc.id = {alias}.cohort_id AND {clause})"
            ),
            params,
        )
    clause, params = _in_clause("r.user_id", [scope.user_id])
    return (
        (
            "EXISTS (SELECT 1 FROM student_cohort_rel r "
            f"WHERE r.cohort_id = {alias}.cohort_id AND {clause})"
        ),
        params,
    )


SCOPE_CLAUSES: dict[str, Callable[..., tuple[str, list[Any]]]] = {
    "order": order_scope_clause,
    "payment": payment_scope_clause,
    "refund": refund_scope_clause,
    "ticket": ticket_scope_clause,
    "cohort": cohort_scope_clause,
    "learning": learning_scope_clause,
    "attendance": attendance_scope_clause,
}

#: 资源名 → 物理表，供存在性判定使用（`order` 是关键字，必须带双引号）。
RESOURCE_TABLES: dict[str, str] = {
    "order": '"order"',
    "payment": "payment_record",
    "refund": "refund_request",
    "ticket": "service_ticket",
    "cohort": "series_cohort",
}


def self_clause(
    scope: ScopeContext, alias: str = ALIAS_FALLBACK, column: str = "user_id"
) -> tuple[str, list[Any]]:
    """恒返回归属条件，不因 `tier` 而改变（FR-IAM-19）。"""
    return f"{alias}.{column} = {_placeholder()}", [scope.user_id]


def require_self_ownership(
    scope: ScopeContext, owner_user_id: int, not_found_code: ErrorCode | str
) -> None:
    """详情类端点的归属校验：不符一律 404。"""
    if owner_user_id != scope.user_id:
        raise not_found(not_found_code, "资源不存在或无权访问")


# --------------------------------------------------------------------------- #
# 拼装与判定
# --------------------------------------------------------------------------- #


def apply_scope(
    scope: ScopeContext,
    resource: str,
    where: list[str],
    params: list[Any],
    alias: str = ALIAS_FALLBACK,
) -> None:
    """**原地**追加片段与参数，供列表与计数共用同一份 `where`。

    返回副本的话，调用方很容易只用一份，导致「列表过滤了、total 没过滤」——
    这是 FR-IAM-23 最常见的失败形态。
    """
    clause, clause_params = SCOPE_CLAUSES[resource](scope, alias)
    where.append(clause)
    params.extend(clause_params)


def exec_sql(session: Session, sql: str, params: Sequence[Any]) -> list[Any]:
    """按驱动层占位符执行参数化 SQL（不拼字符串，NFR-09）。"""
    return list(session.connection().exec_driver_sql(sql, tuple(params)).fetchall())


def scope_count(
    session: Session,
    scope: ScopeContext,
    resource: str,
    from_sql: str,
    where: list[str] | None = None,
    params: list[Any] | None = None,
    alias: str = ALIAS_FALLBACK,
) -> int:
    """`from_sql` 形如 `"order t"`；`where`/`params` 与列表查询**同一个列表对象**。"""
    conditions = list(where or [])
    values = list(params or [])
    apply_scope(scope, resource, conditions, values, alias)
    sql = f"SELECT COUNT(*) FROM {from_sql}"
    if conditions:
        sql += " WHERE " + " AND ".join(conditions)
    rows = exec_sql(session, sql, values)
    return int(rows[0][0]) if rows else 0


def visibility_exists_sql(resource: str, id_column: str = "id") -> str:
    """存在性判定骨架（不含范围条件），供 `assert_visible` 与排障使用。"""
    table = RESOURCE_TABLES[resource]
    return (
        f"SELECT 1 FROM {table} {ALIAS_FALLBACK} "
        f"WHERE {ALIAS_FALLBACK}.{id_column} = {_placeholder()} AND "
    )


def is_visible(
    session: Session, scope: ScopeContext, resource: str, resource_id: int
) -> bool:
    where = [visibility_exists_sql(resource)]
    params: list[Any] = [resource_id]
    apply_scope(scope, resource, where, params, ALIAS_FALLBACK)
    return bool(exec_sql(session, " ".join(where) + " LIMIT 1", params))


def _cohort_campus_is_null(session: Session, resource: str, resource_id: int) -> bool:
    """该资源所属班次的 `campus_id` 是否为空（线上班次）。"""
    placeholder = _placeholder()
    queries: dict[str, str] = {
        "order": (
            "SELECT sc.campus_id FROM order_item oi "
            "JOIN series_cohort sc ON sc.id = oi.cohort_id "
            f"WHERE oi.order_id = {placeholder} LIMIT 1"
        ),
        "payment": (
            'SELECT sc.campus_id FROM "order" o '
            "JOIN order_item oi ON oi.order_id = o.id "
            "JOIN series_cohort sc ON sc.id = oi.cohort_id "
            f"WHERE o.id = {placeholder} LIMIT 1"
        ),
        "refund": (
            "SELECT sc.campus_id FROM refund_request r "
            "JOIN order_item oi ON oi.id = r.order_item_id "
            "JOIN series_cohort sc ON sc.id = oi.cohort_id "
            f"WHERE r.id = {placeholder} LIMIT 1"
        ),
        "ticket": (
            "SELECT sc.campus_id FROM service_ticket t "
            "JOIN order_item oi ON oi.id = t.order_item_id "
            "JOIN series_cohort sc ON sc.id = oi.cohort_id "
            f"WHERE t.id = {placeholder} LIMIT 1"
        ),
        "cohort": f"SELECT c.campus_id FROM series_cohort c WHERE c.id = {placeholder}",
    }
    sql = queries.get(resource)
    if sql is None:
        return False
    rows = exec_sql(session, sql, [resource_id])
    if not rows:
        return False
    return rows[0][0] is None


def assert_visible(
    session: Session,
    scope: ScopeContext,
    resource: str,
    resource_id: int,
    not_found_code: ErrorCode | str,
) -> None:
    """资源在范围内则返回，否则 404；归属链断裂同样是 404。

    `campus` 档的两段判定（Task 7）：先按校区判；未命中且所属班次 `campus_id` 为空
    （线上班次）时，退化为 `institution` 档再判一次，并写一条降级审计。
    """
    if is_visible(session, scope, resource, resource_id):
        return
    if scope.tier is ScopeTier.CAMPUS and _cohort_campus_is_null(session, resource, resource_id):
        institution_scope = ScopeContext(
            user_id=scope.user_id,
            tier=ScopeTier.INSTITUTION,
            institution_ids=scope.institution_ids,
            campus_ids=frozenset(),
            degraded=True,
            degrade_reason="cohort_campus_null",
        )
        if is_visible(session, institution_scope, resource, resource_id):
            audit.record_scope_downgrade(
                user_id=scope.user_id,
                resource=resource,
                resource_id=resource_id,
                institution_id=next(iter(sorted(scope.institution_ids)), None),
            )
            return
    raise not_found(not_found_code, "资源不存在或无权访问")
