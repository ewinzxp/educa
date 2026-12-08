"""账号与角色授予端点（管理接口-plan Task 3；PRD 6.3 #6~#12）。

三条安全约束在实现里各有一处落点：
- **建用户只授 `student`**：入参根本不接受 `roleCodes`（D4）。合并会让「建账号」携带任意授权。
- **授予范围**：`assert_grant_scope_manageable` 校验 `scope_id` 属于调用者可管理范围。
- **不可自提权**：`assert_not_self_grant` 拦「给自己授角色」；改自己角色的权限集由
  `assert_can_modify_role` 拦（两条路径都要堵，只堵前者等于没堵）。

用户列表的 `total` 与明细共用同一份 `where`（FR-IAM-23），不按全库统计。
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

import config
from core.error_codes import ErrorCode
from core.errors import bad_request, conflict, not_found
from core.pagination import PageParams, page_params
from core.response import ok, page
from core.timeutil import now_str
from db.models import (
    OrgCampus,
    OrgInstitution,
    StaffProfile,
    StudentProfile,
    SysRole,
    SysUser,
    SysUserRole,
)
from db.session import get_session

from .. import audit, authz, rules, serializers
from ..authz import AuthContext
from ..deps import get_auth, get_scope_context
from ..schemas import GrantCreateIn, UserCreateIn, UserStatusIn
from ..scope import ScopeContext, ScopeTier

router = APIRouter(prefix="/api/v1", tags=["admin"])

DEFAULT_STUDENT_ROLE = "student"


def _scope_filter(scope: ScopeContext) -> Any | None:
    """用户可见范围：本人 + 与本机构/本校区有任职关系的职员 + 全部学员。

    `student_profile` 没有 `institution_id` 列（PRD 数据模型如此），无法从档案推出
    「学员属于哪个机构」。若把学员整体排除，机构管理者就永远无法给学员授角色
    （PRD 6.3 #11 要求授予在可管理范围内完成），因此这里对学员放开。
    风险评估：学员只持有 `self` 档权限，跨机构可见不会带来数据越权；学员的机构归属
    应随报名关系建立（`student_cohort_rel`），属后续模块的范围，不在本模块臆造列。
    """
    if scope.tier is ScopeTier.ALL:
        return None
    if scope.tier is ScopeTier.SELF:
        return SysUser.id == scope.user_id
    if not scope.institution_ids and not scope.campus_ids:
        return SysUser.id == scope.user_id
    if scope.tier is ScopeTier.CAMPUS and scope.campus_ids:
        staff_sub = select(StaffProfile.user_id).where(
            StaffProfile.yn == 1,
            StaffProfile.campus_id.in_(sorted(scope.campus_ids)),
        )
    else:
        staff_sub = select(StaffProfile.user_id).where(
            StaffProfile.yn == 1,
            StaffProfile.institution_id.in_(sorted(scope.institution_ids)),
        )
    student_sub = select(StudentProfile.user_id).where(StudentProfile.yn == 1)
    return or_(
        SysUser.id.in_(staff_sub),
        SysUser.id.in_(student_sub),
        SysUser.id == scope.user_id,
    )


def _user_conditions(scope: ScopeContext, **filters: Any) -> list[Any]:
    conditions: list[Any] = []
    scope_condition = _scope_filter(scope)
    if scope_condition is not None:
        conditions.append(scope_condition)
    keyword = filters.get("keyword")
    if keyword:
        like = f"%{keyword.strip()}%"
        conditions.append(
            or_(
                SysUser.nickname.like(like),
                SysUser.real_name.like(like),
                SysUser.mobile.like(like),
                SysUser.email.like(like),
            )
        )
    enabled = filters.get("enabled")
    if enabled is not None:
        conditions.append(SysUser.yn == (1 if enabled else 0))
    role_code = filters.get("role_code")
    if role_code:
        conditions.append(
            SysUser.id.in_(
                select(SysUserRole.user_id)
                .join(SysRole, SysRole.id == SysUserRole.role_id)
                .where(
                    SysRole.role_code == role_code,
                    SysUserRole.revoked_at == authz.config.REVOKED_SENTINEL,
                )
            )
        )
    institution_id = filters.get("institution_id")
    if institution_id is not None:
        conditions.append(
            SysUser.id.in_(
                select(StaffProfile.user_id).where(
                    StaffProfile.yn == 1,
                    StaffProfile.institution_id == institution_id,
                )
            )
        )
    return conditions


def _user_or_404(session: Session, scope: ScopeContext, user_id: int) -> SysUser:
    conditions = _user_conditions(scope)
    user = session.execute(
        select(SysUser).where(SysUser.id == user_id, *conditions)
    ).scalar_one_or_none()
    if user is None:
        raise not_found(ErrorCode.USER_NOT_FOUND, f"用户 {user_id} 不存在或不在可见范围内")
    return user


def _org_of(
    session: Session,
    user_ids: list[int],
    prefer_institution_id: int | None = None,
) -> dict[int, dict[str, Any]]:
    """批量取用户的机构/校区归属，供列表与详情的展示字段使用。

    只查 `staff_profile`：学员档案没有 `institution_id` 列（见 `_scope_filter` 的说明），
    学员因此返回空 dict，前端显示「—」而不是编造一个机构。批量查询而非逐用户查，避免 N+1。

    **多机构任职者（如 70002 在两家机构都有档案）必须按当前机构上下文取值**：一个人会有
    两行档案，若直接按字典覆盖就会随机取到最后一行，页面上的机构名会随 SQL 返回顺序变化。
    这里优先取 `prefer_institution_id` 命中的那行，否则取机构号最小的一行，保证确定性。
    """
    if not user_ids:
        return {}
    rows = session.execute(
        select(
            StaffProfile.user_id,
            StaffProfile.institution_id,
            OrgInstitution.institution_name,
            StaffProfile.campus_id,
            OrgCampus.campus_name,
        )
        .outerjoin(OrgInstitution, OrgInstitution.id == StaffProfile.institution_id)
        .outerjoin(OrgCampus, OrgCampus.id == StaffProfile.campus_id)
        .where(StaffProfile.user_id.in_(user_ids), StaffProfile.yn == 1)
    ).all()
    picked: dict[int, dict[str, Any]] = {}
    ranks: dict[int, tuple[int, int]] = {}
    for row in rows:
        user_id = int(row[0])
        institution_id = row[1]
        # 排序键：命中当前上下文者优先（0），其余按机构号升序。
        rank = (0 if institution_id == prefer_institution_id else 1, institution_id or 0)
        if user_id in ranks and ranks[user_id] <= rank:
            continue
        ranks[user_id] = rank
        picked[user_id] = {
            "institutionId": institution_id,
            "institutionName": row[2],
            "campusId": row[3],
            "campusName": row[4],
        }
    return picked


def _display_names(
    session: Session, rows: Sequence[Any]
) -> tuple[dict[int, str], dict[int, str], dict[int, str]]:
    """批量取授予涉及的三类名称：授予人昵称、机构名、校区名。

    逐条查会变成 3N 次查询；这里固定三次，且只查这一页真正用到的 id。
    """
    granted_by = {int(row.granted_by) for row, _ in rows if row.granted_by is not None}
    institution_ids = {
        int(row.scope_id) for row, _ in rows if row.scope_type == "institution" and row.scope_id
    }
    campus_ids = {
        int(row.scope_id) for row, _ in rows if row.scope_type == "campus" and row.scope_id
    }

    people: dict[int, str] = {}
    if granted_by:
        people = {
            int(row[0]): str(row[1])
            for row in session.execute(
                select(SysUser.id, SysUser.nickname).where(SysUser.id.in_(granted_by))
            ).all()
        }
    institutions: dict[int, str] = {}
    if institution_ids:
        institutions = {
            int(row[0]): str(row[1])
            for row in session.execute(
                select(OrgInstitution.id, OrgInstitution.institution_name).where(
                    OrgInstitution.id.in_(institution_ids)
                )
            ).all()
        }
    campuses: dict[int, str] = {}
    if campus_ids:
        campuses = {
            int(row[0]): str(row[1])
            for row in session.execute(
                select(OrgCampus.id, OrgCampus.campus_name).where(
                    OrgCampus.id.in_(campus_ids)
                )
            ).all()
        }
    return people, institutions, campuses


def _grants_of(session: Session, user_id: int, *, include_revoked: bool) -> list[dict[str, Any]]:
    stmt = (
        select(SysUserRole, SysRole.role_code)
        .join(SysRole, SysRole.id == SysUserRole.role_id)
        .where(SysUserRole.user_id == user_id)
        .order_by(SysUserRole.id)
    )
    if not include_revoked:
        stmt = stmt.where(SysUserRole.revoked_at == config.REVOKED_SENTINEL)
    rows = session.execute(stmt).all()
    people, institutions, campuses = _display_names(session, rows)

    def scope_name(scope_type: str, scope_id: int) -> str | None:
        if scope_type == "institution":
            return institutions.get(scope_id)
        if scope_type == "campus":
            return campuses.get(scope_id)
        return None

    return [
        serializers.user_grant(
            grant_row,
            str(role_code),
            people.get(int(grant_row.granted_by)) if grant_row.granted_by else None,
            scope_name(str(grant_row.scope_type), int(grant_row.scope_id)),
        )
        for grant_row, role_code in rows
    ]


def _role_by_code(session: Session, role_code: str) -> SysRole:
    role = session.execute(
        select(SysRole).where(SysRole.role_code == role_code)
    ).scalar_one_or_none()
    if role is None:
        raise not_found(ErrorCode.ROLE_NOT_FOUND, f"角色 {role_code} 不存在")
    if not role.yn:
        raise conflict(ErrorCode.ROLE_IN_USE, f"角色 {role_code} 已停用，不能授予")
    return role


@router.post("/users", summary="创建用户（默认仅授予 student）")
def create_user(
    payload: UserCreateIn,
    auth: AuthContext = Depends(get_auth),
    session: Session = Depends(get_session),
    scope: ScopeContext = Depends(get_scope_context),
) -> dict[str, object]:
    if payload.mobile:
        exists = session.execute(
            select(SysUser.id).where(SysUser.mobile == payload.mobile)
        ).first()
        if exists is not None:
            raise conflict(ErrorCode.USER_CONTACT_EXISTS, "手机号已被占用")
    if payload.email:
        exists = session.execute(
            select(SysUser.id).where(SysUser.email == payload.email)
        ).first()
        if exists is not None:
            raise conflict(ErrorCode.USER_CONTACT_EXISTS, "邮箱已被占用")
    if not payload.mobile and not payload.email:
        raise bad_request(ErrorCode.USER_CONTACT_REQUIRED, "手机号与邮箱至少提供一项")

    _assert_target_org_in_scope(session, scope, payload.institution_id, payload.campus_id)

    now = now_str()
    user = SysUser(
        nickname=payload.nickname,
        real_name=payload.real_name,
        mobile=payload.mobile,
        email=payload.email,
        gender=payload.gender,
        yn=1,
        created_at=now,
        updated_at=now,
    )
    session.add(user)
    session.flush()

    student_role = _role_by_code(session, DEFAULT_STUDENT_ROLE)
    grant = SysUserRole(
        user_id=user.id,
        role_id=student_role.id,
        scope_type="self",
        scope_id=config.NO_SCOPE_ID,
        granted_by=auth.user_id,
        granted_at=now,
        revoked_at=authz.config.REVOKED_SENTINEL,
        revoke_reason=None,
        created_at=now,
        updated_at=now,
    )
    session.add(grant)
    session.flush()
    session.commit()

    authz.invalidate_all()
    audit.record_grant_change(
        operator_id=auth.user_id,
        target_user_id=user.id,
        role_code=student_role.role_code,
        before=None,
        after={"grantId": grant.id, "scopeType": "self", "scopeId": 0},
        action="create_user",
        path_template="/api/v1/users",
        institution_id=auth.institution_id,
    )
    return ok(
        {
            "userId": user.id,
            "nickname": user.nickname,
            "roles": [
                {
                    "roleCode": student_role.role_code,
                    "scopeType": "self",
                    "scopeId": 0,
                }
            ],
        }
    )


def _assert_target_org_in_scope(
    session: Session,
    scope: ScopeContext,
    institution_id: int | None,
    campus_id: int | None,
) -> None:
    """请求携带的目标组织必须在调用者范围内，否则 404（PRD 6.3 #6 注）。"""
    if institution_id is None and campus_id is None:
        return
    if institution_id is not None and session.get(OrgInstitution, institution_id) is None:
        raise not_found(ErrorCode.NOT_FOUND, f"机构 {institution_id} 不存在")
    if campus_id is not None:
        campus = session.get(OrgCampus, campus_id)
        if campus is None:
            raise not_found(ErrorCode.NOT_FOUND, f"校区 {campus_id} 不存在")
    if scope.tier is ScopeTier.ALL:
        return
    if institution_id is not None and institution_id not in scope.institution_ids:
        raise not_found(ErrorCode.NOT_FOUND, f"机构 {institution_id} 不在可管理范围内")
    if campus_id is not None and campus_id not in scope.campus_ids:
        campus = session.get(OrgCampus, campus_id)
        if campus is None or campus.institution_id not in scope.institution_ids:
            raise not_found(ErrorCode.NOT_FOUND, f"校区 {campus_id} 不在可管理范围内")


