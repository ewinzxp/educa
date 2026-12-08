"""五条安全规则的单元测试（不经过 HTTP）。"""

from __future__ import annotations

from types import SimpleNamespace

import pytest
from sqlalchemy import select

from core.errors import AppError
from db.models import SysRole
from rbac import rules
from rbac.authz import resolve_auth_context
from rbac.scope import resolve_scope_context
from rbac.tests.helpers import (
    ADMIN_USER_ID,
    CAMPUS_1,
    CAMPUS_3,
    INSTITUTION_1,
    INSTITUTION_2,
    MANAGER_USER_ID,
    OPERATIONS_USER_ID,
    SERVICE_USER_ID,
    grant_role,
)


def _role(db, code: str):
    return db.execute(select(SysRole).where(SysRole.role_code == code)).scalar_one()


def test_cannot_grant_self() -> None:
    with pytest.raises(AppError) as excinfo:
        rules.assert_not_self_grant(MANAGER_USER_ID, MANAGER_USER_ID)
    assert excinfo.value.status_code == 403
    assert excinfo.value.code == "SELF_GRANT_FORBIDDEN"


def test_cannot_modify_own_role_permissions(db) -> None:
    context = resolve_auth_context(db, MANAGER_USER_ID)
    with pytest.raises(AppError) as excinfo:
        rules.assert_can_modify_role(context, _role(db, "management"))
    assert excinfo.value.code == "SELF_GRANT_FORBIDDEN"


def test_platform_admin_permissions_immutable(db) -> None:
    context = resolve_auth_context(db, MANAGER_USER_ID)
    with pytest.raises(AppError) as excinfo:
        rules.assert_can_modify_role(context, _role(db, "platform_admin"))
    assert excinfo.value.status_code == 403
    assert excinfo.value.code == "PLATFORM_ADMIN_REQUIRED"


def test_admin_can_touch_other_roles(db) -> None:
    context = resolve_auth_context(db, ADMIN_USER_ID)
    rules.assert_can_modify_role(context, _role(db, "student"))


def test_last_admin_protected(db) -> None:
    grant = SimpleNamespace(role_code="platform_admin")
    with pytest.raises(AppError) as excinfo:
        rules.assert_last_admin_protected(db, grant)
    assert excinfo.value.status_code == 409
    assert excinfo.value.code == "LAST_ADMIN_PROTECTED"


def test_last_admin_allows_when_more_than_one(db) -> None:
    grant_role(db, OPERATIONS_USER_ID, "platform_admin", "all", 0)
    grant = SimpleNamespace(role_code="platform_admin")
    rules.assert_last_admin_protected(db, grant)  # 不抛异常


def test_non_admin_grant_never_protected(db) -> None:
    grant = SimpleNamespace(role_code="service")
    rules.assert_last_admin_protected(db, grant)


def test_grant_scope_outside_management(db) -> None:
    operator = resolve_scope_context(db, OPERATIONS_USER_ID, INSTITUTION_1)
    role = _role(db, "management")
    with pytest.raises(AppError) as excinfo:
        rules.assert_grant_scope_manageable(db, operator, role, "institution", INSTITUTION_2)
    assert excinfo.value.status_code == 400
    assert excinfo.value.code == "ROLE_SCOPE_INVALID"


def test_grant_campus_must_belong_to_managed_institution(db) -> None:
    operator = resolve_scope_context(db, OPERATIONS_USER_ID, INSTITUTION_1)
    role = _role(db, "service")
    rules.assert_grant_scope_manageable(db, operator, role, "campus", CAMPUS_1)
    with pytest.raises(AppError) as excinfo:
        rules.assert_grant_scope_manageable(db, operator, role, "campus", CAMPUS_3)
    assert excinfo.value.code == "ROLE_SCOPE_INVALID"


def test_campus_operator_scoped_to_own_campus(db) -> None:
    operator = resolve_scope_context(db, SERVICE_USER_ID, None)
    role = _role(db, "service")
    rules.assert_grant_scope_manageable(db, operator, role, "campus", CAMPUS_1)
    with pytest.raises(AppError):
        rules.assert_grant_scope_manageable(db, operator, role, "institution", INSTITUTION_1)


def test_self_operator_cannot_grant_org_node(db) -> None:
    from rbac.tests.helpers import STUDENT_USER_ID

    operator = resolve_scope_context(db, STUDENT_USER_ID, None)
    role = _role(db, "student")
    with pytest.raises(AppError) as excinfo:
        rules.assert_grant_scope_manageable(db, operator, role, "institution", INSTITUTION_1)
    assert excinfo.value.code == "ROLE_SCOPE_INVALID"


def test_role_scope_above_ceiling_rejected() -> None:
    with pytest.raises(AppError) as excinfo:
        rules.assert_role_scope_valid("sales", "institution", "campus")
    assert excinfo.value.status_code == 400
    assert excinfo.value.code == "ROLE_SCOPE_INVALID"


def test_role_scope_within_ceiling_passes() -> None:
    rules.assert_role_scope_valid("service", "campus", "institution")
    rules.assert_role_scope_valid("academic", "institution", "institution")


def test_unknown_scope_type_rejected() -> None:
    with pytest.raises(AppError) as excinfo:
        rules.assert_role_scope_valid("student", "galaxy", "galaxy")
    assert excinfo.value.code == "ROLE_SCOPE_INVALID"


def test_role_in_use_rejected(db) -> None:
    role = _role(db, "student")
    with pytest.raises(AppError) as excinfo:
        rules.assert_role_not_in_use(db, role.id)
    assert excinfo.value.status_code == 409
    assert excinfo.value.code == "ROLE_IN_USE"


def test_unused_role_can_be_removed(db) -> None:
    from core.timeutil import now_str

    now = now_str()
    role = SysRole(
        role_code="temp_reader",
        role_name="临时只读",
        scope_type="institution",
        max_scope_type="institution",
        is_builtin=0,
        sort_no=100,
        remark=None,
        yn=1,
        created_at=now,
        updated_at=now,
    )
    db.add(role)
    db.commit()
    rules.assert_role_not_in_use(db, role.id)  # 不抛异常
