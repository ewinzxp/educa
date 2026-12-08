"""权限点目录端点（管理接口-plan Task 4；PRD 6.3 #13）。

数据源是 `sys_permission` 表，不是代码常量：本端点是对外的注册表视图，必须反映库中
真实状态。若库与代码不一致，启动自检会拦下，而不是在这里掩盖。
"""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from core.response import ok
from db.models import SysPermission
from db.session import get_session

from .. import serializers
from ..authz import AuthContext
from ..deps import get_auth

router = APIRouter(prefix="/api/v1", tags=["admin"])


@router.get("/permissions", summary="权限点清单（按域分组）")
def list_permissions(
    _: AuthContext = Depends(get_auth),
    session: Session = Depends(get_session),
) -> dict[str, object]:
    rows = list(
        session.execute(
            select(SysPermission)
            .where(SysPermission.yn == 1)
            .order_by(SysPermission.sort_no, SysPermission.permission_no)
        ).scalars()
    )
    return ok(serializers.permission_catalog_from_rows(rows))
