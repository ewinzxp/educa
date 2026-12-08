"""结构化日志与请求 ID（NFR-11）。

一次请求一行 `key=value` 日志，字段固定为：
`request_id` `method` `path` `status` `duration_ms` `user_id`。

请求 ID 通过 `contextvars` 传递，而不是逐层透传参数——审计（`rbac/audit.py`）、
访问日志、异常日志三处都要用同一个值。`contextvars` 在 FastAPI 的线程池里会随
任务拷贝，同步端点同样有效。

脱敏要求（工程护栏-plan Task 2）：日志里不出现数据库连接参数、完整 SQL 与请求体原文。
本模块只输出白名单字段，天然满足；调用方不得把 SQL 文本塞进 `extra`。
"""

from __future__ import annotations

import logging
import sys
from contextvars import ContextVar

REQUEST_ID_HEADER = "X-Request-Id"

_request_id_var: ContextVar[str | None] = ContextVar("edu_request_id", default=None)
_user_id_var: ContextVar[int | None] = ContextVar("edu_user_id", default=None)

LOGGER_NAME = "edu.access"
_configured = False


def setup_logging(level: str = "INFO") -> None:
    """幂等配置：重复调用不会叠加 handler。"""
    global _configured
    if _configured:
        return
    root = logging.getLogger()
    root.setLevel(level)
    handler = logging.StreamHandler(stream=sys.stdout)
    handler.setFormatter(logging.Formatter("%(message)s"))
    root.addHandler(handler)
    _configured = True


def set_request_id(value: str) -> None:
    _request_id_var.set(value)


def current_request_id() -> str | None:
    return _request_id_var.get()


def set_current_user_id(user_id: int | None) -> None:
    _user_id_var.set(user_id)


def current_user_id() -> int | None:
    return _user_id_var.get()


def access_logger() -> logging.Logger:
    return logging.getLogger(LOGGER_NAME)


def log_access(
    *,
    method: str,
    path: str,
    status: int,
    duration_ms: float,
    user_id: int | None = None,
) -> None:
    parts = [
        "event=access",
        f"request_id={current_request_id() or '-'}",
        f"method={method}",
        f"path={path}",
        f"status={status}",
        f"duration_ms={round(duration_ms, 2)}",
        f"user_id={user_id if user_id is not None else '-'}",
    ]
    access_logger().info(" ".join(parts))
