"""路由 → 权限点的声明式绑定表（鉴权执行引擎-plan Task 4）。

全系统只有这一处回答「这个端点需要什么权限」。业务路由文件不写 `Depends(require(...))`，
也不写角色判断——这是 NFR-14「新增端点改动文件数 ≤ 3」与 P5「单一判定入口」的落地方式。

键为 `(HTTP 方法, 路由模板)`：模板含 `{role_id}` 这类路径参数，比实际路径稳定。
"""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass
from enum import StrEnum

from .permissions import (
    ADMIN_PERMISSIONS,
    ANONYMOUS_PERMISSIONS,
    PERMISSION_ORDER,
    SCOPE_PERMISSIONS,
    SELF_PERMISSIONS,
    Permission,
    permission_no,
)


class BindingKind(StrEnum):
    """三种非权限点绑定。"""

    ANONYMOUS = "anonymous"
    SIGNATURE = "signature"
    IDENTITY = "identity"


type Binding = Permission | BindingKind

#: 守卫不拦截的路径：文档、健康检查（/health 由框架自身回答）。
GUARD_EXEMPT_PATHS: frozenset[str] = frozenset(
    {"/health", "/docs", "/redoc", "/openapi.json", "/docs/oauth2-redirect"}
)

#: 已实现端点的绑定。当前 `src/` 只交付 RBAC 域，业务域路由随各自模块接入时在此追加；
#: 「绑定存在但路由不存在」会被启动自检判为 stale，因此不能提前占位。
ROUTE_BINDINGS: dict[tuple[str, str], Binding] = {
    # 仅需身份：查自己的权限，不能绑权限点，否则死锁（PRD 6.3 注）
    ("GET", "/api/v1/me/permissions"): BindingKind.IDENTITY,
    # 角色管理
    ("POST", "/api/v1/roles"): Permission.SYSTEM_ROLE_WRITE,
    ("PUT", "/api/v1/roles/{role_id}"): Permission.SYSTEM_ROLE_WRITE,
    ("GET", "/api/v1/roles"): Permission.SYSTEM_ROLE_READ,
    ("GET", "/api/v1/roles/{role_id}"): Permission.SYSTEM_ROLE_READ,
    ("PUT", "/api/v1/roles/{role_id}/permissions"): Permission.SYSTEM_ROLE_UPDATE_PERMISSIONS,
    # 账号与授予
    ("POST", "/api/v1/users"): Permission.SYSTEM_USER_CREATE,
    ("GET", "/api/v1/users"): Permission.SYSTEM_USER_READ,
    ("GET", "/api/v1/users/{user_id}"): Permission.SYSTEM_USER_READ,
    ("PATCH", "/api/v1/users/{user_id}/status"): Permission.SYSTEM_USER_UPDATE_STATUS,
    ("GET", "/api/v1/users/{user_id}/roles"): Permission.SYSTEM_USER_ASSIGN_ROLE,
    ("POST", "/api/v1/users/{user_id}/roles"): Permission.SYSTEM_USER_ASSIGN_ROLE,
    ("DELETE", "/api/v1/users/{user_id}/roles/{grant_id}"): Permission.SYSTEM_USER_ASSIGN_ROLE,
    # 目录与审计
    ("GET", "/api/v1/permissions"): Permission.SYSTEM_PERMISSION_READ,
    ("GET", "/api/v1/auth-audit-logs"): Permission.SYSTEM_AUDIT_LOG_READ,
}

#: P2 作业域十个权限点当前没有端点（端点属 M5）。登记为「作业动作」，
#: 使 FR-IAM-30「每个权限点至少有一个承载」在 M1~M4 期间成立（模块总览第五节）。
PENDING_ACTIONS: dict[Permission, str] = {
    Permission.SERVICE_TICKET_READ_SCOPE: "范围内工单列表与详情，端点属 M5",
    Permission.SERVICE_TICKET_ASSIGN: "工单指派，端点属 M5",
    Permission.SERVICE_TICKET_CLOSE: "工单结案，端点属 M5",
    Permission.SERVICE_TICKET_FOLLOW_WRITE: "追加跟进记录，端点属 M5",
    Permission.TRADE_REFUND_READ_SCOPE: "范围内退款列表与详情，端点属 M5",
    Permission.TRADE_REFUND_APPROVE: "退款审批通过，端点属 M5",
    Permission.TRADE_REFUND_REJECT: "退款驳回，端点属 M5",
    Permission.TRADE_REFUND_PAYOUT: "退款打款确认，端点属 M5",
    Permission.MARKETING_CONSULTATION_ASSIGN: "咨询分配改派，端点属 M5",
    Permission.USER_STUDENT_PROFILE_READ_SCOPE: "范围内学员档案查看，端点属 M5",
}


