"""启动自检与 fail-fast（鉴权执行引擎-plan Task 9、FR-IAM-14/30）。

五项检查，任一不通过则**服务启动即失败**，并在一次输出里列出全部问题（不是只报第一条）：

1. 每条注册路由都有绑定；
2. 每条绑定都对应真实路由（防重命名后残留死条目）；
3. 54 个权限点都有承载（端点或作业动作）；
4. `sys_permission` 行数与代码常量一致、编号连续、编码一致；
5. `sys_role` / `sys_role_permission` 与角色矩阵一致。

第 4、5 项是「代码加了权限点但忘了导入数据库」与「有人手改了内置矩阵」的唯一拦截点。
"""

from __future__ import annotations

import argparse
import sys
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from db.models import SysPermission, SysRole, SysRolePermission
from db.session import session_scope

from .binding import BindingReport, binding_summary, verify_bindings
from .permissions import PERMISSION_INFO, PERMISSION_ORDER, permission_no
from .role_matrix import ROLE_BY_CODE, ROLE_PERMISSIONS


def collect_routes(app: Any) -> list[tuple[str, str]]:
    """从 OpenAPI 文档抽取 `(方法, 路由模板)`。

    不用 `app.routes`：FastAPI 0.165 起 `include_router` 是惰性的（容器为
    `_IncludedRouter`，`path` 为 None），遍历 `app.routes` 会漏掉全部业务路由。
    OpenAPI 里的 path 已经是「前缀 + 模板」拼好的最终形态，正好是绑定表的键。
    """
    schema = app.openapi()
    routes: list[tuple[str, str]] = []
    for path, operations in schema.get("paths", {}).items():
        for method in operations:
            if method.lower() in {"head", "options", "parameters"}:
                continue
            routes.append((method.upper(), path))
    return routes


def registry_problems(session: Session) -> list[str]:
    problems: list[str] = []

    permission_rows = list(session.execute(select(SysPermission)).scalars())
    if len(permission_rows) != len(PERMISSION_ORDER):
        problems.append(
            f"sys_permission 行数 {len(permission_rows)} != 代码常量 {len(PERMISSION_ORDER)}"
        )
    by_no = {row.permission_no: row for row in permission_rows}
    for permission in PERMISSION_ORDER:
        expected_no = permission_no(permission)
        row = by_no.get(expected_no)
        if row is None:
            problems.append(f"数据库缺少权限点 {expected_no} {permission.value}")
            continue
        if row.permission_code != permission.value:
            problems.append(
                f"权限点 {expected_no} 编码不一致：库 {row.permission_code} / 代码 {permission.value}"
            )
        info = PERMISSION_INFO[permission]
        for flag_field, flag_name in (
            ("flag_anonymous", "anonymous"),
            ("flag_self", "self"),
            ("flag_scope", "scope"),
            ("flag_admin", "admin"),
        ):
            db_value = bool(getattr(row, flag_field))
            code_value = flag_name in info.flags
            if db_value != code_value:
                problems.append(
                    f"权限点 {expected_no} 标记位 {flag_name} 不一致：库 {db_value} / 代码 {code_value}"
                )

    role_rows = list(session.execute(select(SysRole)).scalars())
    if len(role_rows) != len(ROLE_BY_CODE):
        problems.append(f"sys_role 行数 {len(role_rows)} != 角色矩阵 {len(ROLE_BY_CODE)}")
    role_id_by_code = {row.role_code: row.id for row in role_rows}
    for row in role_rows:
        if row.role_code not in ROLE_BY_CODE:
            problems.append(f"数据库存在代码未定义的角色 {row.role_code}")
        elif not row.is_builtin:
            problems.append(f"预置角色 {row.role_code} 的 is_builtin 被改为 0")

    bindings = list(
        session.execute(
            select(SysRolePermission.role_id, SysPermission.permission_code).join(
                SysPermission, SysPermission.id == SysRolePermission.permission_id
            )
        ).all()
    )
    actual: dict[str, set[str]] = {}
    for role_id, permission_code in bindings:
        role_code = next(
            (code for code, rid in role_id_by_code.items() if rid == role_id), None
        )
        if role_code is None:
            problems.append(f"sys_role_permission 指向不存在的角色 id={role_id}")
            continue
        actual.setdefault(role_code, set()).add(permission_code)

    for role_code, expected_permissions in ROLE_PERMISSIONS.items():
        expected = {permission.value for permission in expected_permissions}
        got = actual.get(role_code, set())
        missing = sorted(expected - got)
        extra = sorted(got - expected)
        if missing:
            problems.append(f"角色 {role_code} 缺少绑定：{', '.join(missing[:5])}")
        if extra:
            problems.append(f"角色 {role_code} 有多余绑定：{', '.join(extra[:5])}")

    return problems


def check_app(app: Any, *, session: Session | None = None) -> BindingReport:
    report = verify_bindings(collect_routes(app))
    return report


def all_problems(app: Any) -> list[str]:
    report = check_app(app)
    problems = report.problems
    with session_scope() as session:
        problems.extend(registry_problems(session))
    return problems


def run_startup_checks(app: Any) -> BindingReport:
    """启动钩子：有问题直接抛 `RuntimeError`，让进程起不来。"""
    report = check_app(app)
    with session_scope() as session:
        problems = list(report.problems) + registry_problems(session)
    if problems:
        detail = "\n".join(f"  - {item}" for item in problems)
        raise RuntimeError(f"鉴权/权限注册表自检未通过（{len(problems)} 项）：\n{detail}")
    return report


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="鉴权与权限注册表一致性校验")
    parser.add_argument("--quiet", action="store_true", help="只输出结论")
    args = parser.parse_args(argv)

    from main import app  # 延迟导入，避免 CLI 场景下重复构建应用

    report = check_app(app)
    with session_scope() as session:
        registry_issue_list = registry_problems(session)
    problems = list(report.problems) + registry_issue_list
    summary = binding_summary()
    if not args.quiet:
        print(f"bindings = {summary['total']}")
        print(f"permission_points = {summary['permission_points']}")
        print(f"pending_actions = {summary['pending_actions']}")
        print(f"deferred_permissions = {summary['deferred_permissions']}")
        print(f"unbound_routes = {len(report.unbound_routes)}")
        print(f"stale_bindings = {len(report.stale_bindings)}")
        print(f"unbound_permissions = {len(report.unbound_permissions)}")
        print(f"registry_problems = {len(registry_issue_list)}")
    if problems:
        for problem in problems:
            print(f"[FAIL] {problem}")
        return 1
    print("[OK] 鉴权与权限注册表一致")
    return 0


if __name__ == "__main__":
    sys.exit(main())
