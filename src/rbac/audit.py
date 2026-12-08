"""鉴权审计（鉴权执行引擎-plan Task 6、FR-IAM-25/26）。

三条硬要求：
1. **独立短事务**：不复用业务连接。业务事务可能因异常回滚，审计不能跟着消失。
2. **写失败不向上抛**：审计不是业务前置条件；表不存在、字段超长、连接失败一律降级为
   一条标准错误日志，保证「本该 403 的请求不会变成 500」。
3. **`detail` 截断到 512 字符**：列宽就是 512，超长会被 MySQL 拒（SQLite 不会，
   于是本地永远发现不了这个问题，直到上线）。
"""

from __future__ import annotations

import json
import logging
from typing import Any

from core.log import current_request_id
from core.timeutil import now_str
from db.models import SysAuthAuditLog
from db.session import session_scope

DETAIL_MAX_LENGTH = 512
PATH_MAX_LENGTH = 255
PERMISSION_MAX_LENGTH = 128

_logger = logging.getLogger("edu.audit")


class DenyType:
    NO_ROLE = "no_role"
    MISSING_PERMISSION = "missing_permission"
    SCOPE_DENIED = "scope_denied"
    INVALID_CONTEXT = "invalid_context"


def _truncate(value: str | None, limit: int) -> str | None:
    if value is None:
        return None
    return value if len(value) <= limit else value[: limit - 3] + "..."


def _write_log(**fields: Any) -> None:
    # 审计是旁路：写失败绝不能冒泡，否则「拒绝了请求」会变成「请求 500」，
    # 反而改变对外语义。表缺失、连接失败、字段超长、磁盘满一律吞掉，
    # 只把异常类名记进日志，便于排查为什么缺记录。
    try:
        with session_scope() as session:
            session.add(SysAuthAuditLog(created_at=now_str(), **fields))
    except Exception as exc:  # noqa: BLE001
        _logger.error(
            "event=audit_failed request_id=%s reason=%s",
            current_request_id() or "-",
            exc.__class__.__name__,
        )


def record_denial(
    *,
    user_id: int | None,
    institution_id: int | None,
    method: str,
    path_template: str,
    required_permission: str | None,
    deny_type: str,
    detail: str | None = None,
    request_id: str | None = None,
    client_ip: str | None = None,
) -> None:
    """记录一次拒绝。`required_permission` 存**权限码**（不是编号），与建表注释一致。"""
    _write_log(
        user_id=user_id,
        institution_id=institution_id,
        request_id=_truncate(request_id or current_request_id(), 64),
        http_method=method.upper()[:16],
        path_template=_truncate(path_template, PATH_MAX_LENGTH) or "-",
        required_permission=_truncate(required_permission, PERMISSION_MAX_LENGTH),
        result="deny",
        deny_type=deny_type,
        detail=_truncate(detail, DETAIL_MAX_LENGTH),
        client_ip=_truncate(client_ip, 64),
    )


def record_grant_change(
    *,
    operator_id: int,
    target_user_id: int | None,
    role_code: str | None,
    before: Any,
    after: Any,
    action: str,
    path_template: str = "/api/v1/users/{user_id}/roles",
    institution_id: int | None = None,
) -> None:
    """授权变更留痕，`result = allow`、`deny_type = NULL`（FR-IAM-26）。

    差异写在 `detail` 里：`{"action": ..., "before": ..., "after": ...}`。
    用 JSON 而不是自然语言，便于审计端点按动作检索。
    """
    payload = {
        "action": action,
        "targetUserId": target_user_id,
        "roleCode": role_code,
        "before": before,
        "after": after,
    }
    _write_log(
        user_id=operator_id,
        institution_id=institution_id,
        request_id=_truncate(current_request_id(), 64),
        http_method="ADMIN",
        path_template=path_template,
        required_permission=None,
        result="allow",
        deny_type=None,
        detail=_truncate(json.dumps(payload, ensure_ascii=False, default=str), DETAIL_MAX_LENGTH),
        client_ip=None,
    )


def record_scope_downgrade(
    *,
    user_id: int,
    resource: str,
    resource_id: int,
    institution_id: int | None,
) -> None:
    """线上班次无校区时的降级留痕（数据权限-plan Task 7）。"""
    _write_log(
        user_id=user_id,
        institution_id=institution_id,
        request_id=_truncate(current_request_id(), 64),
        http_method="SCOPE",
        path_template=f"/scope/{resource}/{{id}}",
        required_permission=None,
        result="allow",
        deny_type=DenyType.SCOPE_DENIED,
        detail=_truncate(
            json.dumps(
                {
                    "resource": resource,
                    "resourceId": resource_id,
                    "degradeReason": "cohort_campus_null",
                },
                ensure_ascii=False,
            ),
            DETAIL_MAX_LENGTH,
        ),
        client_ip=None,
    )


def attach_request_id(request: Any) -> str:
    """确保 `request.state.request_id` 存在（中间件已注入，这里是兜底）。"""
    request_id = getattr(request.state, "request_id", None) or current_request_id() or "-"
    request.state.request_id = request_id
    return request_id
