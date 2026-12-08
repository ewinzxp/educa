"""数据权限：四档折叠、六类片段、聚合口径、孤儿链与线上班次降级。"""

from __future__ import annotations

import sqlite3
from pathlib import Path

import pytest
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from core.errors import AppError
from db.models import SysAuthAuditLog
from rbac import scope as scope_module
from rbac.authz import invalidate_all
from rbac.scope import (
    ScopeContext,
    ScopeTier,
    apply_scope,
    assert_visible,
    attendance_scope_clause,
    cohort_scope_clause,
    is_visible,
    learning_scope_clause,
    order_scope_clause,
    payment_scope_clause,
    refund_scope_clause,
    resolve_scope_context,
    scope_count,
    self_clause,
    ticket_scope_clause,
    tier_allows,
)
from rbac.tests.helpers import (
    ACADEMIC_USER_ID,
    ADMIN_USER_ID,
    CAMPUS_1,
    INSTITUTION_1,
    INSTITUTION_2,
    MANAGER_USER_ID,
    OTHER_STUDENT_USER_ID,
    SERVICE_USER_ID,
    STUDENT_USER_ID,
)

ORDER_1 = 1
COHORT_1 = 1


def _order_scope(user_id: int, institution_id: int | None, db: Session) -> ScopeContext:
    """三个参数都必须显式给：数据源切换靠用例各自的库文件，不能留默认值蒙混。"""
    return resolve_scope_context(db, user_id, institution_id)


# --------------------------------------------------------------------------- #
# 上下文折叠
# --------------------------------------------------------------------------- #


def test_student_is_self_tier(db) -> None:
    scope = _order_scope(STUDENT_USER_ID, None, db)
    assert scope.tier is ScopeTier.SELF
    assert scope.institution_ids == frozenset()
    assert scope.campus_ids == frozenset()


def test_service_is_campus_tier(db) -> None:
    scope = _order_scope(SERVICE_USER_ID, None, db)
    assert scope.tier is ScopeTier.CAMPUS
    assert scope.campus_ids == frozenset({1})
    assert scope.institution_ids == frozenset({INSTITUTION_1})


def test_academic_is_institution_tier(db) -> None:
    scope = _order_scope(ACADEMIC_USER_ID, None, db)
    assert scope.tier is ScopeTier.INSTITUTION
    assert scope.institution_ids == frozenset({INSTITUTION_1})
    assert scope.campus_ids == frozenset()


def test_admin_is_all_tier(db) -> None:
    scope = _order_scope(ADMIN_USER_ID, None, db)
    assert scope.tier is ScopeTier.ALL
    assert scope.institution_ids == frozenset()
    assert scope.campus_ids == frozenset()


def test_tier_allows_ordering(db) -> None:
    admin = _order_scope(ADMIN_USER_ID, None, db)
    academic = _order_scope(ACADEMIC_USER_ID, None, db)
    service = _order_scope(SERVICE_USER_ID, None, db)
    student = _order_scope(STUDENT_USER_ID, None, db)
    assert tier_allows(admin, ScopeTier.ALL)
    assert tier_allows(academic, ScopeTier.CAMPUS)
    assert not tier_allows(service, ScopeTier.INSTITUTION)
    assert tier_allows(service, ScopeTier.SELF)
    assert not tier_allows(student, ScopeTier.CAMPUS)


def test_campus_scope_not_mixed_across_institutions(db) -> None:
    """校区 3 属于机构 2，校区 1 属于机构 1：机构 1 的客服不得拿到校区 3。"""
    service = _order_scope(SERVICE_USER_ID, None, db)
    assert 3 not in service.campus_ids
    manager_two = _order_scope(MANAGER_USER_ID, INSTITUTION_2, db)
    assert manager_two.campus_ids == frozenset()
    assert manager_two.institution_ids == frozenset({INSTITUTION_2})


# --------------------------------------------------------------------------- #
# 片段构造
# --------------------------------------------------------------------------- #


