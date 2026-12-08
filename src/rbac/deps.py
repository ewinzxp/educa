"""FastAPI 依赖：身份、机构上下文、鉴权结果与数据范围。

身份仍走 `X-User-Id` 头（与旧实现一致，PRD 6.1）；没有 token 体系，因为本项目的
「登录」不在本期范围（PRD 10.3 已登记）。守卫解析出的 `AuthContext` 写进
`request.state.auth`，这里的依赖优先读它，避免每个端点再查一次库（D3、NFR-05）。
"""

from __future__ import annotations

from typing import Annotated

from fastapi import Depends, Header, Request
from sqlalchemy.orm import Session

from core.error_codes import ErrorCode
from core.errors import bad_request, unauthorized
from core.log import set_current_user_id
from db.session import get_session

from .authz import AuthContext, get_cached_context
from .scope import ScopeContext, resolve_scope_context

RequiredUserIdHeader = Annotated[
    str | None,
    Header(alias="X-User-Id", description="当前用户 ID；受控端点必填。"),
]
OptionalUserIdHeader = Annotated[
    str | None,
    Header(alias="X-User-Id", description="当前用户 ID；匿名端点可不传。"),
]
OptionalInstitutionHeader = Annotated[
    str | None,
    Header(
        alias="X-Institution-Id",
        description="多机构任职用户指定本次请求的机构上下文；缺失时取最窄范围。",
    ),
]


def parse_user_id(raw: str | None) -> int:
    """解析 `X-User-Id`：缺失 401、非数字 401（PRD 6.5）。"""
    if raw is None or not raw.strip():
        raise unauthorized(ErrorCode.MISSING_USER_ID, "缺少请求头 X-User-Id")
    value = raw.strip()
    if not value.isdigit():
        raise unauthorized(ErrorCode.INVALID_USER_ID, "X-User-Id 必须为合法数字")
    return int(value)


def parse_institution_id(raw: str | None) -> int | None:
    """解析 `X-Institution-Id`：缺失返回 `None`，非数字 400。

    错误码 `INVALID_INSTITUTION_CONTEXT` 是 PRD 附录 E 缺失、由计划书新增的
    （模块总览第五节第 2 项）。
    """
    if raw is None or not raw.strip():
        return None
    value = raw.strip()
    if not value.isdigit():
        raise bad_request(
            ErrorCode.INVALID_INSTITUTION_CONTEXT, "X-Institution-Id 必须为合法数字"
        )
    return int(value)


def current_auth(request: Request) -> AuthContext | None:
    return getattr(request.state, "auth", None)


def get_current_user_id(
    request: Request,
    x_user_id: RequiredUserIdHeader = None,
    session: Session = Depends(get_session),
) -> int:
    auth = current_auth(request)
    if auth is not None:
        set_current_user_id(auth.user_id)
        request.state.user_id = auth.user_id
        return auth.user_id
    user_id = parse_user_id(x_user_id)
    # 匿名端点带身份时，守卫可能没有解析过；这里补一次存在性校验（不存在 → 404）。
    get_cached_context(session, user_id, None, require_role=False)
    set_current_user_id(user_id)
    request.state.user_id = user_id
    return user_id


def get_optional_current_user_id(
    request: Request,
    x_user_id: OptionalUserIdHeader = None,
    session: Session = Depends(get_session),
) -> int | None:
    auth = current_auth(request)
    if auth is not None:
        return auth.user_id
    if x_user_id is None or not x_user_id.strip():
        return None
    return get_current_user_id(request, x_user_id, session)


def get_institution_id(x_institution_id: OptionalInstitutionHeader = None) -> int | None:
    return parse_institution_id(x_institution_id)


def get_auth(request: Request) -> AuthContext:
    """受控端点取鉴权结果；守卫保证它存在。"""
    auth = current_auth(request)
    if auth is None:  # 只在绑定表配置错误时发生
        raise unauthorized(ErrorCode.MISSING_USER_ID, "缺少鉴权上下文")
    return auth


def get_scope_context(
    request: Request,
    session: Session = Depends(get_session),
) -> ScopeContext:
    """数据范围上下文；复用守卫已解析的机构上下文，不再读一次头。"""
    auth = current_auth(request)
    if auth is None:
        raise unauthorized(ErrorCode.MISSING_USER_ID, "缺少鉴权上下文")
    return resolve_scope_context(session, auth.user_id, auth.institution_id)