#: 尚未实现的权限点：P001~P035 对应公共域与自助域端点，随业务模块接入时在
#: `ROUTE_BINDINGS` 补声明。这不是「允许漏挂」——启动自检仍会要求每个权限点
#: 落在「已绑定 / 作业动作 / 本表」三者之一，新增权限点若三处都没有，仍会失败。
DEFERRED_PERMISSIONS: dict[Permission, str] = {
    permission: "公共域/自助域端点随业务模块交付；RBAC 模块只交付管理域"
    for permission in PERMISSION_ORDER[:35]
}


def binding_for(method: str, path: str) -> Binding | None:
    """守卫的查询入口；未声明返回 `None`。"""
    return ROUTE_BINDINGS.get((method.upper(), path))


def is_exempt(path: str) -> bool:
    return path in GUARD_EXEMPT_PATHS or path.startswith(("/docs", "/redoc"))


@dataclass(frozen=True)
class BindingReport:
    unbound_routes: tuple[str, ...]
    stale_bindings: tuple[str, ...]
    unbound_permissions: tuple[str, ...]

    @property
    def problems(self) -> list[str]:
        problems: list[str] = []
        for route in self.unbound_routes:
            problems.append(f"路由未声明所需权限点：{route}")
        for binding in self.stale_bindings:
            problems.append(f"绑定指向不存在的路由：{binding}")
        for permission in self.unbound_permissions:
            problems.append(f"权限点没有承载（端点或作业动作）：{permission}")
        return problems

    @property
    def ok(self) -> bool:
        return not self.problems


def verify_bindings(routes: Iterable[tuple[str, str]]) -> BindingReport:
    """路由集合与绑定表双向校验（FR-IAM-30）。

    `routes` 为 `(方法, 路由模板)` 的可迭代对象，由调用方从 `app.routes` 抽取，
    避免本模块反向依赖 FastAPI 应用实例。
    """
    registered = {(method.upper(), path) for method, path in routes if not is_exempt(path)}
    declared = set(ROUTE_BINDINGS)

    unbound = tuple(sorted(f"{method} {path}" for method, path in registered - declared))
    stale = tuple(sorted(f"{method} {path}" for method, path in declared - registered))

    referenced = {binding for binding in ROUTE_BINDINGS.values() if isinstance(binding, Permission)}
    covered = referenced | set(PENDING_ACTIONS) | set(DEFERRED_PERMISSIONS)
    unbound_permissions = tuple(
        f"{permission_no(permission)} {permission.value}"
        for permission in PERMISSION_ORDER
        if permission not in covered
    )
    return BindingReport(
        unbound_routes=unbound,
        stale_bindings=stale,
        unbound_permissions=unbound_permissions,
    )


def binding_summary() -> dict[str, int]:
    """绑定分布，供启动日志与测试断言（不硬编码数字到实现里）。"""
    anonymous = sum(1 for value in ROUTE_BINDINGS.values() if value == BindingKind.ANONYMOUS)
    signature = sum(1 for value in ROUTE_BINDINGS.values() if value == BindingKind.SIGNATURE)
    identity = sum(1 for value in ROUTE_BINDINGS.values() if value == BindingKind.IDENTITY)
    permissions = sum(1 for value in ROUTE_BINDINGS.values() if isinstance(value, Permission))
    return {
        "total": len(ROUTE_BINDINGS),
        "anonymous": anonymous,
        "signature": signature,
        "identity": identity,
        "permission": permissions,
        "permission_points": len(PERMISSION_ORDER),
        "anonymous_points": len(ANONYMOUS_PERMISSIONS),
        "self_points": len(SELF_PERMISSIONS),
        "scope_points": len(SCOPE_PERMISSIONS),
        "admin_points": len(ADMIN_PERMISSIONS),
        "pending_actions": len(PENDING_ACTIONS),
        "deferred_permissions": len(DEFERRED_PERMISSIONS),
    }
