"""路由绑定表与启动自检的一致性（FR-IAM-14、FR-IAM-30）。"""

from __future__ import annotations

from main import app
from rbac import binding
from rbac.binding import (
    DEFERRED_PERMISSIONS,
    PENDING_ACTIONS,
    ROUTE_BINDINGS,
    BindingKind,
    binding_summary,
    verify_bindings,
)
from rbac.checks import collect_routes, registry_problems
from rbac.permissions import PERMISSION_ORDER, Permission, permission_by_no


def test_every_registered_route_has_binding() -> None:
    report = verify_bindings(collect_routes(app))
    assert report.unbound_routes == ()


def test_no_stale_binding() -> None:
    report = verify_bindings(collect_routes(app))
    assert report.stale_bindings == ()


def test_every_permission_is_covered() -> None:
    report = verify_bindings(collect_routes(app))
    assert report.unbound_permissions == ()


def test_pending_actions_cover_p2_exactly() -> None:
    expected = {permission_by_no(f"P{index:03d}") for index in range(36, 46)}
    assert set(PENDING_ACTIONS) == expected


def test_deferred_permissions_cover_public_and_self_domain() -> None:
    expected = {permission_by_no(f"P{index:03d}") for index in range(1, 36)}
    assert set(DEFERRED_PERMISSIONS) == expected


def test_three_maps_partition_all_permissions() -> None:
    bound = {value for value in ROUTE_BINDINGS.values() if isinstance(value, Permission)}
    union = bound | set(PENDING_ACTIONS) | set(DEFERRED_PERMISSIONS)
    assert union == set(PERMISSION_ORDER)
    # 三张表互不重叠，否则会出现「既已绑定又算待做」的模糊状态。
    assert not (bound & set(PENDING_ACTIONS))
    assert not (bound & set(DEFERRED_PERMISSIONS))
    assert not (set(PENDING_ACTIONS) & set(DEFERRED_PERMISSIONS))


def test_binding_summary_counts() -> None:
    summary = binding_summary()
    assert summary["total"] == 15
    assert summary["identity"] == 1
    assert summary["permission"] == 14
    assert summary["anonymous"] == 0
    assert summary["signature"] == 0
    assert summary["permission_points"] == 54


def test_binding_matches_prd_admin_endpoints() -> None:
    """PRD 6.3 的 14 个管理端点，逐个核对权限点。"""
    expected = {
        ("POST", "/api/v1/roles"): Permission.SYSTEM_ROLE_WRITE,
        ("PUT", "/api/v1/roles/{role_id}"): Permission.SYSTEM_ROLE_WRITE,
        ("GET", "/api/v1/roles"): Permission.SYSTEM_ROLE_READ,
        ("GET", "/api/v1/roles/{role_id}"): Permission.SYSTEM_ROLE_READ,
        ("PUT", "/api/v1/roles/{role_id}/permissions"): Permission.SYSTEM_ROLE_UPDATE_PERMISSIONS,
        ("POST", "/api/v1/users"): Permission.SYSTEM_USER_CREATE,
        ("GET", "/api/v1/users"): Permission.SYSTEM_USER_READ,
        ("GET", "/api/v1/users/{user_id}"): Permission.SYSTEM_USER_READ,
        ("PATCH", "/api/v1/users/{user_id}/status"): Permission.SYSTEM_USER_UPDATE_STATUS,
        ("GET", "/api/v1/users/{user_id}/roles"): Permission.SYSTEM_USER_ASSIGN_ROLE,
        ("POST", "/api/v1/users/{user_id}/roles"): Permission.SYSTEM_USER_ASSIGN_ROLE,
        ("DELETE", "/api/v1/users/{user_id}/roles/{grant_id}"): Permission.SYSTEM_USER_ASSIGN_ROLE,
        ("GET", "/api/v1/permissions"): Permission.SYSTEM_PERMISSION_READ,
        ("GET", "/api/v1/auth-audit-logs"): Permission.SYSTEM_AUDIT_LOG_READ,
    }
    for key, permission in expected.items():
        assert ROUTE_BINDINGS[key] is permission, key
    assert ROUTE_BINDINGS[("GET", "/api/v1/me/permissions")] is BindingKind.IDENTITY


def test_registry_matches_database(db) -> None:
    assert registry_problems(db) == []


def test_missing_binding_is_detected() -> None:
    """移除一条绑定后必须被检出，并指出具体路由（验证校验真的有效）。"""
    original = dict(ROUTE_BINDINGS)
    try:
        ROUTE_BINDINGS.pop(("GET", "/api/v1/permissions"))
        report = verify_bindings(collect_routes(app))
        assert "GET /api/v1/permissions" in report.unbound_routes
        assert report.problems
    finally:
        ROUTE_BINDINGS.clear()
        ROUTE_BINDINGS.update(original)


def test_uncovered_permission_is_detected() -> None:
    original = dict(binding.DEFERRED_PERMISSIONS)
    try:
        binding.DEFERRED_PERMISSIONS.pop(Permission.USER_PROFILE_READ_SELF)
        report = verify_bindings(collect_routes(app))
        assert any("P004" in item for item in report.unbound_permissions)
    finally:
        binding.DEFERRED_PERMISSIONS.clear()
        binding.DEFERRED_PERMISSIONS.update(original)
