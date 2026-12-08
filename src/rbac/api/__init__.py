"""RBAC 域 HTTP 路由。

四个管理资源按 PRD 6.3 拆文件（角色 / 账号 / 目录 / 审计），另加一个「我的权限」。
所有授权判定都在全局守卫里完成，这些文件不写任何角色判断（FR-IAM-13）。
"""

from __future__ import annotations

from .admin_audit import router as admin_audit_router
from .admin_catalog import router as admin_catalog_router
from .admin_roles import router as admin_roles_router
from .admin_users import router as admin_users_router
from .auth import router as auth_router

ROUTERS = (
    auth_router,
    admin_roles_router,
    admin_users_router,
    admin_catalog_router,
    admin_audit_router,
)

__all__ = ["ROUTERS"]
