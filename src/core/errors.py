"""应用异常与构造器。

与旧实现 `app/errors.py` 保持同名语义（`AppError(status_code, code, message)`），
这样异常处理器只需要注册一次，行为与既有 52 个端点一致。
"""

from __future__ import annotations

from .error_codes import ErrorCode


class AppError(Exception):
    """业务异常：携带 HTTP 状态码与字符串错误码。"""

    def __init__(self, status_code: int, code: ErrorCode | str, message: str) -> None:
        self.status_code = status_code
        self.code = str(code)
        self.message = message
        super().__init__(message)


def bad_request(code: ErrorCode | str, message: str) -> AppError:
    return AppError(400, code, message)


def unauthorized(code: ErrorCode | str, message: str) -> AppError:
    return AppError(401, code, message)


def forbidden(code: ErrorCode | str, message: str) -> AppError:
    return AppError(403, code, message)


def not_found(code: ErrorCode | str, message: str) -> AppError:
    return AppError(404, code, message)


def conflict(code: ErrorCode | str, message: str) -> AppError:
    return AppError(409, code, message)


def internal_error(code: ErrorCode | str, message: str) -> AppError:
    return AppError(500, code, message)