def test_all_tier_clause_is_tautology(db) -> None:
    admin = _order_scope(ADMIN_USER_ID, None, db)
    for builder in (
        order_scope_clause,
        payment_scope_clause,
        refund_scope_clause,
        ticket_scope_clause,
        cohort_scope_clause,
        learning_scope_clause,
        attendance_scope_clause,
    ):
        clause, params = builder(admin, "t")
        assert clause == "1 = 1"
        assert params == []


CLAUSE_BUILDERS = [
    pytest.param(order_scope_clause, "o", id="order"),
    pytest.param(payment_scope_clause, "p", id="payment"),
    pytest.param(refund_scope_clause, "r", id="refund"),
    pytest.param(ticket_scope_clause, "s", id="ticket"),
    pytest.param(cohort_scope_clause, "c", id="cohort"),
    pytest.param(learning_scope_clause, "l", id="learning"),
    pytest.param(attendance_scope_clause, "a", id="attendance"),
]


@pytest.mark.parametrize(("builder", "alias"), CLAUSE_BUILDERS)
def test_every_builder_covers_four_tiers(builder, alias, db) -> None:
    """七个构造器 × 四档，逐一验证不退化、不串档。

    此前只有 `order` 的各档被单独测过，其余六个只测了 `all` 档。若某个构造器把
    `sc.campus_id` 抄成 `sc.institution_id`（复制粘贴最典型的事故），既不会报错，
    也不会被任何用例发现——只是所有人突然能看见别的校区数据。

    机构 1 与校区 1 的 ID 恰好都是 1，因此档位靠 SQL 文本特征区分，不靠参数值。
    """
    admin = _order_scope(ADMIN_USER_ID, None, db)
    student = _order_scope(STUDENT_USER_ID, None, db)
    academic = _order_scope(ACADEMIC_USER_ID, None, db)
    service = _order_scope(SERVICE_USER_ID, None, db)

    all_sql, all_params = builder(admin, alias)
    assert (all_sql, all_params) == ("1 = 1", [])

    inst_sql, inst_params = builder(academic, alias)
    assert "institution_id" in inst_sql
    assert "campus_id" not in inst_sql, "机构档不得按校区过滤"
    assert set(inst_params) == {INSTITUTION_1}

    campus_sql, campus_params = builder(service, alias)
    assert "campus_id" in campus_sql
    assert set(campus_params) == {CAMPUS_1}

    self_sql, self_params = builder(student, alias)
    assert self_params == [STUDENT_USER_ID]

    # 四档必须两两不同，否则「档位」这个概念本身就失效了。
    assert len({all_sql, inst_sql, campus_sql, self_sql}) == 4


def test_order_campus_clause_uses_cohort_chain(db) -> None:
    service = _order_scope(SERVICE_USER_ID, None, db)
    clause, params = order_scope_clause(service, "o")
    assert "order_item" in clause and "series_cohort" in clause
    assert "sc.campus_id IN (?)" in clause
    assert params == [1]


def test_order_institution_clause_uses_own_column(db) -> None:
    academic = _order_scope(ACADEMIC_USER_ID, None, db)
    clause, params = order_scope_clause(academic, "o")
    assert clause == "o.institution_id IN (?)"
    assert params == [INSTITUTION_1]


def test_empty_id_set_returns_false_clause() -> None:
    empty = ScopeContext(
        user_id=1, tier=ScopeTier.INSTITUTION, institution_ids=frozenset(), campus_ids=frozenset()
    )
    clause, params = order_scope_clause(empty, "o")
    assert clause == "1 = 0"
    assert params == []


def test_self_clause_always_filters(db) -> None:
    admin = _order_scope(ADMIN_USER_ID, None, db)
    clause, params = self_clause(admin, "o")
    assert clause == "o.user_id = ?"
    assert params == [ADMIN_USER_ID]


