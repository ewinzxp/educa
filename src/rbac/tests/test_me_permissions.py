"""`GET /me/permissions` 的输出契约。"""

from __future__ import annotations

from rbac.tests.helpers import (
    INSTITUTION_1,
    INSTITUTION_2,
    MANAGER_USER_ID,
    OPERATIONS_USER_ID,
    STUDENT_USER_ID,
    headers,
)


def test_returns_permission_codes(client, student_headers) -> None:
    response = client.get("/api/v1/me/permissions", headers=student_headers)
    assert response.status_code == 200
    data = response.json()["data"]
    assert data["userId"] == STUDENT_USER_ID
    assert len(data["permissions"]) == 32
    assert "trade:order:read_self" in data["permissions"]
    assert data["scopeType"] == "self"
    assert data["institutionId"] is None
    assert data["roles"][0]["roleCode"] == "student"
    assert data["roles"][0]["roleName"] == "学员"


def test_roleless_user_gets_empty_lists(client, roleless_headers) -> None:
    response = client.get("/api/v1/me/permissions", headers=roleless_headers)
    assert response.status_code == 200
    data = response.json()["data"]
    assert data["permissions"] == []
    assert data["roles"] == []
    assert data["institutionContexts"] == []


def test_lists_available_institutions(client, manager_headers) -> None:
    response = client.get("/api/v1/me/permissions", headers=manager_headers)
    data = response.json()["data"]
    contexts = data["institutionContexts"]
    assert [item["institutionId"] for item in contexts] == [INSTITUTION_1, INSTITUTION_2]
    assert [item["active"] for item in contexts] == [True, False]
    assert data["institutionId"] == INSTITUTION_1
    assert all(item["institutionName"] for item in contexts)


def test_institution_context_switches(client) -> None:
    response = client.get(
        "/api/v1/me/permissions", headers=headers(MANAGER_USER_ID, INSTITUTION_2)
    )
    data = response.json()["data"]
    assert data["institutionId"] == INSTITUTION_2
    assert [item["active"] for item in data["institutionContexts"]] == [False, True]


def test_admin_returns_all_54(client, admin_headers) -> None:
    data = client.get("/api/v1/me/permissions", headers=admin_headers).json()["data"]
    assert len(data["permissions"]) == 54
    assert data["scopeType"] == "all"
    assert data["permissions"] == sorted(data["permissions"])


def test_identity_block_for_header(client, service_headers) -> None:
    """顶栏需要的展示信息（昵称 / 角色名 / 机构校区名）随权限一并返回。

    前端不宜为此多发一轮请求，也不宜只拿 id 显示「机构 #1」。
    """
    data = client.get("/api/v1/me/permissions", headers=service_headers).json()["data"]
    assert data["nickname"] == "星辰-客服"
    assert data["roleCodes"] == ["service"]
    assert data["roleNames"] == ["客服"]
    assert data["institutionName"] == "星辰教育"
    assert data["campusName"] == "望京校区"


def test_anonymous_permissions_are_listed_for_everyone(client, roleless_headers) -> None:
    """匿名权限点不属于任何角色，但前端判菜单必须能拿到，否则公开页判成无权。"""
    data = client.get("/api/v1/me/permissions", headers=roleless_headers).json()["data"]
    assert data["permissions"] == []
    assert data["permissionNos"] == []
    assert data["anonymousPermissionNos"] == ["P001", "P002", "P003"]
    assert data["anonymousPermissions"] == [
        "course:cohort:read",
        "course:series:read",
        "interaction:review:read",
    ]


def test_permission_nos_align_with_codes(client, student_headers) -> None:
    """编号与码一一对应、数量相同，消费方可以任选一种索引方式。"""
    data = client.get("/api/v1/me/permissions", headers=student_headers).json()["data"]
    assert len(data["permissionNos"]) == len(data["permissions"]) == 32
    assert data["permissionNos"] == sorted(data["permissionNos"])
    assert "P018" in data["permissionNos"]


def test_staff_without_campus_has_null_campus_name(client) -> None:
    """运营（70003）没有固定校区，返回 null 而不是空串，前端才能区分「未分配」。"""
    data = client.get(
        "/api/v1/me/permissions", headers=headers(OPERATIONS_USER_ID)
    ).json()["data"]
    assert data["institutionName"] == "星辰教育"
    assert data["campusName"] is None
