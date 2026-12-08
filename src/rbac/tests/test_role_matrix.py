"""角色矩阵：数量、包含关系、区间重算与数据库一致性。

这里不只看「数量对不对」：附录 D.1 的每个角色是用区间表达的，测试按区间**重新展开**
一遍再与常量比对，能抓住「数量对但成员错」的漂移（这类错误比数量错更隐蔽）。
"""

from __future__ import annotations

from sqlalchemy import select

from db.models import SysPermission, SysRole, SysRolePermission
from rbac.permissions import ANONYMOUS_PERMISSIONS, Permission
from rbac.role_matrix import (
    ROLE_BY_CODE,
    ROLE_CATEGORY_MAPPING,
    ROLE_DEFS,
    ROLE_PERMISSIONS,
    effective_permissions,
    max_scope_of,
)

EXPECTED_COUNTS = {
    "student": 32,
    "teacher": 33,
    "academic": 35,
    "sales": 34,
    "service": 41,
    "operations": 40,
    "management": 49,
    "platform_admin": 54,
}

# PRD 附录 D.1 的区间表达，逐字转写为「编号区间」。
APPENDIX_D_RANGES: dict[str, list[str]] = {
    "student": ["P004-P035"],
    "teacher": ["P004-P035", "P045"],
    "academic": ["P004-P035", "P036", "P039", "P045"],
    "sales": ["P004-P035", "P044", "P045"],
    "service": ["P004-P035", "P036-P042", "P044", "P045"],
    "operations": ["P004-P035", "P036", "P037", "P040", "P043", "P044", "P045", "P047", "P052"],
    "management": ["P004-P035", "P036-P045", "P046-P050", "P052", "P054"],
    "platform_admin": ["P001-P054"],
}


def _expand(spec: str) -> set[str]:
    if "-" in spec:
        start, end = spec.split("-")
        return {f"P{index:03d}" for index in range(int(start[1:]), int(end[1:]) + 1)}
    return {spec}


def test_eight_roles() -> None:
    codes = [role.role_code for role in ROLE_DEFS]
    assert codes == list(EXPECTED_COUNTS)
    assert all(role.is_builtin for role in ROLE_DEFS)
    assert [role.sort_no for role in ROLE_DEFS] == list(range(1, 9))


def test_permission_counts_match_appendix_d() -> None:
    for role_code, expected in EXPECTED_COUNTS.items():
        assert len(ROLE_PERMISSIONS[role_code]) == expected, role_code


def test_membership_matches_appendix_d_ranges() -> None:
    for role_code, specs in APPENDIX_D_RANGES.items():
        expected_numbers = set().union(*(_expand(spec) for spec in specs))
        actual_numbers = {permission_by_no_cached(permission) for permission in ROLE_PERMISSIONS[role_code]}
        assert actual_numbers == expected_numbers, role_code


def permission_by_no_cached(permission: Permission) -> str:
    from rbac.permissions import permission_no

    return permission_no(permission)


def test_student_is_subset_of_every_role() -> None:
    student = ROLE_PERMISSIONS["student"]
    for role_code, permissions in ROLE_PERMISSIONS.items():
        assert student <= permissions, role_code


def test_platform_admin_holds_all() -> None:
    assert ROLE_PERMISSIONS["platform_admin"] == frozenset(Permission)


def test_anonymous_points_not_in_any_role() -> None:
    """匿名点不计入「其余七个角色」的合计（PRD 5.6）。

    超管是例外：它的权限集是全部 54 点，自然包含 P001~P003。把超管也算进来会让
    「54 点全覆盖」与「匿名点不授予角色」两条要求互相矛盾。
    """
    for role_code, permissions in ROLE_PERMISSIONS.items():
        if role_code == "platform_admin":
            continue
        assert not (permissions & set(ANONYMOUS_PERMISSIONS)), role_code
    assert set(ANONYMOUS_PERMISSIONS) <= ROLE_PERMISSIONS["platform_admin"]


def test_category_mapping_covers_six_values() -> None:
    assert set(ROLE_CATEGORY_MAPPING) == {
        "teacher",
        "academic",
        "sales",
        "operations",
        "service",
        "management",
    }
    for value in ROLE_CATEGORY_MAPPING.values():
        assert value in ROLE_BY_CODE


def test_union_of_roles() -> None:
    merged = effective_permissions(["sales", "service"])
    assert merged == ROLE_PERMISSIONS["sales"] | ROLE_PERMISSIONS["service"]
    assert len(merged) == 41  # service 是 sales 的超集（业务动作点不同但都含 32 点 + 范围点）
    assert max_scope_of(["sales", "service"]) == "campus"


def test_max_scope_respects_ceiling() -> None:
    # service 默认 campus、上限 institution：可被授予更宽，但不得超过 institution。
    assert max_scope_of(["service"]) == "institution"
    assert max_scope_of(["sales"]) == "campus"
    assert max_scope_of(["sales", "service"]) == "campus"
    assert max_scope_of([]) == "self"


def test_database_matches_matrix(db) -> None:
    roles = {row.role_code: row for row in db.execute(select(SysRole)).scalars()}
    assert set(roles) == set(EXPECTED_COUNTS)
    permissions = {
        row.id: row.permission_code for row in db.execute(select(SysPermission)).scalars()
    }
    bindings: dict[str, set[str]] = {code: set() for code in roles}
    for role_id, permission_id in db.execute(
        select(SysRolePermission.role_id, SysRolePermission.permission_id)
    ).all():
        code = next(role_code for role_code, row in roles.items() if row.id == role_id)
        bindings[code].add(permissions[permission_id])
    for role_code, expected in ROLE_PERMISSIONS.items():
        assert bindings[role_code] == {permission.value for permission in expected}, role_code
    assert sum(len(items) for items in bindings.values()) == 318
