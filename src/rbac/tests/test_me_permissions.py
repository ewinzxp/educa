"""`GET /me/permissions` 的输出契约。"""

from __future__ import annotations

from rbac.tests.helpers import (
    INSTITUTION_1,
    INSTITUTION_2,
    MANAGER_USER_ID,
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