@router.get("/users", summary="用户列表（结果与总数同受数据范围约束）")
def list_users(
    page_ctx: PageParams = Depends(page_params),
    keyword: str | None = Query(default=None),
    role_code: str | None = Query(default=None, alias="roleCode"),
    enabled: bool | None = Query(default=None),
    institution_id: int | None = Query(default=None, alias="institutionId"),
    auth: AuthContext = Depends(get_auth),
    session: Session = Depends(get_session),
    scope: ScopeContext = Depends(get_scope_context),
) -> dict[str, object]:
    conditions = _user_conditions(
        scope,
        keyword=keyword,
        role_code=role_code,
        enabled=enabled,
        institution_id=institution_id,
    )
    total = int(
        session.execute(select(func.count()).select_from(SysUser).where(*conditions)).scalar()
        or 0
    )
    users = list(
        session.execute(
            select(SysUser)
            .where(*conditions)
            .order_by(SysUser.id.desc())
            .offset(page_ctx.offset)
            .limit(page_ctx.limit)
        ).scalars()
    )
    roles_by_user: dict[int, list[dict[str, Any]]] = {user.id: [] for user in users}
    if roles_by_user:
        rows = session.execute(
            select(SysUserRole.user_id, SysUserRole, SysRole.role_code)
            .join(SysRole, SysRole.id == SysUserRole.role_id)
            .where(
                SysUserRole.user_id.in_(list(roles_by_user)),
                SysUserRole.revoked_at == authz.config.REVOKED_SENTINEL,
            )
        ).all()
        # 列表里的授予与详情同构：节点名、授予人都解析出来。
        # 一次性把整页的授予行交给 _display_names，多花 3 次查询而不是 3N 次。
        people, institutions, campuses = _display_names(
            session, [(grant_row, role_code) for _, grant_row, role_code in rows]
        )
        for row_user_id, grant_row, row_role_code in rows:
            if grant_row.scope_type == "institution":
                node_name = institutions.get(int(grant_row.scope_id))
            elif grant_row.scope_type == "campus":
                node_name = campuses.get(int(grant_row.scope_id))
            else:
                node_name = None
            roles_by_user[int(row_user_id)].append(
                serializers.user_grant(
                    grant_row,
                    str(row_role_code),
                    people.get(int(grant_row.granted_by)) if grant_row.granted_by else None,
                    node_name,
                )
            )
    org = _org_of(session, list(roles_by_user), auth.institution_id)
    items = [
        serializers.user_row(user, roles_by_user[user.id], org.get(user.id))
        for user in users
    ]
    return ok(page(items, page_ctx.page_no, page_ctx.page_size, total))


