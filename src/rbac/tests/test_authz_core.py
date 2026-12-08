"""权限集解析、机构上下文与缓存。"""

from __future__ import annotations

import pytest
from sqlalchemy import select, update

from core.errors import AppError
from db.models import OrgInstitution, SysRole
from rbac import authz
from rbac.authz import (
    available_institutions,
    get_cached_context,
    invalidate_all,
    invalidate_user,
    pick_default_institution,
    resolve_auth_context,
)
from rbac.role_matrix import ROLE_PERMISSIONS
from rbac.tests.helpers import (
    ACADEMIC_USER_ID,
    ADMIN_USER_ID,
    INSTITUTION_1,
    INSTITUTION_2,
    MANAGER_USER_ID,
    ROLELESS_USER_ID,
    SALES_USER_ID,
    SERVICE_USER_ID,
    STUDENT_USER_ID,
    create_user,
    grant_role,
)


def _selects(statements: list[str]) -> list[str]:
    return [item for item in statements if item.strip().lower().startswith("select")]


def test_resolves_student_permissions(db) -> None:
    context = resolve_auth_context(db, STUDENT_USER_ID)
    assert len(context.permissions) == 32
    assert context.scope_type == "self"
    assert context.institution_id is None
    assert context.role_codes == ("student",)
    assert context.permissions == ROLE_PERMISSIONS["student"]


def test_resolves_service_permissions(db) -> None:
    context = resolve_auth_context(db, SERVICE_USER_ID)
    assert len(context.permissions) == 41
    assert context.scope_type == "campus"
    assert context.institution_id == INSTITUTION_1  # 校区 1 属机构 1
    assert context.role_codes == ("service",)


def test_platform_admin_has_all_54(db) -> None:
    context = resolve_auth_context(db, ADMIN_USER_ID)
    assert len(context.permissions) == 54
    assert context.scope_type == "all"
    assert context.is_platform_admin


def test_multi_role_union(db) -> None:
    grant_role(db, ACADEMIC_USER_ID, "sales", "campus", 1)
    context = resolve_auth_context(db, ACADEMIC_USER_ID)
    assert set(context.role_codes) == {"academic", "sales"}
    assert context.permissions >= ROLE_PERMISSIONS["academic"]
    assert context.permissions >= ROLE_PERMISSIONS["sales"]
    # 范围取最宽但不超上限：academic 上限 institution，sales 上限 campus → campus 授予生效，
    # 但整体档位仍是 institution（academic 的授予更宽）。
    assert context.scope_type == "institution"


def test_roleless_user_raises_no_role(db) -> None:
    with pytest.raises(AppError) as excinfo:
        resolve_auth_context(db, ROLELESS_USER_ID)
    assert excinfo.value.status_code == 403
    assert excinfo.value.code == "NO_ROLE_ASSIGNED"


def test_identity_only_mode_allows_roleless(db) -> None:
    context = resolve_auth_context(db, ROLELESS_USER_ID, require_role=False)
    assert context.permissions == frozenset()
    assert context.role_codes == ()


def test_unknown_user_returns_404(db) -> None:
    with pytest.raises(AppError) as excinfo:
        resolve_auth_context(db, 999999)
    assert excinfo.value.status_code == 404
    assert excinfo.value.code == "USER_NOT_FOUND_OR_DISABLED"


def test_disabled_user_returns_404(db) -> None:
    from db.models import SysUser

    db.execute(update(SysUser).where(SysUser.id == SERVICE_USER_ID).values(yn=0))
    db.commit()
    with pytest.raises(AppError) as excinfo:
        resolve_auth_context(db, SERVICE_USER_ID)
    assert excinfo.value.code == "USER_NOT_FOUND_OR_DISABLED"


def test_revoked_grant_excluded(db) -> None:
    # 70004 有一条已撤销的 operations 授予（岗位调整），不得计入。
    context = resolve_auth_context(db, SERVICE_USER_ID)
    assert "operations" not in context.role_codes
    assert len(context.permissions) == 41


def test_disabled_role_excluded(db) -> None:
    db.execute(update(SysRole).where(SysRole.role_code == "service").values(yn=0))
    db.commit()
    with pytest.raises(AppError) as excinfo:
        resolve_auth_context(db, SERVICE_USER_ID)
    assert excinfo.value.code == "NO_ROLE_ASSIGNED"


def test_multi_institution_defaults_to_narrowest(db) -> None:
    grants = resolve_auth_context(db, MANAGER_USER_ID).grants
    assert pick_default_institution(grants) == INSTITUTION_1
    context = resolve_auth_context(db, MANAGER_USER_ID)
    assert context.institution_id == INSTITUTION_1
    assert sorted(available_institutions(db, MANAGER_USER_ID)) == [INSTITUTION_1, INSTITUTION_2]


