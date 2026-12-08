"""出参序列化（camelCase，字段清单来自 PRD 6.3）。

集中在一处的理由：字段名是前后端契约，散落在各路由里改一个漏一个，联调时才暴露。
"""

from __future__ import annotations

from typing import Any

import config

from .authz import AuthContext, GrantRef
from .permissions import PERMISSION_INFO, Permission, PermissionInfo
from .role_matrix import ROLE_BY_CODE


def _role_name(role_code: str) -> str:
    role = ROLE_BY_CODE.get(role_code)
    return role.role_name if role else role_code


def grant(grant_ref: GrantRef) -> dict[str, Any]:
    return {
        "grantId": grant_ref.grant_id,
        "roleCode": grant_ref.role_code,
        "roleName": _role_name(grant_ref.role_code),
        "scopeType": grant_ref.scope_type,
        "scopeId": grant_ref.scope_id,
    }


def me_permissions(
    auth: AuthContext,
    institution_contexts: list[dict[str, Any]],
) -> dict[str, Any]:
    return {
        "userId": auth.user_id,
        "institutionId": auth.institution_id,
        "institutionContexts": institution_contexts,
        "roles": [grant(item) for item in auth.grants],
        "permissions": sorted(permission.value for permission in auth.permissions),
        "scopeType": auth.scope_type,
    }


def permission_item(permission: Permission, info: PermissionInfo) -> dict[str, Any]:
    return {
        "permissionNo": info.permission_no,
        "permissionCode": info.permission_code,
        "permissionName": info.permission_name,
        "domain": info.domain,
        "resource": info.resource,
        "action": info.action,
        "anonymous": "anonymous" in info.flags,
        "self": "self" in info.flags,
        "scope": "scope" in info.flags,
        "admin": "admin" in info.flags,
    }


def permission_catalog() -> dict[str, Any]:
    """按域分组，域顺序固定（PRD 5.4 的 8 个域），组内按编号。"""
    return _group_permissions(
        [permission_item(permission, info) for permission, info in PERMISSION_INFO.items()]
    )


def permission_catalog_from_rows(rows: list[Any]) -> dict[str, Any]:
    """同一形态，但数据源是 `sys_permission` 表。

    目录端点刻意读表而不是读常量：它是对外的注册表视图，必须反映库中真实状态。
    若库与代码不一致，应由启动自检报错，而不是在这里用常量掩盖。
    """
    items = [
        {
            "permissionNo": row.permission_no,
            "permissionCode": row.permission_code,
            "permissionName": row.permission_name,
            "domain": row.domain,
            "resource": row.resource,
            "action": row.action,
            "anonymous": bool(row.flag_anonymous),
            "self": bool(row.flag_self),
            "scope": bool(row.flag_scope),
            "admin": bool(row.flag_admin),
            "enabled": bool(row.yn),
        }
        for row in rows
    ]
    return _group_permissions(items)


def _group_permissions(items: list[dict[str, Any]]) -> dict[str, Any]:
    domain_order = [
        "course",
        "marketing",
        "trade",
        "learning",
        "interaction",
        "service",
        "user",
        "system",
    ]
    grouped: dict[str, list[dict[str, Any]]] = {domain: [] for domain in domain_order}
    for item in items:
        grouped.setdefault(item["domain"], []).append(item)
    for bucket in grouped.values():
        bucket.sort(key=lambda item: item["permissionNo"])
    return {
        "total": len(items),
        "domains": [
            {"domain": domain, "permissions": bucket}
            for domain, bucket in grouped.items()
            if bucket
        ],
    }


def role_row(role: Any, grant_count: int) -> dict[str, Any]:
    return {
        "roleId": role.id,
        "roleCode": role.role_code,
        "roleName": role.role_name,
        "scopeType": role.scope_type,
        "maxScopeType": role.max_scope_type,
        "builtin": bool(role.is_builtin),
        "enabled": bool(role.yn),
        "remark": role.remark,
        "grantCount": grant_count,
        "sortNo": role.sort_no,
    }


def role_detail(role: Any, permission_rows: list[Any], grant_count: int) -> dict[str, Any]:
    data = role_row(role, grant_count)
    data["permissions"] = [
        {"permissionNo": row.permission_no, "permissionCode": row.permission_code}
        for row in permission_rows
    ]
    return data


def user_row(user: Any, roles: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    data = {
        "userId": user.id,
        "nickname": user.nickname,
        "realName": user.real_name,
        "mobile": user.mobile,
        "email": user.email,
        "gender": user.gender,
        "enabled": bool(user.yn),
        "createdAt": user.created_at,
    }
    if roles is not None:
        data["roles"] = roles
    return data


def user_grant(grant_row: Any, role_code: str) -> dict[str, Any]:
    return {
        "grantId": grant_row.id,
        "roleCode": role_code,
        "roleName": _role_name(role_code),
        "scopeType": grant_row.scope_type,
        "scopeId": grant_row.scope_id,
        "grantedAt": grant_row.granted_at,
        "grantedBy": grant_row.granted_by,
        "revokedAt": None
        if grant_row.revoked_at == config.REVOKED_SENTINEL
        else grant_row.revoked_at,
        "revokeReason": grant_row.revoke_reason,
    }


def audit_row(row: Any) -> dict[str, Any]:
    return {
        "auditId": row.id,
        "userId": row.user_id,
        "institutionId": row.institution_id,
        "requestId": row.request_id,
        "httpMethod": row.http_method,
        "pathTemplate": row.path_template,
        "requiredPermission": row.required_permission,
        "result": row.result,
        "denyType": row.deny_type,
        "detail": row.detail,
        "clientIp": row.client_ip,
        "createdAt": row.created_at,
    }
