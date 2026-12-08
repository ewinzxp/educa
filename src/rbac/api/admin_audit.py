"""鉴权审计查询端点（管理接口-plan Task 5；PRD 6.3 #15）。

审计表无 `yn`（只追加），因此查询不带软删条件。`from`/`to` 是 Python 关键字，
入参用 `from_`，对外仍是 `?from=`；`to` 为**闭区间**。
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from core.error_codes import ErrorCode
from core.errors import bad_request
from core.pagination import PageParams, page_params
from core.response import ok, page
from core.timeutil import parse_datetime
from db.models import SysAuthAuditLog, SysUser
from db.session import get_session

from .. import serializers
from ..authz import AuthContext
from ..deps import get_auth

router = APIRouter(prefix="/api/v1", tags=["admin"])

RESULT_VALUES = {"allow", "deny"}


@router.get("/auth-audit-logs", summary="鉴权审计查询")
def list_audit_logs(
    page_ctx: PageParams = Depends(page_params),
    user_id: int | None = Query(default=None, alias="userId"),
    result: str | None = Query(default=None, description="allow / deny"),
    from_: str | None = Query(default=None, alias="from", description="YYYY-MM-DD HH:mm:ss"),
    to: str | None = Query(default=None, description="闭区间上界"),
    _: AuthContext = Depends(get_auth),
    session: Session = Depends(get_session),
) -> dict[str, object]:
    conditions = []
    if user_id is not None:
        conditions.append(SysAuthAuditLog.user_id == user_id)
    if result:
        if result not in RESULT_VALUES:
            raise bad_request(ErrorCode.BAD_REQUEST, "result 只能为 allow 或 deny")
        conditions.append(SysAuthAuditLog.result == result)
    if from_:
        try:
            parse_datetime(from_, "from")
        except ValueError as exc:
            raise bad_request(ErrorCode.BAD_REQUEST, str(exc)) from exc
        conditions.append(SysAuthAuditLog.created_at >= from_)
    if to:
        try:
            parse_datetime(to, "to")
        except ValueError as exc:
            raise bad_request(ErrorCode.BAD_REQUEST, str(exc)) from exc
        conditions.append(SysAuthAuditLog.created_at <= to)

    total = int(
        session.execute(
            select(func.count()).select_from(SysAuthAuditLog).where(*conditions)
        ).scalar()
        or 0
    )
    rows = list(
        session.execute(
            select(SysAuthAuditLog)
            .where(*conditions)
            .order_by(SysAuthAuditLog.created_at.desc(), SysAuthAuditLog.id.desc())
            .offset(page_ctx.offset)
            .limit(page_ctx.limit)
        ).scalars()
    )
    user_ids = sorted({int(row.user_id) for row in rows if row.user_id is not None})
    names: dict[int, str] = {}
    if user_ids:
        names = {
            int(row[0]): str(row[1])
            for row in session.execute(
                select(SysUser.id, SysUser.nickname).where(SysUser.id.in_(user_ids))
            ).all()
        }
    return ok(
        page(
            [serializers.audit_row(row, names.get(int(row.user_id)) if row.user_id else None) for row in rows],
            page_ctx.page_no,
            page_ctx.page_size,
            total,
        )
    )
