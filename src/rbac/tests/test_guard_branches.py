"""守卫分支的单元测试（不经 HTTP）。

为什么单独一层：`authorize_request` 有六个分支，其中 `signature` 与 `anonymous`
在当前 15 条绑定里**没有任何端点引用**，走 HTTP 永远覆盖不到。而这些分支一旦写错，
后果是「匿名端点的身份被判成空」或「回调被要求登录」——上线才炸。
所以这里直接构造 `Request` 调用守卫，配合临时改绑定表来触发每个分支。

HTTP 层的整体行为另有 `test_authz_guard.py` 覆盖，两层不重复。
"""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any

import pytest
from sqlalchemy import select
from starlette.requests import Request

from core.errors import AppError
from db.models import SysAuthAuditLog
from rbac import audit
from rbac import binding as binding_module
from rbac.binding import BindingKind
from rbac.guard import _client_ip, _deny_type_for, authorize_request
from rbac.permissions import Permission
from rbac.tests.helpers import ADMIN_USER_ID, SERVICE_USER_ID, STUDENT_USER_ID


def _request(
    *,
    method: str = "GET",
    path_template: str = "/api/v1/roles",
    headers: dict[str, str] | None = None,
    route: Any = None,
    client: tuple[str, int] | None = ("127.0.0.1", 40000),
) -> Request:
    raw_headers = [(k.lower().encode(), v.encode()) for k, v in (headers or {}).items()]
    scope: dict[str, Any] = {
        "type": "http",
        "method": method,
        "path": path_template,
        "headers": raw_headers,
        "app": None,
    }
    if route is not ...:
        scope["route"] = SimpleNamespace(path=path_template) if route is None else route
    if client is not None:
        scope["client"] = client
    return Request(scope)


# --------------------------------------------------------------------------- #
# 分支 1：路由未匹配 / 豁免路径
# --------------------------------------------------------------------------- #


def test_missing_route_is_passed_through() -> None:
    """没有 route 直接放行，交给框架回 404；守卫不能自己抛错把 404 变成 500。"""
    authorize_request(_request(route=...))


@pytest.mark.parametrize("path", ["/health", "/docs", "/redoc", "/openapi.json", "/docs/oauth2-redirect"])
def test_exempt_paths_are_passed_through(path: str) -> None:
    authorize_request(_request(path_template=path))


# --------------------------------------------------------------------------- #
# 分支 2：绑定缺失 = 配置错误
# --------------------------------------------------------------------------- #


def test_unbound_route_raises_config_error() -> None:
    request = _request(path_template="/api/v1/nope")
    with pytest.raises(AppError) as excinfo:
        authorize_request(request)
    assert excinfo.value.status_code == 500
    assert excinfo.value.code == "ENDPOINT_NOT_AUTHORIZED_DECLARED"


# --------------------------------------------------------------------------- #
# 分支 4：signature —— 放行且不读身份
# --------------------------------------------------------------------------- #


