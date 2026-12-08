"""FastAPI 应用装配。

与旧实现 `app/main.py` 的差异只有一处是有意的：守卫通过 `dependencies=[...]` 全局挂载，
业务路由文件不出现任何授权代码（鉴权执行引擎-plan D1）。

启动顺序：配置日志 → 注册中间件 → 启动自检（失败即拒绝启动）→ 对外提供路由。
"""

from __future__ import annotations

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError

import config
from core.error_codes import ErrorCode
from core.errors import AppError
from core.log import setup_logging
from core.middleware import RequestContextMiddleware
from core.response import fail
from rbac.api import ROUTERS
from rbac.checks import run_startup_checks
from rbac.guard import authorize_request

OPENAPI_TAGS = [
    {"name": "auth", "description": "1. 当前用户的权限点与数据范围"},
    {"name": "admin", "description": "2. RBAC 管理：角色、账号、授权、权限目录、鉴权审计"},
]

_logger = logging.getLogger("edu.app")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    setup_logging()
    if not config.skip_startup_checks():
        run_startup_checks(app)
        _logger.info("event=startup_checks status=ok")
    yield


app = FastAPI(
    title="Edu Data API (V3)",
    version="0.1.0",
    openapi_tags=OPENAPI_TAGS,
    # 全局守卫：在构造时登记，此后 `add_api_route` 会把它复制进每条路由的依赖链。
    dependencies=[Depends(authorize_request)],
    lifespan=lifespan,
)

# 中间件先加（后加先执行）：请求 ID 必须比守卫先就位，否则拒绝审计拿不到 request_id。
app.add_middleware(RequestContextMiddleware)

for router in ROUTERS:
    app.include_router(router)


@app.exception_handler(AppError)
async def handle_app_error(_: Request, exc: AppError) -> JSONResponse:
    return JSONResponse(status_code=exc.status_code, content=fail(exc.code, exc.message))


@app.exception_handler(RequestValidationError)
async def handle_validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
    return JSONResponse(status_code=422, content=fail(ErrorCode.VALIDATION_ERROR, str(exc)))


@app.exception_handler(ValueError)
async def handle_value_error(_: Request, exc: ValueError) -> JSONResponse:
    return JSONResponse(status_code=400, content=fail(ErrorCode.BAD_REQUEST, str(exc)))


@app.exception_handler(SQLAlchemyError)
async def handle_db_error(_: Request, exc: SQLAlchemyError) -> JSONResponse:
    # 不把 SQL 文本回给调用方：它常含手机号等查询条件（工程护栏-plan 的脱敏要求）。
    _logger.error("event=db_error type=%s", exc.__class__.__name__)
    return JSONResponse(
        status_code=500,
        content=fail(ErrorCode.INTERNAL_ERROR, "数据库访问失败，请联系管理员"),
    )


@app.get("/health", summary="健康检查", tags=["auth"])
def health() -> dict[str, object]:
    return {"code": 0, "message": "ok", "data": {"status": "ok"}}


if __name__ == "__main__":
    import uvicorn

    # 直接传 app 对象，不用 "main:app" 字符串：字符串形式要求模块可被再次导入，
    # 而本文件以脚本方式运行时（python src/main.py）`main` 并不在 sys.path 上。
    uvicorn.run(app, host="0.0.0.0", port=config.app_port(), reload=False)
