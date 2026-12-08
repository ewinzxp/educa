"""权限集解析与缓存 —— 全系统唯一做授权决策的地方（鉴权执行引擎-plan Task 1~3）。

三个设计要点：

1. **一次查询**：从 `sys_user` 出发 `LEFT JOIN` 到授予、角色、角色权限、权限点、校区，
   一次往返拿到「身份是否有效 + 角色 + 权限点 + 授予所属机构」。不做「先查角色再逐个
   查权限」的循环（N 次往返，NFR-05 不允许）。
2. **权限集以库中授予为准**：`role_matrix.ROLE_PERMISSIONS` 只用于种子导入与测试断言，
   判定过程**不读**它。否则「改了表不生效」会成为第二套事实源（D7 同理：超管也走表）。
3. **缓存键是 `(user_id, institution_id)`**：多机构用户在两机构下的权限集不同，
   只按 `user_id` 缓存会把 A 机构的权限带进 B 机构。
"""

from __future__ import annotations

import threading
import time
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy import and_, select
from sqlalchemy.orm import Session

import config
from core.error_codes import ErrorCode
from core.errors import forbidden, not_found
from db.models import (
    OrgCampus,
    OrgInstitution,
    SysPermission,
    SysRole,
    SysRolePermission,
    SysUser,
    SysUserRole,
)

from .permissions import Permission, permission_by_code
from .role_matrix import SCOPE_RANK

# --------------------------------------------------------------------------- #
# 数据结构
# --------------------------------------------------------------------------- #


@dataclass(frozen=True, slots=True)
class GrantRef:
    """一条生效授予的投影。"""

    grant_id: int
    role_code: str
    scope_type: str
    scope_id: int
    institution_id: int | None


@dataclass(frozen=True, slots=True)
class AuthContext:
    user_id: int
    institution_id: int | None
    role_codes: tuple[str, ...]
    permissions: frozenset[Permission]
    scope_type: str
    grants: tuple[GrantRef, ...] = field(default_factory=tuple)
    version: int = 0

    def has(self, permission: Permission) -> bool:
        return permission in self.permissions

    @property
    def is_platform_admin(self) -> bool:
        return "platform_admin" in self.role_codes


# --------------------------------------------------------------------------- #
# 解析
# --------------------------------------------------------------------------- #


def _grant_query():
    """用户 + 生效授予 + 角色 + 权限点 + 授予所属机构，一次连接取全。

    刻意不写返回注解：`Select` 的泛型参数是逐列类型（`Unpack[_Ts]`）且不变（invariant），
    写成 `Select[Any]` 会被判为「单列」而与实际 8 列不符，写全 8 个 `Any` 只是噪音。
    由调用方 `.all()` 处推断即可。
    """
    return (
        select(
            SysUser.id.label("user_id"),
            SysUser.yn.label("user_yn"),
            SysUserRole.id.label("grant_id"),
            SysUserRole.scope_type.label("grant_scope_type"),
            SysUserRole.scope_id.label("grant_scope_id"),
            SysRole.role_code.label("role_code"),
            SysPermission.permission_code.label("permission_code"),
            OrgCampus.institution_id.label("campus_institution_id"),
        )
        .select_from(SysUser)
        .outerjoin(
            SysUserRole,
            and_(
                SysUserRole.user_id == SysUser.id,
                SysUserRole.revoked_at == config.REVOKED_SENTINEL,
            ),
        )
        .outerjoin(
            SysRole,
            and_(SysRole.id == SysUserRole.role_id, SysRole.yn == 1),
        )
        .outerjoin(SysRolePermission, SysRolePermission.role_id == SysRole.id)
        .outerjoin(
            SysPermission,
            and_(SysPermission.id == SysRolePermission.permission_id, SysPermission.yn == 1),
        )
        .outerjoin(
            OrgCampus,
            and_(OrgCampus.id == SysUserRole.scope_id, SysUserRole.scope_type == "campus"),
        )
    )


def _load_rows(session: Session, user_id: int) -> list[Any]:
    return list(session.execute(_grant_query().where(SysUser.id == user_id)).all())


def _grant_institution(row: Any) -> int | None:
    scope_type = row.grant_scope_type
    if scope_type == "campus":
        return row.campus_institution_id
    if scope_type == "institution":
        return int(row.grant_scope_id)
    return None


