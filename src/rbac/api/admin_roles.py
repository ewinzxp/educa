"""角色管理端点（管理接口-plan Task 2；PRD 6.3 #1~#5）。

写操作顺序固定：**校验 → 写入并提交 → 失效缓存 → 写审计**。顺序不可调换：
先校验后写避免脏数据；写完立即失效，否则同一秒内的下一个请求仍读到旧权限（FR-IAM-27）；
审计放在提交之后，因为它用独立事务，若在写事务未提交时插入，SQLite 会直接锁冲突。
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy import delete, distinct, func, select
from sqlalchemy.orm import Session

import config
from core.error_codes import ErrorCode
from core.errors import bad_request, conflict, forbidden, not_found
from core.pagination import PageParams, page_params
from core.response import ok, page
from core.timeutil import now_str
from db.models import SysPermission, SysRole, SysRolePermission, SysUserRole
from db.session import get_session

from .. import audit, authz, rules, serializers
from ..authz import AuthContext
from ..deps import get_auth
from ..permissions import permission_by_code
from ..schemas import RoleCreateIn, RolePermissionOverwriteIn, RoleUpdateIn

router = APIRouter(prefix="/api/v1", tags=["admin"])

_DEFAULT_SORT_NO = 100


def _role_or_404(session: Session, role_id: int) -> SysRole:
    role = session.get(SysRole, role_id)
    if role is None:
        raise not_found(ErrorCode.ROLE_NOT_FOUND, f"角色 {role_id} 不存在")
    return role


def _grant_count_expression() -> Any:
    """有效授予的**去重人数**（同一人在两个校区持有同一角色算 1 人）。"""
    return (
        select(func.count(distinct(SysUserRole.user_id)))
        .where(
            SysUserRole.role_id == SysRole.id,
            SysUserRole.revoked_at == config.REVOKED_SENTINEL,
        )
        .correlate(SysRole)
        .scalar_subquery()
    )


def _grant_count(session: Session, role_id: int) -> int:
    stmt = select(func.count(distinct(SysUserRole.user_id))).where(
        SysUserRole.role_id == role_id,
        SysUserRole.revoked_at == config.REVOKED_SENTINEL,
    )
    return int(session.execute(stmt).scalar() or 0)


def _role_permission_rows(session: Session, role_id: int) -> list[Any]:
    stmt = (
        select(SysPermission)
        .join(SysRolePermission, SysRolePermission.permission_id == SysPermission.id)
        .where(SysRolePermission.role_id == role_id, SysPermission.yn == 1)
        .order_by(SysPermission.permission_no)
    )
    return list(session.execute(stmt).scalars())


def _permissions_by_role(session: Session, role_ids: list[int]) -> dict[int, list[Any]]:
    """一次查回整页角色的权限点，避免逐角色再查详情（8 个角色就是 8 次往返）。

    角色矩阵（8 角色 × 54 点）与「权限并集」统计都依赖这份数据。
    """
    if not role_ids:
        return {}
    rows = session.execute(
        select(SysRolePermission.role_id, SysPermission)
        .join(SysPermission, SysPermission.id == SysRolePermission.permission_id)
        .where(SysRolePermission.role_id.in_(role_ids), SysPermission.yn == 1)
        .order_by(SysPermission.permission_no)
    ).all()
    grouped: dict[int, list[Any]] = {}
    for role_id, permission in rows:
        grouped.setdefault(int(role_id), []).append(permission)
    return grouped


def _role_brief(role: SysRole) -> dict[str, Any]:
    return {
        "roleId": role.id,
        "roleCode": role.role_code,
        "roleName": role.role_name,
        "scopeType": role.scope_type,
        "maxScopeType": role.max_scope_type,
    }


@router.post("/roles", summary="创建角色")
def create_role(
    payload: RoleCreateIn,
    auth: AuthContext = Depends(get_auth),
    session: Session = Depends(get_session),
) -> dict[str, object]:
    max_scope = payload.max_scope_type or payload.scope_type
    rules.assert_role_scope_valid(payload.role_code, payload.scope_type, max_scope)

    existing = session.execute(
        select(SysRole.id).where(SysRole.role_code == payload.role_code)
    ).first()
    if existing is not None:
        raise conflict(ErrorCode.ROLE_CODE_EXISTS, f"角色编码 {payload.role_code} 已存在")

    now = now_str()
    role = SysRole(
        role_code=payload.role_code,
        role_name=payload.role_name,
        scope_type=payload.scope_type,
        max_scope_type=max_scope,
        is_builtin=0,
        sort_no=_DEFAULT_SORT_NO,
        remark=payload.remark,
        yn=1,
        created_at=now,
        updated_at=now,
    )
    session.add(role)
    session.flush()
    session.commit()

    authz.invalidate_all()
    audit.record_grant_change(
        operator_id=auth.user_id,
        target_user_id=None,
        role_code=role.role_code,
        before=None,
        after=_role_brief(role),
        action="create_role",
        path_template="/api/v1/roles",
        institution_id=auth.institution_id,
    )
    # 返回与列表/详情同构的行，前端不必为「刚创建的角色」维护另一套字段解读。
    return ok(serializers.role_row(role, 0, []))


@router.put("/roles/{role_id}", summary="修改角色名称 / 数据范围 / 启停")
def update_role(
    role_id: int,
    payload: RoleUpdateIn,
    auth: AuthContext = Depends(get_auth),
    session: Session = Depends(get_session),
) -> dict[str, object]:
    role = _role_or_404(session, role_id)
    if role.role_code == rules.PLATFORM_ADMIN_ROLE_CODE and payload.enabled is False:
        raise forbidden(ErrorCode.PLATFORM_ADMIN_REQUIRED, "平台超管角色不可停用")

    target_scope = payload.scope_type or role.scope_type
    target_max = payload.max_scope_type or role.max_scope_type
    rules.assert_role_scope_valid(role.role_code, target_scope, target_max)
    if payload.max_scope_type is not None and payload.scope_type is None:
        rules.assert_role_scope_valid(role.role_code, role.scope_type, target_max)

    before = _role_brief(role)
    if payload.role_name is not None:
        role.role_name = payload.role_name
    role.scope_type = target_scope
    role.max_scope_type = target_max
    if payload.remark is not None:
        role.remark = payload.remark
    if payload.enabled is not None:
        role.yn = 1 if payload.enabled else 0
    role.updated_at = now_str()
    session.flush()
    session.commit()

    authz.invalidate_all()
    audit.record_grant_change(
        operator_id=auth.user_id,
        target_user_id=None,
        role_code=role.role_code,
        before=before,
        after=_role_brief(role),
        action="update_role",
        path_template="/api/v1/roles/{role_id}",
        institution_id=auth.institution_id,
    )
    return ok(
        serializers.role_row(
            role,
            _grant_count(session, role_id),
            _role_permission_rows(session, role_id),
        )
    )


@router.get("/roles", summary="角色列表")
def list_roles(
    page_ctx: PageParams = Depends(page_params),
    keyword: str | None = Query(default=None, description="按编码或名称模糊搜索"),
    enabled: bool | None = Query(default=None),
    _: AuthContext = Depends(get_auth),
    session: Session = Depends(get_session),
) -> dict[str, object]:
    conditions = []
    if keyword:
        like = f"%{keyword.strip()}%"
        conditions.append(SysRole.role_code.like(like) | SysRole.role_name.like(like))
    if enabled is not None:
        conditions.append(SysRole.yn == (1 if enabled else 0))

    total = int(
        session.execute(select(func.count()).select_from(SysRole).where(*conditions)).scalar()
        or 0
    )
    grant_count = _grant_count_expression()
    rows = session.execute(
        select(SysRole, grant_count.label("grant_count"))
        .where(*conditions)
        .order_by(SysRole.sort_no, SysRole.id)
        .offset(page_ctx.offset)
        .limit(page_ctx.limit)
    ).all()
    permissions_by_role = _permissions_by_role(session, [int(role.id) for role, _ in rows])
    items = [
        serializers.role_row(role, int(count or 0), permissions_by_role.get(int(role.id), []))
        for role, count in rows
    ]
    return ok(page(items, page_ctx.page_no, page_ctx.page_size, total))


@router.get("/roles/{role_id}", summary="角色详情（含权限点）")
def get_role(
    role_id: int,
    _: AuthContext = Depends(get_auth),
    session: Session = Depends(get_session),
) -> dict[str, object]:
    role = _role_or_404(session, role_id)
    permissions = _role_permission_rows(session, role_id)
    return ok(serializers.role_detail(role, permissions, _grant_count(session, role_id)))


@router.put("/roles/{role_id}/permissions", summary="全量覆盖角色权限")
def overwrite_role_permissions(
    role_id: int,
    payload: RolePermissionOverwriteIn,
    auth: AuthContext = Depends(get_auth),
    session: Session = Depends(get_session),
) -> dict[str, object]:
    role = _role_or_404(session, role_id)
    # 先判超管不可改写，再判「不可改自己所持角色」：对超管本人来说两条都成立，
    # 报 PLATFORM_ADMIN_REQUIRED 更能说清原因（不是权限不够，而是该集合由内置矩阵保证）。
    if role.role_code == rules.PLATFORM_ADMIN_ROLE_CODE:
        raise forbidden(
            ErrorCode.PLATFORM_ADMIN_REQUIRED,
            "平台超管的权限集由内置矩阵保证，不支持改写",
        )
    rules.assert_can_modify_role(auth, role)

    codes = [code.strip() for code in payload.permission_codes if code and code.strip()]
    unknown = [code for code in codes if permission_by_code(code) is None]
    if unknown:
        raise bad_request(
            ErrorCode.PERMISSION_NOT_FOUND,
            f"未知权限码：{', '.join(sorted(set(unknown))[:5])}",
        )

    permission_rows = list(
        session.execute(select(SysPermission).where(SysPermission.permission_code.in_(codes)))
        .scalars()
    )
    target_ids = {row.id for row in permission_rows}
    current_ids = {
        int(row[0])
        for row in session.execute(
            select(SysRolePermission.permission_id).where(SysRolePermission.role_id == role_id)
        ).all()
    }

    added_ids = target_ids - current_ids
    removed_ids = current_ids - target_ids
    now = now_str()
    if removed_ids:
        session.execute(
            delete(SysRolePermission).where(
                SysRolePermission.role_id == role_id,
                SysRolePermission.permission_id.in_(removed_ids),
            )
        )
    for permission_id in sorted(added_ids):
        session.add(
            SysRolePermission(role_id=role_id, permission_id=permission_id, created_at=now)
        )
    role.updated_at = now
    session.flush()
    session.commit()

    authz.invalidate_all()
    code_by_id = {row.id: row.permission_code for row in permission_rows}
    added_codes = sorted(code_by_id[pid] for pid in added_ids if pid in code_by_id)
    removed_codes = sorted(
        str(row[0])
        for row in session.execute(
            select(SysPermission.permission_code).where(SysPermission.id.in_(removed_ids))
        ).all()
    )
    audit.record_grant_change(
        operator_id=auth.user_id,
        target_user_id=None,
        role_code=role.role_code,
        before={"count": len(current_ids)},
        after={"count": len(target_ids), "added": added_codes, "removed": removed_codes},
        action="overwrite_role_permissions",
        path_template="/api/v1/roles/{role_id}/permissions",
        institution_id=auth.institution_id,
    )
    return ok({"added": added_codes, "removed": removed_codes, "total": len(target_ids)})