def test_apply_scope_mutates_in_place(db) -> None:
    service = _order_scope(SERVICE_USER_ID, None, db)
    where: list[str] = ["1 = 1"]
    params: list[object] = []
    apply_scope(service, "order", where, params, "t")
    assert len(where) == 2
    assert params == [1]


def test_placeholder_matches_dialect(db) -> None:
    assert scope_module._placeholder() == "?"  # SQLite 下必须是驱动层位置占位符


# --------------------------------------------------------------------------- #
# 可见性
# --------------------------------------------------------------------------- #


def test_student_sees_own_order_only(db) -> None:
    own = _order_scope(STUDENT_USER_ID, None, db)
    other = _order_scope(OTHER_STUDENT_USER_ID, None, db)
    assert is_visible(db, own, "order", ORDER_1) is True
    assert is_visible(db, other, "order", ORDER_1) is False


def test_service_sees_campus_order(db) -> None:
    service = _order_scope(SERVICE_USER_ID, None, db)
    assert is_visible(db, service, "order", ORDER_1) is True
    assert is_visible(db, service, "payment", 1) is True
    assert is_visible(db, service, "refund", 1) is False  # 演示数据没有退款申请
    assert is_visible(db, service, "ticket", 1) is True
    assert is_visible(db, service, "cohort", 1) is True


def test_manager_other_institution_cannot_see(db) -> None:
    manager_two = _order_scope(MANAGER_USER_ID, INSTITUTION_2, db)
    assert is_visible(db, manager_two, "order", ORDER_1) is False


def test_assert_visible_raises_404(db) -> None:
    other = _order_scope(OTHER_STUDENT_USER_ID, None, db)
    with pytest.raises(AppError) as excinfo:
        assert_visible(db, other, "order", ORDER_1, "ORDER_NOT_FOUND")
    assert excinfo.value.status_code == 404
    assert excinfo.value.code == "ORDER_NOT_FOUND"


def test_assert_visible_passes_for_visible(db) -> None:
    own = _order_scope(STUDENT_USER_ID, None, db)
    assert assert_visible(db, own, "order", ORDER_1, "ORDER_NOT_FOUND") is None


def test_scope_count_matches_manual_count(db) -> None:
    admin = _order_scope(ADMIN_USER_ID, None, db)
    total = scope_count(db, admin, "order", '"order" t', [], [], "t")
    manual = db.execute(text('SELECT COUNT(*) FROM "order"')).scalar_one()
    assert total == int(manual)


def test_scope_count_is_scoped_for_student(db) -> None:
    student = _order_scope(STUDENT_USER_ID, None, db)
    total = scope_count(db, student, "order", '"order" t', [], [], "t")
    assert total == 1
    other = _order_scope(OTHER_STUDENT_USER_ID, None, db)
    assert scope_count(db, other, "order", '"order" t', [], [], "t") == 0


# --------------------------------------------------------------------------- #
# 孤儿链与降级
# --------------------------------------------------------------------------- #


