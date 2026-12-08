"""权限点注册表：常量自身的结构约束 + 与数据库的一致性。"""

from __future__ import annotations

from sqlalchemy import select

from db.models import SysPermission
from rbac.permissions import (
    ADMIN_PERMISSIONS,
    ANONYMOUS_PERMISSIONS,
    PERMISSION_INFO,
    PERMISSION_ORDER,
    SCOPE_PERMISSIONS,
    SELF_PERMISSIONS,
    Permission,
    permission_by_code,
    permission_by_no,
    permission_no,
)


def test_member_count_is_54() -> None:
    assert len(Permission) == 54
    assert len(PERMISSION_ORDER) == 54
    assert set(PERMISSION_ORDER) == set(Permission)


def test_codes_unique_and_lowercase_snake() -> None:
    codes = [permission.value for permission in Permission]
    assert len(set(codes)) == len(codes)
    for code in codes:
        assert code == code.lower(), code
        assert "__" not in code, code
        segments = code.split(":")
        assert len(segments) >= 3, code
        for segment in segments:
            assert segment.replace("_", "").isalnum(), code


def test_numbering_continuous() -> None:
    numbers = [permission_no(permission) for permission in PERMISSION_ORDER]
    assert numbers == [f"P{index:03d}" for index in range(1, 55)]
    # 元数据里的编号必须与顺序表一致，否则「编号→编码」查找会错位。
    for permission in PERMISSION_ORDER:
        assert PERMISSION_INFO[permission].permission_no == permission_no(permission)


def test_suffix_matches_flags() -> None:
    for permission in Permission:
        flags = PERMISSION_INFO[permission].flags
        if permission.value.endswith("_self"):
            assert "self" in flags, permission.value
        if permission.value.endswith("_scope"):
            assert "scope" in flags, permission.value
        if "scope" in flags:
            assert permission.value.endswith("_scope"), permission.value


def test_group_ranges() -> None:
    assert {permission_no(p) for p in ANONYMOUS_PERMISSIONS} == {"P001", "P002", "P003"}
    assert {permission_no(p) for p in ADMIN_PERMISSIONS} == {
        f"P{index:03d}" for index in range(46, 55)
    }
    assert len(SELF_PERMISSIONS) == 31
    assert len(SCOPE_PERMISSIONS) == 3
    # 既非 anonymous/self/scope/admin 的四类「业务动作点」：P011 与 P037~P039、P041~P044。
    # 它们不带标记位是有意的——动作本身由端点决定，不需要额外过滤语义。
    business_actions = {
        permission_no(p)
        for p in Permission
        if not PERMISSION_INFO[p].flags
    }
    assert business_actions == {"P011", "P037", "P038", "P039", "P041", "P042", "P043", "P044"}


def test_domain_vocabulary() -> None:
    domains = {PERMISSION_INFO[permission].domain for permission in Permission}
    assert domains == {
        "course",
        "marketing",
        "trade",
        "learning",
        "interaction",
        "service",
        "user",
        "system",
    }
    # 域必须与编码首段一致，否则按域分组的目录端点会出现「放错组」。
    for permission in Permission:
        assert PERMISSION_INFO[permission].domain == permission.value.split(":")[0]


def test_database_matches_constants(db) -> None:
    rows = list(db.execute(select(SysPermission).order_by(SysPermission.permission_no)).scalars())
    assert len(rows) == 54
    for row, permission in zip(rows, PERMISSION_ORDER, strict=True):
        assert row.permission_no == permission_no(permission)
        assert row.permission_code == permission.value
        info = PERMISSION_INFO[permission]
        assert bool(row.flag_anonymous) == ("anonymous" in info.flags)
        assert bool(row.flag_self) == ("self" in info.flags)
        assert bool(row.flag_scope) == ("scope" in info.flags)
        assert bool(row.flag_admin) == ("admin" in info.flags)


def test_lookup_helpers() -> None:
    assert permission_by_code("trade:order:read_self") is Permission.TRADE_ORDER_READ_SELF
    assert permission_by_code("not:exists:read") is None
    assert permission_by_no("P018") is Permission.TRADE_ORDER_READ_SELF
    assert permission_by_no("P999") is None
