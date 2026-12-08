"""全局鉴权守卫（鉴权执行引擎-plan Task 5）。

用 `FastAPI(dependencies=[Depends(authorize_request)])` 让守卫在每个请求上先于端点执行，
业务路由文件因此不需要任何 `Depends(require(...))`，也不写角色判断（P5、NFR-14）。

分支顺序（顺序本身是语义，不要调整）：

1. 未匹配到路由（`request.scope["route"]` 为空）或路径属于文档/健康检查 → 放行，
   交给框架返回 404/405。否则守卫会抛属性错误，把 404 变成 500。
2. 查绑定；查不到 → 500：这是**配置错误**（启动自检本应拦住），不是用户错误。
3. `anonymous`：有身份则尝试解析并写入 state（解析失败照常抛 401/404），无身份放行。
4. `signature`：放行，不读身份（回调自带签名校验）。
5. `identity`：必须有身份，但**零角色不阻断**——`/me/permissions` 要返回空数组而非 403。
6. 其余：必须有身份 → 解析上下文 → 判定权限点 → 拒绝则 403 并留痕。
"""

from __future__ import annotations

from fastapi import Request

from core.error_codes import ErrorCode
from core.errors import AppError, forbidden, internal_error
from core.log import set_current_user_id
from db.session import session_scope

from . import audit
from .authz import get_cached_context
from .binding import BindingKind, binding_for, is_exempt
from .deps import parse_institution_id, parse_user_id
from .permissions import Permission


def _deny_type_for(code: str) -> str:
    if code == ErrorCode.NO_ROLE_ASSIGNED:
        return audit.DenyType.NO_ROLE
    if code == ErrorCode.FORBIDDEN_PERMISSION:
        return audit.DenyType.MISSING_PERMISSION
    if code == ErrorCode.INVALID_INSTITUTION_CONTEXT:
        return audit.DenyType.INVALID_CONTEXT
    return audit.DenyType.INVALID_CONTEXT


def _client_ip(request: Request) -> str | None:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else None


def authorize_request(request: Request) -> None:
    route = request.scope.get("route")
    path_template = getattr(route, "path", None)
    if route is None or path_template is None or is_exempt(path_template):
        return

    binding = binding_for(request.method, path_template)
    if binding is None:
        # 配置错误：新端点没有在 binding.py 声明权限点。
        raise internal_error(
            ErrorCode.ENDPOINT_NOT_AUTHORIZED_DECLARED,
            f"端点 {request.method} {path_template} 未声明所需权限点",
        )

    if binding == BindingKind.SIGNATURE:
        return

    request_id = audit.attach_request_id(request)

    if binding == BindingKind.ANONYMOUS:
        raw_user = request.headers.get("X-User-Id")
        if raw_user is None or not raw_user.strip():
            request.state.auth = None
            return
        user_id = parse_user_id(raw_user)
        with session_scope() as session:
            context = get_cached_context(session, user_id, None, require_role=False)
        request.state.auth = context
        request.state.user_id = user_id
        set_current_user_id(user_id)
        return

    user_id = parse_user_id(request.headers.get("X-User-Id"))
    institution_id = parse_institution_id(request.headers.get("X-Institution-Id"))
    request.state.user_id = user_id
    set_current_user_id(user_id)

    with session_scope() as session:
        if binding == BindingKind.IDENTITY:
            try:
                context = get_cached_context(
                    session, user_id, institution_id, require_role=False
                )
            except AppError as exc:
                audit.record_denial(
                    user_id=user_id,
                    institution_id=institution_id,
                    method=request.method,
                    path_template=path_template,
                    required_permission=None,
                    deny_type=_deny_type_for(exc.code),
                    detail=exc.message,
                    request_id=request_id,
                    client_ip=_client_ip(request),
                )
                raise
            request.state.auth = context
            return

        assert isinstance(binding, Permission)
        try:
            context = get_cached_context(session, user_id, institution_id)
        except AppError as exc:
            audit.record_denial(
                user_id=user_id,
                institution_id=institution_id,
                method=request.method,
                path_template=path_template,
                required_permission=binding.value,
                deny_type=_deny_type_for(exc.code),
                detail=exc.message,
                request_id=request_id,
                client_ip=_client_ip(request),
            )
            raise

        if binding not in context.permissions:
            audit.record_denial(
                user_id=user_id,
                institution_id=institution_id,
                method=request.method,
                path_template=path_template,
                required_permission=binding.value,
                deny_type=audit.DenyType.MISSING_PERMISSION,
                detail=f"roles={','.join(context.role_codes) or '-'}",
                request_id=request_id,
                client_ip=_client_ip(request),
            )
            raise forbidden(
                ErrorCode.FORBIDDEN_PERMISSION,
                f"缺少所需权限点 {binding.value}",
            )

    request.state.auth = context