def pick_default_institution(grants: tuple[GrantRef, ...] | list[GrantRef]) -> int | None:
    """未指定机构上下文时取**最窄**的机构（FR-IAM-18）。

    优先级：有 `campus` 授予 → 该校区所属机构；否则有 `institution` 授予 → 该机构；
    否则 `None`（`self` / `all` 档不属于任何机构上下文）。
    多个候选时取 ID 最小者，保证同一请求集合下结果稳定。
    """
    campus_institutions = sorted(
        {
            grant.institution_id
            for grant in grants
            if grant.scope_type == "campus" and grant.institution_id is not None
        }
    )
    if campus_institutions:
        return campus_institutions[0]
    institution_scopes = sorted(
        {grant.scope_id for grant in grants if grant.scope_type == "institution"}
    )
    if institution_scopes:
        return institution_scopes[0]
    return None


def _institutions_from_grants(grants: list[GrantRef]) -> tuple[int, ...]:
    return tuple(
        sorted({grant.institution_id for grant in grants if grant.institution_id is not None})
    )


def _assert_institution_exists(session: Session, institution_id: int) -> None:
    """`X-Institution-Id` 指到不存在的机构时拒绝。

    只在这一处做，不放进 `_load_rows` 的主查询：那个查询按用户出发表，加
    `org_institution` 的过滤会把「用户存在但机构不存在」变成一个更难解释的空结果集。
    """
    found = session.execute(
        select(OrgInstitution.id).where(
            OrgInstitution.id == institution_id, OrgInstitution.yn == 1
        )
    ).scalar_one_or_none()
    if found is None:
        raise forbidden(
            ErrorCode.INVALID_INSTITUTION_CONTEXT,
            f"机构 {institution_id} 不存在或已停用",
        )


def _filter_by_institution(
    grants: list[GrantRef], institution_id: int | None
) -> list[GrantRef]:
    """保留「所属机构等于上下文」与「无所属机构」的授予。

    后者是 `self` / `all` 档：它们的语义不绑定机构，任何上下文下都生效。
    """
    if institution_id is None:
        return [grant for grant in grants if grant.institution_id is None]
    return [
        grant
        for grant in grants
        if grant.institution_id is None or grant.institution_id == institution_id
    ]


def _aggregate_scope_type(grants: list[GrantRef]) -> str:
    if any(grant.scope_type == "all" for grant in grants):
        return "all"
    if not grants:
        return "self"
    return max((grant.scope_type for grant in grants), key=lambda item: SCOPE_RANK[item])


def resolve_auth_context(
    session: Session,
    user_id: int,
    institution_id: int | None = None,
    *,
    require_role: bool = True,
) -> AuthContext:
    """解析用户的角色与权限点。

    `require_role=False` 用于「仅需身份」的分支（`/me/permissions`、匿名端点带身份），
    此时零角色返回空权限集而不是 403 —— 否则查自己的权限也要先有权限，形成死锁。
    """
    rows = _load_rows(session, user_id)
    if not rows or all(int(row.user_yn or 0) != 1 for row in rows):
        raise not_found(ErrorCode.USER_NOT_FOUND_OR_DISABLED, "当前用户不存在或已停用")

    grants: dict[int, GrantRef] = {}
    permissions_by_grant: dict[int, set[Permission]] = {}
    for row in rows:
        if row.grant_id is None or row.role_code is None:
            continue
        grant_id = int(row.grant_id)
        if grant_id not in grants:
            grants[grant_id] = GrantRef(
                grant_id=grant_id,
                role_code=str(row.role_code),
                scope_type=str(row.grant_scope_type),
                scope_id=int(row.grant_scope_id or 0),
                institution_id=_grant_institution(row),
            )
            permissions_by_grant[grant_id] = set()
        if row.permission_code:
            permission = permission_by_code(str(row.permission_code))
            if permission is not None:
                permissions_by_grant[grant_id].add(permission)

    all_grants = list(grants.values())
    if not all_grants:
        if require_role:
            raise forbidden(ErrorCode.NO_ROLE_ASSIGNED, "当前用户没有任何生效角色")
        return AuthContext(
            user_id=user_id,
            institution_id=institution_id,
            role_codes=(),
            permissions=frozenset(),
            scope_type="self",
            grants=(),
            version=current_version(),
        )

    if institution_id is not None:
        membership = _institutions_from_grants(all_grants)
        if membership:
            if institution_id not in membership:
                raise forbidden(
                    ErrorCode.INVALID_INSTITUTION_CONTEXT,
                    f"机构 {institution_id} 不在当前用户的任职范围内",
                )
        else:
            # `all` 档用户（平台超管）没有任职范围，需要能指定任意机构作为观察上下文。
            # 但「任意」不等于「随便」：不存在的机构号一旦放进来，审计里会留下一个
            # 虚构的机构，数据权限切片也永远命中不了——用户只会看到莫名其妙的空列表。
            _assert_institution_exists(session, institution_id)

    effective_institution = (
        institution_id if institution_id is not None else pick_default_institution(all_grants)
    )
    kept = _filter_by_institution(all_grants, effective_institution)
    if not kept and require_role:
        raise forbidden(ErrorCode.NO_ROLE_ASSIGNED, "当前机构上下文下没有生效角色")

    permissions: set[Permission] = set()
    for grant in kept:
        permissions |= permissions_by_grant.get(grant.grant_id, set())

    return AuthContext(
        user_id=user_id,
        institution_id=effective_institution,
        role_codes=tuple(sorted({grant.role_code for grant in kept})),
        permissions=frozenset(permissions),
        scope_type=_aggregate_scope_type(kept),
        grants=tuple(kept),
        version=current_version(),
    )