def test_signature_binding_skips_identity(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setitem(
        binding_module.ROUTE_BINDINGS, ("POST", "/api/v1/callback"), BindingKind.SIGNATURE
    )
    request = _request(method="POST", path_template="/api/v1/callback")
    authorize_request(request)
    # 完全没有 X-User-Id 也不应报错，且不该伪造身份。
    assert getattr(request.state, "auth", "absent") == "absent"


# --------------------------------------------------------------------------- #
# 分支 3：anonymous —— 有身份则解析，无身份放行
# --------------------------------------------------------------------------- #


def _bind_anonymous(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setitem(
        binding_module.ROUTE_BINDINGS, ("GET", "/api/v1/public"), BindingKind.ANONYMOUS
    )


def test_anonymous_without_identity_passes(monkeypatch: pytest.MonkeyPatch, db_path) -> None:
    _bind_anonymous(monkeypatch)
    request = _request(path_template="/api/v1/public")
    authorize_request(request)
    assert request.state.auth is None


def test_anonymous_with_blank_header_passes(monkeypatch: pytest.MonkeyPatch, db_path) -> None:
    _bind_anonymous(monkeypatch)
    request = _request(path_template="/api/v1/public", headers={"X-User-Id": "   "})
    authorize_request(request)
    assert request.state.auth is None


def test_anonymous_with_identity_resolves_context(
    monkeypatch: pytest.MonkeyPatch, db_path
) -> None:
    _bind_anonymous(monkeypatch)
    request = _request(path_template="/api/v1/public", headers={"X-User-Id": str(STUDENT_USER_ID)})
    authorize_request(request)
    assert request.state.auth is not None
    assert request.state.auth.user_id == STUDENT_USER_ID


def test_anonymous_with_unknown_identity_raises_404(
    monkeypatch: pytest.MonkeyPatch, db_path
) -> None:
    """带了身份就必须是有效身份：解析失败照常 404，不能悄悄降级成匿名。"""
    _bind_anonymous(monkeypatch)
    request = _request(path_template="/api/v1/public", headers={"X-User-Id": "999999"})
    with pytest.raises(AppError) as excinfo:
        authorize_request(request)
    assert excinfo.value.status_code == 404


# --------------------------------------------------------------------------- #
# 分支 5 / 6：identity 与权限点
# --------------------------------------------------------------------------- #


def test_identity_branch_requires_header(db_path) -> None:
    request = _request(path_template="/api/v1/me/permissions")
    request.scope["route"] = SimpleNamespace(path="/api/v1/me/permissions")
    with pytest.raises(AppError) as excinfo:
        authorize_request(request)
    assert excinfo.value.code == "MISSING_USER_ID"


def test_permission_branch_denies_and_audits(db_path, db) -> None:
    request = _request(headers={"X-User-Id": str(SERVICE_USER_ID)})
    with pytest.raises(AppError) as excinfo:
        authorize_request(request)
    assert excinfo.value.code == "FORBIDDEN_PERMISSION"

    # 审计写在独立事务里并已提交，这里用新的会话读，避免读到本会话的旧快照。
    # 取 id 最大的一条：演示数据里本就有历史审计行，`.first()` 会拿到它们。
    from db.session import session_scope

    with session_scope() as session:
        row = (
            session.execute(
                select(SysAuthAuditLog)
                .where(SysAuthAuditLog.user_id == SERVICE_USER_ID)
                .order_by(SysAuthAuditLog.id.desc())
            )
            .scalars()
            .first()
        )
    assert row is not None
    assert row.result == "deny"
    assert row.deny_type == audit.DenyType.MISSING_PERMISSION
    assert row.required_permission == Permission.SYSTEM_ROLE_READ.value
    assert row.path_template == "/api/v1/roles"


@pytest.mark.parametrize("user_id", [ADMIN_USER_ID])
def test_permission_branch_allows_with_permission(db_path, user_id: int) -> None:
    request = _request(headers={"X-User-Id": str(user_id)})
    authorize_request(request)
    assert request.state.auth is not None
    assert Permission.SYSTEM_ROLE_READ in request.state.auth.permissions


# --------------------------------------------------------------------------- #
# 辅助函数
# --------------------------------------------------------------------------- #


def test_client_ip_prefers_forwarded_for() -> None:
    request = _request(headers={"X-Forwarded-For": "203.0.113.9, 10.0.0.1"})
    assert _client_ip(request) == "203.0.113.9"


def test_client_ip_falls_back_to_peer() -> None:
    assert _client_ip(_request()) == "127.0.0.1"


def test_client_ip_without_peer_returns_none() -> None:
    assert _client_ip(_request(client=None)) is None


def test_deny_type_mapping() -> None:
    assert _deny_type_for("NO_ROLE_ASSIGNED") == audit.DenyType.NO_ROLE
    assert _deny_type_for("FORBIDDEN_PERMISSION") == audit.DenyType.MISSING_PERMISSION
    assert _deny_type_for("INVALID_INSTITUTION_CONTEXT") == audit.DenyType.INVALID_CONTEXT
    assert _deny_type_for("SOMETHING_ELSE") == audit.DenyType.INVALID_CONTEXT