def _insert_order_bundle(
    db,
    db_path: Path,
    *,
    order_id: int,
    item_id: int,
    cohort_id: int,
    user_id: int,
    coordinator_null_campus: bool,
    orphan_cohort: bool = False,
) -> None:
    if coordinator_null_campus:
        db.execute(
            text(
                'INSERT INTO series_cohort (id, institution_id, series_id, campus_id, head_teacher_id,'
                " cohort_code, cohort_name, sale_price, max_student_count, current_student_count, yn,"
                " start_date, end_date, created_at, updated_at)"
                " VALUES (:id, 1, 1, NULL, 7, :code, '线上班', 1000, 30, 0, 1, '2026-12-10', '2026-12-20',"
                " '2026-12-01 09:00:00', '2026-12-01 09:00:00')"
            ),
            {"id": cohort_id, "code": f"COHX{cohort_id}"},
        )
    db.execute(
        text(
            'INSERT INTO "order" (id, institution_id, order_no, user_id, student_id, order_status,'
            " total_amount, discount_amount, payable_amount, created_at, updated_at)"
            " VALUES (:id, 1, :no, :uid, 1, 'pending', 1000, 0, 1000, '2026-12-01 09:00:00', '2026-12-01 09:00:00')"
        ),
        {"id": order_id, "no": f"ORDTEST{order_id}", "uid": user_id},
    )
    db.commit()

    if orphan_cohort:
        # 外键会拦住孤儿数据，因此用独立连接临时关闭外键写入——模拟历史脏数据。
        connection = sqlite3.connect(db_path)
        try:
            connection.execute("PRAGMA foreign_keys = OFF")
            connection.execute(
                'INSERT INTO order_item (id, institution_id, order_id, user_id, student_id, cohort_id,'
                " order_item_status, item_name, unit_price, discount_amount, payable_amount,"
                " service_period_days, created_at, updated_at)"
                " VALUES (?, 1, ?, ?, 1, ?, 'pending', '孤儿明细', 1000, 0, 1000, 90,"
                " '2026-12-01 09:00:00', '2026-12-01 09:00:00')",
                (item_id, order_id, user_id, cohort_id),
            )
            connection.commit()
        finally:
            connection.close()
        return

    db.execute(
        text(
            "INSERT INTO order_item (id, institution_id, order_id, user_id, student_id, cohort_id,"
            " order_item_status, item_name, unit_price, discount_amount, payable_amount,"
            " service_period_days, created_at, updated_at)"
            " VALUES (:id, 1, :oid, :uid, 1, :cid, 'pending', '测试明细', 1000, 0, 1000, 90,"
            " '2026-12-01 09:00:00', '2026-12-01 09:00:00')"
        ),
        {"id": item_id, "oid": order_id, "uid": user_id, "cid": cohort_id},
    )
    db.commit()


def test_orphan_chain_is_not_visible(db, db_path: Path) -> None:
    _insert_order_bundle(
        db,
        db_path,
        order_id=901,
        item_id=901,
        cohort_id=999999,
        user_id=OTHER_STUDENT_USER_ID,
        coordinator_null_campus=False,
        orphan_cohort=True,
    )
    invalidate_all()
    service = _order_scope(SERVICE_USER_ID, None, db)
    assert is_visible(db, service, "order", 901) is False
    with pytest.raises(AppError) as excinfo:
        assert_visible(db, service, "order", 901, "ORDER_NOT_FOUND")
    assert excinfo.value.status_code == 404


def test_online_cohort_degrades_to_institution(db, db_path: Path) -> None:
    _insert_order_bundle(
        db,
        db_path,
        order_id=902,
        item_id=902,
        cohort_id=902,
        user_id=OTHER_STUDENT_USER_ID,
        coordinator_null_campus=True,
    )
    invalidate_all()
    service = _order_scope(SERVICE_USER_ID, None, db)
    assert is_visible(db, service, "order", 902) is False  # 校区档判不到
    assert assert_visible(db, service, "order", 902, "ORDER_NOT_FOUND") is None  # 退化后放行
    rows = list(
        db.execute(
            select(SysAuthAuditLog).where(SysAuthAuditLog.http_method == "SCOPE")
        ).scalars()
    )
    assert any("cohort_campus_null" in (row.detail or "") for row in rows)


def test_offline_cohort_not_degraded(db, db_path: Path) -> None:
    _insert_order_bundle(
        db,
        db_path,
        order_id=903,
        item_id=903,
        cohort_id=COHORT_1,
        user_id=OTHER_STUDENT_USER_ID,
        coordinator_null_campus=False,
    )
    invalidate_all()
    service = _order_scope(SERVICE_USER_ID, None, db)
    assert assert_visible(db, service, "order", 903, "ORDER_NOT_FOUND") is None
    rows = list(
        db.execute(
            select(SysAuthAuditLog).where(SysAuthAuditLog.http_method == "SCOPE")
        ).scalars()
    )
    assert rows == []