@router.get("/users/{user_id}", summary="用户详情（含角色授予，含已撤销）")
def get_user(
    user_id: int,
    auth: AuthContext = Depends(get_auth),
    session: Session = Depends(get_session),
    scope: ScopeContext = Depends(get_scope_context),
) -> dict[str, object]:
    user = _user_or_404(session, scope, user_id)
    org = _org_of(session, [user_id], auth.institution_id)
    return ok(
        serializers.user_row(
            user,
            _grants_of(session, user_id, include_revoked=True),
            org.get(user_id),
        )
    )


@router.patch("/users/{user_id}/status", summary="启用 / 停用用户")
def update_user_status(
    user_id: int,
    payload: UserStatusIn,
    auth: AuthContext = Depends(get_auth),
    session: Session = Depends(get_session),
    scope: ScopeContext = Depends(get_scope_context),
) -> dict[str, object]:
    user = _user_or_404(session, scope, user_id)
    if not payload.enabled:
        if user_id == auth.user_id:
            raise bad_request(ErrorCode.BAD_REQUEST, "不能停用自己的账号")
        if _holds_platform_admin(session, user_id) and rules.active_admin_user_count(session) <= 1:
            raise conflict(ErrorCode.LAST_ADMIN_PROTECTED, "不能停用最后一个平台超管")
    user.yn = 1 if payload.enabled else 0
    user.updated_at = now_str()
    session.flush()
    session.commit()

    authz.invalidate_all()
    audit.record_grant_change(
        operator_id=auth.user_id,
        target_user_id=user_id,
        role_code=None,
        before={"enabled": not payload.enabled},
        after={"enabled": payload.enabled, "reason": payload.reason},
        action="update_user_status",
        path_template="/api/v1/users/{user_id}/status",
        institution_id=auth.institution_id,
    )
    return ok({"userId": user.id, "enabled": bool(user.yn)})