def available_institutions(session: Session, user_id: int) -> tuple[int, ...]:
    """该用户可切换的机构集合（供 `/me/permissions` 与机构上下文校验使用）。"""
    rows = _load_rows(session, user_id)
    found: set[int] = set()
    for row in rows:
        if row.grant_id is None or row.role_code is None:
            continue
        institution = _grant_institution(row)
        if institution is not None:
            found.add(int(institution))
    return tuple(sorted(found))


# --------------------------------------------------------------------------- #
# 缓存
# --------------------------------------------------------------------------- #


@dataclass(slots=True)
class _CacheEntry:
    version: int
    expires_at: float
    context: AuthContext


_cache: dict[tuple[int, int | None], _CacheEntry] = {}
_cache_lock = threading.Lock()
_version = 0


def _now() -> float:
    """单调时钟；测试可 monkeypatch 本函数模拟过期。"""
    return time.monotonic()


def current_version() -> int:
    return _version


def invalidate_all() -> None:
    """全局失效：版本号 +1。

    授权变更频率极低（每天几次），全量失效的代价远小于维护反向索引（D5）。
    """
    global _version
    with _cache_lock:
        _version += 1
        _cache.clear()


def invalidate_user(user_id: int) -> None:
    """精确失效单个用户，不影响其他用户。"""
    with _cache_lock:
        for key in [key for key in _cache if key[0] == user_id]:
            _cache.pop(key, None)


def clear_cache() -> None:
    with _cache_lock:
        _cache.clear()


def cache_size() -> int:
    with _cache_lock:
        return len(_cache)


def get_cached_context(
    session: Session,
    user_id: int,
    institution_id: int | None = None,
    *,
    require_role: bool = True,
) -> AuthContext:
    """带缓存的解析。

    解析与缓存**分成两个函数**：`resolve_auth_context` 每次都查库，缓存命中判断只在
    这里发生。这样测试才能验证「一次解析一次查询」而不被缓存掩盖。

    零角色的上下文**不进缓存**：它是由 `require_role=False` 产生的「合法但无权限」结果，
    若被受控端点复用，就会绕过 `NO_ROLE_ASSIGNED`。这类请求本来就是失败路径，
    多查一次库比留一个越权入口划算。
    """
    key = (user_id, institution_id)
    now = _now()
    with _cache_lock:
        entry = _cache.get(key)
        if entry is not None and entry.version == _version and entry.expires_at > now:
            return entry.context

    context = resolve_auth_context(
        session, user_id, institution_id, require_role=require_role
    )
    if not context.role_codes:
        return context

    with _cache_lock:
        if len(_cache) >= config.CACHE_MAX_ENTRIES:
            _cache.clear()
        _cache[key] = _CacheEntry(
            version=_version,
            expires_at=now + config.cache_ttl_seconds(),
            context=context,
        )
    return context
