"""启动自检：绑定与注册表不一致时必须失败，并列出全部问题。"""

from __future__ import annotations

from pathlib import Path

import pytest
from sqlalchemy import delete, text

from db.models import SysRolePermission
from main import app
from rbac import binding
from rbac.checks import (
    all_problems,
    collect_routes,
    registry_problems,
    run_startup_checks,
)
from rbac.permissions import Permission


def test_route_collection_covers_rbac_endpoints() -> None:
    routes = collect_routes(app)
    assert ("GET", "/api/v1/roles") in routes
    assert ("POST", "/api/v1/roles") in routes
    assert ("DELETE", "/api/v1/users/{user_id}/roles/{grant_id}") in routes
    assert ("GET", "/health") in routes
    assert len(routes) == 16


def test_startup_checks_pass(db) -> None:
    report = run_startup_checks(app)
    assert report.ok
    assert all_problems(app) == []


def test_startup_fails_when_binding_missing(db) -> None:
    original = dict(binding.ROUTE_BINDINGS)
    try:
        binding.ROUTE_BINDINGS.pop(("GET", "/api/v1/auth-audit-logs"))
        with pytest.raises(RuntimeError) as excinfo:
            run_startup_checks(app)
        message = str(excinfo.value)
        assert "GET /api/v1/auth-audit-logs" in message
        assert "自检未通过" in message
    finally:
        binding.ROUTE_BINDINGS.clear()
        binding.ROUTE_BINDINGS.update(original)


def test_cli_lists_all_problems_not_first_only(db) -> None:
    original = dict(binding.ROUTE_BINDINGS)
    try:
        binding.ROUTE_BINDINGS.pop(("GET", "/api/v1/roles"))
        binding.ROUTE_BINDINGS.pop(("POST", "/api/v1/roles"))
        with pytest.raises(RuntimeError) as excinfo:
            run_startup_checks(app)
        assert str(excinfo.value).count("路由未声明所需权限点") == 2
    finally:
        binding.ROUTE_BINDINGS.clear()
        binding.ROUTE_BINDINGS.update(original)


def test_registry_detects_extra_permission_row(db) -> None:
    db.execute(
        text(
            "INSERT INTO sys_permission (permission_no, permission_code, permission_name,"
            " domain, resource, action, flag_anonymous, flag_self, flag_scope, flag_admin,"
            " is_builtin, sort_no, yn, created_at, updated_at)"
            " VALUES ('P099', 'ghost:resource:read', '幽灵权限', 'system', 'ghost', 'read',"
            " 0, 0, 0, 0, 0, 99, 1, '2026-12-01 09:00:00', '2026-12-01 09:00:00')"
        )
    )
    db.commit()
    problems = registry_problems(db)
    assert any("行数" in item for item in problems)


def test_registry_detects_missing_role_binding(db) -> None:
    row = db.execute(
        delete(SysRolePermission).where(SysRolePermission.role_id == 5)
    )
    db.commit()
    assert row.rowcount > 0
    problems = registry_problems(db)
    assert any("角色 service 缺少绑定" in item for item in problems)


def test_registry_detects_flag_drift(db) -> None:
    db.execute(
        text("UPDATE sys_permission SET flag_admin = 0 WHERE permission_no = 'P050'")
    )
    db.commit()
    problems = registry_problems(db)
    assert any("P050" in item and "admin" in item for item in problems)


def test_binding_report_exposes_unbound_permission(db) -> None:
    original = dict(binding.DEFERRED_PERMISSIONS)
    try:
        binding.DEFERRED_PERMISSIONS.pop(Permission.TRADE_ORDER_READ_SELF)
        report = binding.verify_bindings(collect_routes(app))
        assert report.unbound_permissions
        assert "P018" in report.unbound_permissions[0]
    finally:
        binding.DEFERRED_PERMISSIONS.clear()
        binding.DEFERRED_PERMISSIONS.update(original)


def test_no_dual_import_paths() -> None:
    """禁止 `from src.xxx` 写法，防止同一文件被加载成两个模块。

    `src/` 没有 `__init__.py`，但 Python 3 的命名空间包（PEP 420）让 `import src.rbac`
    依然可用。一旦有人这么写，`rbac.authz` 与 `src.rbac.authz` 就是两个不同的模块对象：
    模块级缓存各存一份（`invalidate_all()` 只清掉其中一份），`frozenset` 常量也不再相同，
    `isinstance` / `in` 判断随之失准。这类问题只在特定加载顺序下暴露，必须静态拦住。
    """
    root = Path(__file__).resolve().parents[2]  # -> src/
    offenders: list[str] = []
    for path in sorted(root.rglob("*.py")):
        if ".venv" in path.parts or "__pycache__" in path.parts:
            continue
        relative = path.relative_to(root).as_posix()
        for lineno, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            head = line.strip()
            if head.startswith(("from src.", "from src import", "import src.")):
                offenders.append(f"{relative}:{lineno}")
    assert not offenders, f"发现与 rbac 并存的导入路径：{offenders}"