def _holds_platform_admin(session: Session, user_id: int) -> bool:
    stmt = (
        select(SysUserRole.id)
        .join(SysRole, SysRole.id == SysUserRole.role_id)
        .where(
            SysUserRole.user_id == user_id,
            SysUserRole.revoked_at == authz.config.REVOKED_SENTINEL,
            SysRole.role_code == rules.PLATFORM_ADMIN_ROLE_CODE,
        )
        .limit(1)
    )
    return session.execute(stmt).first() is not None


@router.get("/users/{user_id}/roles", summary="查看用户角色（有效与历史）")
def list_user_roles(
    user_id: int,
    _: AuthContext = Depends(get_auth),
    session: Session = Depends(get_session),
    scope: ScopeContext = Depends(get_scope_context),
) -> dict[str, object]:
    user = _user_or_404(session, scope, user_id)
    grants = _grants_of(session, user_id, include_revoked=True)
    active = [item for item in grants if item["revokedAt"] is None]
    revoked = [item for item in grants if item["revokedAt"] is not None]
    return ok({"userId": user.id, "active": active, "revoked": revoked})


@router.post("/users/{user_id}/roles", summary="授予角色")
def grant_role(
    user_id: int,
    payload: GrantCreateIn,
    auth: AuthContext = Depends(get_auth),
    session: Session = Depends(get_session),
    scope: ScopeContext = Depends(get_scope_context),
) -> dict[str, object]:
    _user_or_404(session, scope, user_id)
    role = _role_by_code(session, payload.role_code)
    rules.assert_not_self_grant(auth.user_id, user_id, role_id=role.id)

    scope_type = payload.scope_type or role.scope_type
    scope_id = payload.scope_id if payload.scope_id is not None else 0
    rules.assert_grant_scope_manageable(session, scope, role, scope_type, scope_id)

    existing = session.execute(
        select(SysUserRole.id).where(
            SysUserRole.user_id == user_id,
            SysUserRole.role_id == role.id,
            SysUserRole.scope_id == scope_id,
            SysUserRole.revoked_at == authz.config.REVOKED_SENTINEL,
        )
    ).first()
    if existing is not None:
        raise conflict(ErrorCode.GRANT_ALREADY_EXISTS, "该用户已持有同范围的角色")

    now = now_str()
    grant = SysUserRole(
        user_id=user_id,
        role_id=role.id,
        scope_type=scope_type,
        scope_id=scope_id,
        granted_by=auth.user_id,
        granted_at=now,
        revoked_at=authz.config.REVOKED_SENTINEL,
        revoke_reason=None,
        created_at=now,
        updated_at=now,
    )
    session.add(grant)
    session.flush()
    session.commit()

    authz.invalidate_all()
    audit.record_grant_change(
        operator_id=auth.user_id,
        target_user_id=user_id,
        role_code=role.role_code,
        before=None,
        after={"grantId": grant.id, "scopeType": scope_type, "scopeId": scope_id},
        action="grant_role",
        path_template="/api/v1/users/{user_id}/roles",
        institution_id=auth.institution_id,
    )
    # 返回完整授予行，与列表/详情里的授予同构：前端不必为「刚建的那条」写特例，
    # 也不会因为缺少 revokedAt 而把新授予误判成已撤销。
    created = next(
        item
        for item in _grants_of(session, user_id, include_revoked=True)
        if item["grantId"] == grant.id
    )
    return ok(created)


