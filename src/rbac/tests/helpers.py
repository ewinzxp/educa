"""测试共享常量与构造器（不放夹具，避免 pytest 二次导入 conftest）。"""

from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

# 演示账号（docs/design/db/init_data.sql 第 3 段）
ADMIN_USER_ID = 70001  # platform_admin / all
MANAGER_USER_ID = 70002  # management / institution 1 + institution 2
OPERATIONS_USER_ID = 70003  # operations / institution 1
SERVICE_USER_ID = 70004  # service / campus 1（另有一条已撤销的 operations）
SALES_USER_ID = 70005  # sales / campus 1
ACADEMIC_USER_ID = 70006  # academic / institution 1
TEACHER_USER_ID = 70007  # teacher / campus 1
STUDENT_USER_ID = 70008  # student / self
OTHER_STUDENT_USER_ID = 70009  # student / self
ROLELESS_USER_ID = 70010  # 零角色，用于验证 NO_ROLE_ASSIGNED

INSTITUTION_1 = 1
INSTITUTION_2 = 2
CAMPUS_1 = 1
CAMPUS_3 = 3


def headers(user_id: int, institution_id: int | None = None) -> dict[str, str]:
    result = {"X-User-Id": str(user_id)}
    if institution_id is not None:
        result["X-Institution-Id"] = str(institution_id)
    return result


def grant_role(
    db: Session,
    user_id: int,
    role_code: str,
    scope_type: str | None = None,
    scope_id: int = 0,
    *,
    granted_by: int | None = None,
) -> int:
    """测试内授权：写一条生效授予并失效缓存。"""
    import config
    from core.timeutil import now_str
    from db.models import SysRole, SysUserRole
    from rbac import authz
    from rbac.role_matrix import ROLE_BY_CODE

    role = db.query(SysRole).filter(SysRole.role_code == role_code).one()
    now = now_str()
    grant = SysUserRole(
        user_id=user_id,
        role_id=role.id,
        scope_type=scope_type or ROLE_BY_CODE[role_code].scope_type,
        scope_id=scope_id,
        granted_by=granted_by,
        granted_at=now,
        revoked_at=config.REVOKED_SENTINEL,
        revoke_reason=None,
        created_at=now,
        updated_at=now,
    )
    db.add(grant)
    db.commit()
    authz.invalidate_all()
    return int(grant.id)


def create_user(db: Session, nickname: str, mobile: str | None = None) -> int:
    from core.timeutil import now_str
    from db.models import SysUser

    now = now_str()
    user = SysUser(
        nickname=nickname,
        mobile=mobile,
        email=None,
        yn=1,
        created_at=now,
        updated_at=now,
    )
    db.add(user)
    db.commit()
    return int(user.id)


def body(response: Any) -> dict[str, Any]:
    return response.json()
