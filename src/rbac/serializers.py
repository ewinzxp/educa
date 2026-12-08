"""出参序列化（camelCase，字段清单来自 PRD 6.3）。

集中在一处的理由：字段名是前后端契约，散落在各路由里改一个漏一个，联调时才暴露。
"""

from __future__ import annotations

from typing import Any

import config

from .authz import AuthContext, GrantRef
from .permissions import (
    ANONYMOUS_PERMISSIONS,
    PERMISSION_INFO,
    Permission,
    PermissionInfo,
    permission_no,
)
from .role_matrix import ROLE_BY_CODE, SCOPE_RANK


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
    *,
    nickname: str | None = None,
    institution_name: str | None = None,
    campus_name: str | None = None,
) -> dict[str, Any]:
    """前端菜单依据。除权限点外一并给出「以什么身份登录」的展示信息。

    `roleCodes`/`roleNames` 是去重后的角色清单（同一角色在不同机构各有一条授予），
    与 `roles` 的区别是**后者是授予记录、保留 scope**，前者只用于顶栏与空态文案。
    `anonymousPermissions` 单独给出：匿名权限点不属于任何角色，但前端判菜单时
    必须与角色权限同等对待，否则未登录态会把公开页判成无权。

    **码与编号都返回**：`permissions` 是权限码（`trade:order:read_self`），适合作日志与
    调试；`permissionNos` 是 PRD 5.4 的编号（`P018`），前端菜单与按钮以编号为键。
    两种表示同源同序，消费方按自己的索引方式挑一个即可，不需要自己维护映射表。
    """
    role_codes = sorted({item.role_code for item in auth.grants})
    ordered = sorted(auth.permissions, key=lambda item: permission_no(item))
    return {
        "userId": auth.user_id,
        "nickname": nickname,
        "institutionId": auth.institution_id,
        "institutionName": institution_name,
        "campusName": campus_name,
        "institutionContexts": institution_contexts,
        "roleCodes": role_codes,
        "roleNames": [_role_name(code) for code in role_codes],
        "roles": [grant(item) for item in auth.grants],
        "permissions": sorted(permission.value for permission in auth.permissions),
        "permissionNos": [permission_no(permission) for permission in ordered],
        "anonymousPermissions": sorted(
            permission.value for permission in ANONYMOUS_PERMISSIONS
        ),
        "anonymousPermissionNos": sorted(
            permission_no(permission) for permission in ANONYMOUS_PERMISSIONS
        ),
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


def _permission_refs(permission_rows: list[Any]) -> list[dict[str, Any]]:
    return [
        {"permissionNo": row.permission_no, "permissionCode": row.permission_code}
        for row in permission_rows
    ]


def role_row(
    role: Any,
    grant_count: int,
    permission_rows: list[Any] | None = None,
) -> dict[str, Any]:
    """角色行。`permission_rows` 为 None 时**不输出** `permissions` 键。

    列表默认要带权限点：前端的角色矩阵（8 角色 × 54 点）与「权限并集」统计都依赖它，
    缺了就只能逐角色再查一次详情，8 个角色就是 8 次额外请求。
    """
    data = {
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
    if permission_rows is not None:
        data["permissions"] = _permission_refs(permission_rows)
        data["permissionCount"] = len(permission_rows)
    return data


def role_detail(role: Any, permission_rows: list[Any], grant_count: int) -> dict[str, Any]:
    return role_row(role, grant_count, permission_rows)


def _widest_scope(grants: list[dict[str, Any]]) -> str | None:
    """多个授予取**最宽**档位（与 `max_scope_of` 取交集的方向相反）。

    用户的有效能力是各角色档位的并集；列表页展示「这个人最大能看多远」，
    因此取最宽。无有效授予时返回 None，前端据此显示「未授权」。
    """
    best: str | None = None
    for item in grants:
        if item.get("revokedAt") is not None:
            continue
        scope_type = item.get("scopeType")
        if not isinstance(scope_type, str):
            continue
        if best is None or SCOPE_RANK.get(scope_type, -1) > SCOPE_RANK.get(best, -1):
            best = scope_type
    return best


def user_row(
    user: Any,
    roles: list[dict[str, Any]] | None = None,
    org: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """用户行。`org` 来自 `staff_profile` 关联，学员无档案时各项为 None。

    `scopeType` 只在传入 `roles` 时计算：列表与详情都会传，但不传角色的调用点
    不应凭空给出一个「self」——那会被误读为已授权。
    """
    data = {
        "userId": user.id,
        "nickname": user.nickname,
        "realName": user.real_name,
        "mobile": user.mobile,
        "email": user.email,
        "gender": user.gender,
        "enabled": bool(user.yn),
        "institutionId": (org or {}).get("institutionId"),
        "institutionName": (org or {}).get("institutionName"),
        "campusId": (org or {}).get("campusId"),
        "campusName": (org or {}).get("campusName"),
        "createdAt": user.created_at,
    }
    if roles is not None:
        role_codes = sorted({item["roleCode"] for item in roles if item.get("revokedAt") is None})
        data["roles"] = roles
        data["roleCodes"] = role_codes
        data["roleNames"] = [_role_name(code) for code in role_codes]
        data["scopeType"] = _widest_scope(roles)
    return data


def user_grant(
    grant_row: Any,
    role_code: str,
    granted_by_name: str | None = None,
    scope_name: str | None = None,
) -> dict[str, Any]:
    """一条授予记录。`scopeName` 由调用方按档位反查节点名称后传入。

    `scopeId` 与 `scopeName` 必须成对理解：`self` 档的 `scopeId` 恒为 0（无节点），
    `all` 档同理；只有 `campus`/`institution` 档才有真实节点。页面直接显示
    `scopeName`，不必自己再按 id 查表。
    """
    return {
        "grantId": grant_row.id,
        "roleCode": role_code,
        "roleName": _role_name(role_code),
        "scopeType": grant_row.scope_type,
        "scopeId": grant_row.scope_id,
        "scopeName": scope_name,
        "grantedAt": grant_row.granted_at,
        "grantedBy": grant_row.granted_by,
        "grantedByName": granted_by_name,
        "revokedAt": None
        if grant_row.revoked_at == config.REVOKED_SENTINEL
        else grant_row.revoked_at,
        "revokeReason": grant_row.revoke_reason,
    }


def audit_row(row: Any, user_name: str | None = None) -> dict[str, Any]:
    """`userId` 是审计写入时的操作者，可能已被删除；`userName` 取不到时为 None。"""
    return {
        "auditId": row.id,
        "userId": row.user_id,
        "userName": user_name,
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