@router.delete("/users/{user_id}/roles/{grant_id}", summary="撤销角色")
def revoke_role(
    user_id: int,
    grant_id: int,
    auth: AuthContext = Depends(get_auth),
    session: Session = Depends(get_session),
    scope: ScopeContext = Depends(get_scope_context),
) -> dict[str, object]:
    _user_or_404(session, scope, user_id)
    rules.assert_not_self_grant(auth.user_id, user_id)

    grant = session.execute(
        select(SysUserRole).where(
            SysUserRole.id == grant_id,
            SysUserRole.user_id == user_id,
            SysUserRole.revoked_at == authz.config.REVOKED_SENTINEL,
        )
    ).scalar_one_or_none()
    if grant is None:
        raise not_found(ErrorCode.GRANT_NOT_FOUND, f"授予 {grant_id} 不存在或已撤销")

    role_code = session.execute(
        select(SysRole.role_code).where(SysRole.id == grant.role_id)
    ).scalar_one_or_none()

    # 计数与撤销必须在同一把锁内完成，否则两个并发撤销都能读到「还有 2 个」（TOCTOU）。
    with rules.admin_guard_lock:
        rules.assert_last_admin_protected(session, type("GrantView", (), {"role_code": role_code})())
        now = now_str()
        grant.revoked_at = now
        grant.revoke_reason = "revoked by admin"
        grant.updated_at = now
        session.flush()
        session.commit()

    authz.invalidate_all()
    audit.record_grant_change(
        operator_id=auth.user_id,
        target_user_id=user_id,
        role_code=str(role_code) if role_code else None,
        before={"grantId": grant_id, "active": True},
        after={"grantId": grant_id, "revokedAt": grant.revoked_at},
        action="revoke_role",
        path_template="/api/v1/users/{user_id}/roles/{grant_id}",
        institution_id=auth.institution_id,
    )
    return ok({"grantId": grant.id, "revokedAt": grant.revoked_at})

