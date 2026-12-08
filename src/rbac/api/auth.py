"""`GET /api/v1/me/permissions` —— 前端菜单与按钮的权限依据（鉴权执行引擎-plan Task 7）。

该端点**不绑权限点**：查自己的权限若还要先有权限就形成死锁（PRD 6.3 注）。
零角色用户返回 200 + 空数组，而不是 403 —— 前端需要据此渲染「无任何功能」的空态。
"""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from core.response import ok
from db.models import OrgCampus, OrgInstitution, StaffProfile, SysUser
from db.session import get_session

from .. import serializers
from ..authz import AuthContext, available_institutions
from ..deps import get_auth

router = APIRouter(prefix="/api/v1", tags=["auth"])


@router.get("/me/permissions", summary="当前用户的权限点与数据范围")
def me_permissions(
    auth: AuthContext = Depends(get_auth),
    session: Session = Depends(get_session),
) -> dict[str, object]:
    institution_ids = available_institutions(session, auth.user_id)
    names: dict[int, str] = {}
    if institution_ids:
        rows = session.execute(
            select(OrgInstitution.id, OrgInstitution.institution_name).where(
                OrgInstitution.id.in_(institution_ids)
            )
        ).all()
        names = {int(row[0]): str(row[1]) for row in rows}
    contexts = [
        {
            "institutionId": institution_id,
            "institutionName": names.get(institution_id),
            "active": institution_id == auth.institution_id,
        }
        for institution_id in institution_ids
    ]
    nickname = session.execute(
        select(SysUser.nickname).where(SysUser.id == auth.user_id)
    ).scalar_one_or_none()
    # 校区取自职员档案：只有职员才有固定校区，学员的校区随班次走（后续模块）。
    campus_name = session.execute(
        select(OrgCampus.campus_name)
        .join(StaffProfile, StaffProfile.campus_id == OrgCampus.id)
        .where(StaffProfile.user_id == auth.user_id, StaffProfile.yn == 1)
    ).scalars().first()
    return ok(
        serializers.me_permissions(
            auth,
            contexts,
            nickname=None if nickname is None else str(nickname),
            institution_name=names.get(auth.institution_id) if auth.institution_id else None,
            campus_name=None if campus_name is None else str(campus_name),
        )
    )
