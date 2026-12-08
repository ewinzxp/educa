"""依赖注入函数与请求头解析。

这些函数当前只有一部分被 15 个 RBAC 端点消费，其余（`get_optional_current_user_id`、
`get_institution_id`）是给后续业务模块准备的公共入口。已交付就该有测试，
否则接入第一个业务端点时才会第一次执行它们。
"""

from __future__ import annotations

import pytest
from starlette.requests import Request

from core.errors import AppError
from rbac import authz
from rbac.authz import AuthContext
from rbac.deps import (
    get_auth,
    get_current_user_id,
    get_institution_id,
    get_optional_current_user_id,
    get_scope_context,
    parse_institution_id,
    parse_user_id,
)
from rbac.role_matrix import ROLE_BY_CODE
from rbac.scope import ScopeTier
from rbac.tests.helpers import (
    ADMIN_USER_ID,
    INSTITUTION_1,
    SERVICE_USER_ID,
    STUDENT_USER_ID,
)


def _request(headers: dict[str, str] | None = None) -> Request:
    raw = [(k.lower().encode(), v.encode()) for k, v in (headers or {}).items()]
    return Request({"type": "http", "method": "GET", "path": "/", "headers": raw})


def _attach_auth(request: Request, user_id: int) -> AuthContext:
    """模拟守卫已解析完成，把上下文挂到 state 上。"""
    context = AuthContext(
        user_id=user_id,
        institution_id=INSTITUTION_1,
        role_codes=("service",),
        permissions=frozenset(),
        scope_type=ROLE_BY_CODE["service"].scope_type,
    )
    request.state.auth = context
    return context


# --------------------------------------------------------------------------- #
# 头部解析
# --------------------------------------------------------------------------- #


def test_parse_user_id_accepts_digits() -> None:
    assert parse_user_id("70001") == 70001


@pytest.mark.parametrize("raw", [None, "", "   ", "abc", "70.0", "-1"])
def test_parse_user_id_rejects_garbage(raw: str | None) -> None:
    with pytest.raises(AppError) as excinfo:
        parse_user_id(raw)
    assert excinfo.value.status_code == 401


def test_parse_institution_id_absent_returns_none() -> None:
    assert parse_institution_id(None) is None
    assert parse_institution_id("") is None


def test_parse_institution_id_invalid_is_400() -> None:
    """机构头非法是 400（请求本身有问题），不是 401——用户身份是好的。"""
    with pytest.raises(AppError) as excinfo:
        parse_institution_id("abc")
    assert excinfo.value.status_code == 400
    assert excinfo.value.code == "INVALID_INSTITUTION_CONTEXT"


def test_get_institution_id_delegates() -> None:
    assert get_institution_id(str(INSTITUTION_1)) == INSTITUTION_1
    assert get_institution_id(None) is None


# --------------------------------------------------------------------------- #
# 取身份
# --------------------------------------------------------------------------- #


def test_get_auth_returns_guarded_context() -> None:
    request = _request()
    context = _attach_auth(request, SERVICE_USER_ID)
    assert get_auth(request) is context


def test_get_auth_without_context_is_401() -> None:
    """只有绑定表配置错误才会走到：受控端点却没有守卫解析出的上下文。"""
    with pytest.raises(AppError) as excinfo:
        get_auth(_request())
    assert excinfo.value.status_code == 401
    assert excinfo.value.code == "MISSING_USER_ID"


def test_get_current_user_id_prefers_context() -> None:
    request = _request()
    _attach_auth(request, SERVICE_USER_ID)
    assert get_current_user_id(request, None) == SERVICE_USER_ID
    assert request.state.user_id == SERVICE_USER_ID


def test_get_current_user_id_falls_back_to_header(db) -> None:
    """匿名端点带了身份、守卫没解析时，这里补一次存在性校验。"""
    request = _request({"X-User-Id": str(STUDENT_USER_ID)})
    assert get_current_user_id(request, str(STUDENT_USER_ID), db) == STUDENT_USER_ID


def test_get_current_user_id_rejects_unknown_user(db) -> None:
    request = _request({"X-User-Id": "999999"})
    with pytest.raises(AppError) as excinfo:
        get_current_user_id(request, "999999", db)
    assert excinfo.value.status_code == 404


def test_get_optional_current_user_id_absent_is_none(db) -> None:
    assert get_optional_current_user_id(_request(), None, db) is None
    assert get_optional_current_user_id(_request(), "   ", db) is None


def test_get_optional_current_user_id_reads_header(db) -> None:
    request = _request({"X-User-Id": str(STUDENT_USER_ID)})
    assert get_optional_current_user_id(request, str(STUDENT_USER_ID), db) == STUDENT_USER_ID


def test_get_optional_current_user_id_prefers_context(db) -> None:
    request = _request()
    _attach_auth(request, ADMIN_USER_ID)
    assert get_optional_current_user_id(request, None, db) == ADMIN_USER_ID


# --------------------------------------------------------------------------- #
# 数据范围
# --------------------------------------------------------------------------- #


def test_get_scope_context_uses_guard_result(db) -> None:
    request = _request()
    _attach_auth(request, SERVICE_USER_ID)
    scope = get_scope_context(request, db)
    # 客服是 campus 档，机构上下文取自守卫，不再重读请求头。
    assert scope.tier is ScopeTier.CAMPUS


def test_get_scope_context_without_context_is_401(db) -> None:
    with pytest.raises(AppError) as excinfo:
        get_scope_context(_request(), db)
    assert excinfo.value.code == "MISSING_USER_ID"


def test_scope_context_and_auth_agree_on_institution(db) -> None:
    """守卫解析出的机构与数据范围用的机构必须一致，否则会出现「按 A 机构鉴权、按 B 机构查数」。"""
    authz.invalidate_all()
    request = _request()
    context = _attach_auth(request, SERVICE_USER_ID)
    scope = get_scope_context(request, db)
    assert context.institution_id in (None, INSTITUTION_1)
    assert INSTITUTION_1 in scope.institution_ids


def test_scope_context_is_derived_not_cached_on_state(db) -> None:
    """每次调用都重新推导，避免把上一次请求的范围带到下一次。"""
    request = _request()
    _attach_auth(request, SERVICE_USER_ID)
    first = get_scope_context(request, db)
    second = get_scope_context(request, db)
    assert first is not second
    assert first.tier is second.tier
