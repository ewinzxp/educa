"""ASGI 中间件：请求 ID 注入 + 访问日志（NFR-11）。

顺序要点：中间件在最外层，因此鉴权守卫抛出的 401/403/404 也会被记一条访问日志，
并带上同一个 `request_id`；审计表里那行的 `request_id` 与响应头一致，可双向检索。
"""

from __future__ import annotations

import time
import uuid
from collections.abc import Awaitable, Callable

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response

from .log import (
    REQUEST_ID_HEADER,
    current_user_id,
    log_access,
    set_current_user_id,
    set_request_id,
)

_SKIP_PATHS = {"/health", "/openapi.json", "/docs", "/redoc"}
_INTERNAL_PREFIXES = ("/docs", "/redoc", "/openapi")


class RequestContextMiddleware(BaseHTTPMiddleware):
    async def dispatch(
        self,
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        incoming = request.headers.get(REQUEST_ID_HEADER)
        request_id = incoming.strip() if incoming and incoming.strip() else uuid.uuid4().hex
        set_request_id(request_id)
        set_current_user_id(None)
        request.state.request_id = request_id

        started = time.perf_counter()
        try:
            response = await call_next(request)
        except Exception:
            duration_ms = (time.perf_counter() - started) * 1000
            if not request.url.path.startswith(_INTERNAL_PREFIXES):
                log_access(
                    method=request.method,
                    path=request.url.path,
                    status=500,
                    duration_ms=duration_ms,
                    user_id=current_user_id(),
                )
            raise
        duration_ms = (time.perf_counter() - started) * 1000
        response.headers[REQUEST_ID_HEADER] = request_id
        if request.url.path not in _SKIP_PATHS and not request.url.path.startswith(
            _INTERNAL_PREFIXES
        ):
            # `BaseHTTPMiddleware` 的 `call_next` 在独立 task 里执行，端点内写的
            # contextvar 不会回传到中间件；用户 ID 因此走 request.state 兜底。
            user_id = getattr(request.state, "user_id", None) or current_user_id()
            log_access(
                method=request.method,
                path=request.url.path,
                status=response.status_code,
                duration_ms=duration_ms,
                user_id=user_id,
            )
        return response