def test_campus_grant_is_narrower_than_institution_grant(db) -> None:
    grant_role(db, SALES_USER_ID, "management", "institution", INSTITUTION_2)
    grants = resolve_auth_context(db, SALES_USER_ID).grants
    # campus 授予（校区 1 → 机构 1）比 institution 2 更窄，默认应取机构 1。
    assert pick_default_institution(grants) == INSTITUTION_1


def test_institution_context_switches_scope(db) -> None:
    context_one = resolve_auth_context(db, MANAGER_USER_ID, INSTITUTION_1)
    context_two = resolve_auth_context(db, MANAGER_USER_ID, INSTITUTION_2)
    assert context_one.institution_id == INSTITUTION_1
    assert context_two.institution_id == INSTITUTION_2
    assert context_one.role_codes == ("management",)
    assert len(context_one.permissions) == len(context_two.permissions) == 49


def test_institution_outside_membership_rejected(db) -> None:
    with pytest.raises(AppError) as excinfo:
        resolve_auth_context(db, SERVICE_USER_ID, INSTITUTION_2)
    assert excinfo.value.status_code == 403
    assert excinfo.value.code == "INVALID_INSTITUTION_CONTEXT"


def test_admin_may_target_any_existing_institution(db) -> None:
    """`all` 档没有任职范围，但可以指定任意**存在**的机构看数据。"""
    context = resolve_auth_context(db, ADMIN_USER_ID, INSTITUTION_2)
    assert context.institution_id == INSTITUTION_2
    assert context.is_platform_admin


def test_admin_cannot_target_nonexistent_institution(db) -> None:
    """`all` 档也没有豁免「机构必须存在」——否则审计与数据切片都会留下虚构机构号。

    这里曾经漏判：`if membership and ...` 在 membership 为空（超管）时整条短路，
    任何数字都能过。回归用此用例守住。
    """
    with pytest.raises(AppError) as excinfo:
        resolve_auth_context(db, ADMIN_USER_ID, 999)
    assert excinfo.value.status_code == 403
    assert excinfo.value.code == "INVALID_INSTITUTION_CONTEXT"


def test_disabled_institution_rejected(db) -> None:
    db.execute(
        update(OrgInstitution).where(OrgInstitution.id == INSTITUTION_2).values(yn=0)
    )
    db.commit()
    with pytest.raises(AppError) as excinfo:
        resolve_auth_context(db, ADMIN_USER_ID, INSTITUTION_2)
    assert excinfo.value.code == "INVALID_INSTITUTION_CONTEXT"


def test_single_query_per_resolution(db, sql_counter) -> None:
    resolve_auth_context(db, SERVICE_USER_ID)
    assert len(_selects(sql_counter)) == 1


def test_cache_hit_avoids_query(db, sql_counter) -> None:
    invalidate_all()
    first = get_cached_context(db, SERVICE_USER_ID)
    second = get_cached_context(db, SERVICE_USER_ID)
    assert first is second
    assert len(_selects(sql_counter)) == 1


def test_ttl_expiry_refetches(db, sql_counter, monkeypatch) -> None:
    monkeypatch.setenv("EDU_RBAC_CACHE_TTL", "0")
    invalidate_all()
    get_cached_context(db, SERVICE_USER_ID)
    get_cached_context(db, SERVICE_USER_ID)
    assert len(_selects(sql_counter)) == 2


def test_version_bump_invalidates_all(db, sql_counter) -> None:
    invalidate_all()
    get_cached_context(db, SERVICE_USER_ID)
    get_cached_context(db, STUDENT_USER_ID)
    assert len(_selects(sql_counter)) == 2
    invalidate_all()
    get_cached_context(db, SERVICE_USER_ID)
    get_cached_context(db, STUDENT_USER_ID)
    assert len(_selects(sql_counter)) == 4


def test_version_change_on_invalidate_user(db, sql_counter) -> None:
    invalidate_all()
    get_cached_context(db, SERVICE_USER_ID)
    get_cached_context(db, STUDENT_USER_ID)
    invalidate_user(SERVICE_USER_ID)
    get_cached_context(db, SERVICE_USER_ID)  # 未命中 → 再查一次
    get_cached_context(db, STUDENT_USER_ID)  # 仍命中
    assert len(_selects(sql_counter)) == 3


def test_zero_role_context_not_cached(db) -> None:
    """零角色的「仅身份」结果不得被受控端点复用，否则绕过 NO_ROLE_ASSIGNED。"""
    user_id = create_user(db, "临时零角色用户", "13900000001")
    get_cached_context(db, user_id, None, require_role=False)
    assert authz.cache_size() == 0
    with pytest.raises(AppError) as excinfo:
        get_cached_context(db, user_id, None)
    assert excinfo.value.code == "NO_ROLE_ASSIGNED"


def test_multiple_institution_grants_keep_only_current(db) -> None:
    grants = db.execute(select(SysRole)).scalars().all()
    assert len(grants) == 8
    context = resolve_auth_context(db, MANAGER_USER_ID, INSTITUTION_2)
    assert all(grant.institution_id in (None, INSTITUTION_2) for grant in context.grants)
