"""RBAC 安全规则库（管理接口-plan Task 1）。

五个函数、五条规则，每个只做「判定 + 抛错」，不写库。路由层只调用不判断——
规则散落在 14 个端点里必然出现「某个端点漏了一条」，集中后可用纯单元测试全覆盖。

并发说明：最后一个超管的校验在 MySQL 上用 `SELECT ... FOR UPDATE` 串行化。SQLite
没有行锁，本工程用进程级互斥量 `admin_guard_lock` 包住「计数 + 撤销 + 提交」，
单进程部署下语义等价；多进程部署必须切 MySQL（见 `docs/design/db/database-design.md`
第 9 章迁移矩阵）。
"""

from __future__ import annotations

import threading
from typing import Any

from sqlalchemy import distinct, func, select
from sqlalchemy.orm import Session

import config
from core.error_codes import ErrorCode
from core.errors import bad_request, conflict, forbidden
from db.models import OrgCampus, SysRole, SysUserRole

from .authz import AuthContext
from .role_matrix import ROLE_BY_CODE, SCOPE_RANK
from .scope import ScopeContext, ScopeTier

#: 见模块文档：SQLite 无行锁，用进程锁替代 `SELECT ... FOR UPDATE`。
admin_guard_lock = threading.Lock()

PLATFORM_ADMIN_ROLE_CODE = "platform_admin"


def assert_not_self_grant(
    operator_id: int, target_user_id: int, *, role_id: int | None = None
) -> None:
    """不可为自己授予角色（AC-IAM-09）。"""
    if operator_id == target_user_id:
        raise forbidden(
            ErrorCode.SELF_GRANT_FORBIDDEN,
            "不能为自己授予或撤销角色",
        )
    _ = role_id  # 保留参数：将来若允许「给他人授某角色但排除自己持有」需要它


def assert_can_modify_role(operator_ctx: AuthContext, role: Any) -> None:
    """不可修改自己所持角色的权限集，也不可改超管权限集（D3、D8）。

    只堵「给自己授角色」是不够的：机构管理者只要改自己角色的权限集，就能拿到退款
    打款权限，绕过全部限制。
    """
    role_code = getattr(role, "role_code", None)
    if role_code is None:
        return
    if role_code == PLATFORM_ADMIN_ROLE_CODE and not operator_ctx.is_platform_admin:
        raise forbidden(
            ErrorCode.PLATFORM_ADMIN_REQUIRED,
            "只有平台超管可以修改超管角色的权限集",
        )
    if role_code in operator_ctx.role_codes:
        raise forbidden(
            ErrorCode.SELF_GRANT_FORBIDDEN,
            f"不能修改自己所持角色 {role_code} 的权限集",
        )


def active_admin_user_count(session: Session) -> int:
    stmt = (
        select(func.count(distinct(SysUserRole.user_id)))
        .select_from(SysUserRole)
        .join(SysRole, SysRole.id == SysUserRole.role_id)
        .where(
            SysRole.role_code == PLATFORM_ADMIN_ROLE_CODE,
            SysUserRole.revoked_at == config.REVOKED_SENTINEL,
        )
    )
    return int(session.execute(stmt).scalar() or 0)


def assert_last_admin_protected(session: Session, grant: Any) -> None:
    """该授予属于超管且为最后一个有效超管时拒绝（AC-IAM-10）。

    调用方必须已持有 `admin_guard_lock`，否则计数与撤销之间存在 TOCTOU 窗口。
    """
    role_code = getattr(grant, "role_code", None)
    if role_code != PLATFORM_ADMIN_ROLE_CODE:
        return
    if active_admin_user_count(session) <= 1:
        raise conflict(
            ErrorCode.LAST_ADMIN_PROTECTED,
            "不能移除最后一个平台超管",
        )


def _assert_scope_type_known(scope_type: str) -> None:
    if scope_type not in SCOPE_RANK:
        raise bad_request(
            ErrorCode.ROLE_SCOPE_INVALID,
            f"未知的数据范围档位：{scope_type}",
        )


def assert_role_scope_valid(
    role_code: str,
    scope_type: str,
    max_scope_type: str | None = None,
) -> None:
    """新建/修改角色时 `scope_type` 必须 ≤ `max_scope_type`（FR-IAM-02）。"""
    _assert_scope_type_known(scope_type)
    ceiling = max_scope_type
    if ceiling is None:
        role_def = ROLE_BY_CODE.get(role_code)
        ceiling = role_def.max_scope_type if role_def else scope_type
    _assert_scope_type_known(ceiling)
    if SCOPE_RANK[scope_type] > SCOPE_RANK[ceiling]:
        raise bad_request(
            ErrorCode.ROLE_SCOPE_INVALID,
            f"数据范围 {scope_type} 超过角色 {role_code} 的上限 {ceiling}",
        )


def assert_grant_scope_manageable(
    session: Session,
    operator_scope: ScopeContext,
    role: Any,
    scope_type: str,
    scope_id: int,
) -> None:
    """授予的组织节点必须在调用者可管理范围内（FR-IAM-07）。

    可管理范围：`all` 不限；`institution` 限本机构及其下属校区；`campus` 限本校区；
    `self` 一律拒绝（自助域不能授予他人）。
    """
    _assert_scope_type_known(scope_type)
    ceiling = getattr(role, "max_scope_type", None) or scope_type
    if SCOPE_RANK[scope_type] > SCOPE_RANK[ceiling]:
        raise bad_request(
            ErrorCode.ROLE_SCOPE_INVALID,
            f"授予范围 {scope_type} 超过角色上限 {ceiling}",
        )

    if scope_type in ("self", "all"):
        return

    if operator_scope.tier is ScopeTier.ALL:
        return
    if operator_scope.tier is ScopeTier.SELF:
        raise bad_request(
            ErrorCode.ROLE_SCOPE_INVALID,
            "自助域用户不能为他人授予组织节点",
        )

    if scope_type == "institution":
        # 校区档管理者即使能推出所属机构，也不能按机构授予：可管理范围由**档位**决定，
        # 不由「能反查到哪个机构」决定，否则校区客服就能给自己授机构级角色。
        if operator_scope.tier is not ScopeTier.INSTITUTION:
            raise bad_request(
                ErrorCode.ROLE_SCOPE_INVALID,
                f"{operator_scope.tier} 档不能授予机构级角色",
            )
        if scope_id not in operator_scope.institution_ids:
            raise bad_request(
                ErrorCode.ROLE_SCOPE_INVALID,
                f"机构 {scope_id} 不在可管理范围内",
            )
        return

    # scope_type == "campus"
    if scope_id in operator_scope.campus_ids:
        return
    campus = session.get(OrgCampus, scope_id)
    if (
        campus is not None
        and operator_scope.tier is ScopeTier.INSTITUTION
        and campus.institution_id in operator_scope.institution_ids
    ):
        return
    raise bad_request(
        ErrorCode.ROLE_SCOPE_INVALID,
        f"校区 {scope_id} 不在可管理范围内",
    )


def assert_role_not_in_use(session: Session, role_id: int) -> None:
    """角色仍有有效授予时不能删除（409）。"""
    stmt = (
        select(func.count(SysUserRole.id))
        .select_from(SysUserRole)
        .where(
            SysUserRole.role_id == role_id,
            SysUserRole.revoked_at == config.REVOKED_SENTINEL,
        )
    )
    if int(session.execute(stmt).scalar() or 0) > 0:
        raise conflict(ErrorCode.ROLE_IN_USE, "该角色仍有生效授予，不能删除")
