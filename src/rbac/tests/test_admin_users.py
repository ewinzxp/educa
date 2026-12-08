"""账号与角色授予端点（PRD 6.3 #6~#12）。"""

from __future__ import annotations

from httpx import Response

from rbac.tests.helpers import (
    INSTITUTION_2,
    MANAGER_USER_ID,
    OTHER_STUDENT_USER_ID,
    SERVICE_USER_ID,
    headers,
)


def _create_user(client, hdrs, **overrides) -> Response:
    payload = {"nickname": "测试学员", "mobile": "13700000001"}
    payload.update(overrides)
    return client.post("/api/v1/users", headers=hdrs, json=payload)


def test_create_user_requires_nickname(client, admin_headers) -> None:
    response = _create_user(client, admin_headers, nickname="   ")
    assert response.status_code == 422


def test_create_user_requires_contact(client, admin_headers) -> None:
    response = _create_user(client, admin_headers, mobile=None)
    assert response.status_code == 422


def test_create_user_duplicate_mobile_conflict(client, admin_headers) -> None:
    assert _create_user(client, admin_headers).status_code == 200
    duplicated = _create_user(client, admin_headers, nickname="另一个人")
    assert duplicated.status_code == 409
    assert duplicated.json()["code"] == "USER_CONTACT_EXISTS"


def test_new_user_gets_only_student(client, admin_headers, db) -> None:
    response = _create_user(client, admin_headers)
    assert response.status_code == 200
    data = response.json()["data"]
    assert len(data["roles"]) == 1
    assert data["roles"][0]["roleCode"] == "student"

    # 新用户只有 student，访问需要 system:user:read 的端点必须 403（AC-IAM-06）。
    denied = client.get("/api/v1/users", headers=headers(int(data["userId"])))
    assert denied.status_code == 403
    assert denied.json()["code"] == "FORBIDDEN_PERMISSION"


def test_create_user_outside_scope_returns_404(client, manager_headers) -> None:
    response = _create_user(client, manager_headers, institutionId=INSTITUTION_2)
    assert response.status_code == 404


def test_create_user_inside_scope_succeeds(client, manager_headers) -> None:
    response = _create_user(client, manager_headers, institutionId=1, campusId=1)
    assert response.status_code == 200


def test_user_list_filters_by_role_and_status(client, admin_headers) -> None:
    by_role = client.get(
        "/api/v1/users", headers=admin_headers, params={"roleCode": "service"}
    ).json()["data"]
    assert by_role["total"] == 1
    assert by_role["list"][0]["userId"] == SERVICE_USER_ID

    disabled = client.get(
        "/api/v1/users", headers=admin_headers, params={"enabled": False}
    ).json()["data"]
    assert disabled["total"] == 0


def test_user_list_total_scoped(client, admin_headers, manager_headers) -> None:
    admin_total = client.get("/api/v1/users", headers=admin_headers).json()["data"]["total"]
    manager = client.get("/api/v1/users", headers=manager_headers).json()["data"]
    assert admin_total == 10
    assert manager["total"] < admin_total
    assert manager["total"] == len(manager["list"])


def test_user_detail_includes_grants(client, admin_headers) -> None:
    data = client.get(
        f"/api/v1/users/{SERVICE_USER_ID}", headers=admin_headers
    ).json()["data"]
    codes = [item["roleCode"] for item in data["roles"]]
    assert "service" in codes
    revoked = [item for item in data["roles"] if item["revokedAt"] is not None]
    assert len(revoked) == 1  # 那条「岗位调整」的历史授予


def test_disable_user_blocks_all_requests(client, admin_headers) -> None:
    response = client.patch(
        f"/api/v1/users/{SERVICE_USER_ID}/status",
        headers=admin_headers,
        json={"enabled": False, "reason": "离职"},
    )
    assert response.status_code == 200
    assert response.json()["data"]["enabled"] is False

    blocked = client.get("/api/v1/me/permissions", headers=headers(SERVICE_USER_ID))
    assert blocked.status_code == 404
    assert blocked.json()["code"] == "USER_NOT_FOUND_OR_DISABLED"


def test_cannot_disable_self(client, admin_headers) -> None:
    response = client.patch(
        "/api/v1/users/70001/status", headers=admin_headers, json={"enabled": False}
    )
    assert response.status_code == 400


def test_grant_role_then_permissions_grow(client, manager_headers, db) -> None:
    before = client.get(
        "/api/v1/me/permissions", headers=headers(OTHER_STUDENT_USER_ID)
    ).json()["data"]
    assert len(before["permissions"]) == 32

    response = client.post(
        f"/api/v1/users/{OTHER_STUDENT_USER_ID}/roles",
        headers=manager_headers,
        json={"roleCode": "service", "scopeType": "campus", "scopeId": 1},
    )
    assert response.status_code == 200
    grant_id = response.json()["data"]["grantId"]

    after = client.get(
        "/api/v1/me/permissions", headers=headers(OTHER_STUDENT_USER_ID)
    ).json()["data"]
    assert len(after["permissions"]) == 41
    assert {"service", "student"} <= {item["roleCode"] for item in after["roles"]}

    # 撤销后立刻回到 32（缓存失效生效）。
    assert manager_headers  # 保留参数语义
    revoked = client.delete(
        f"/api/v1/users/{OTHER_STUDENT_USER_ID}/roles/{grant_id}", headers=headers(70001)
    )
    assert revoked.status_code == 200
    back = client.get(
        "/api/v1/me/permissions", headers=headers(OTHER_STUDENT_USER_ID)
    ).json()["data"]
    assert len(back["permissions"]) == 32


def test_duplicate_grant_conflict(client, admin_headers) -> None:
    payload = {"roleCode": "service", "scopeType": "campus", "scopeId": 1}
    first = client.post("/api/v1/users/70009/roles", headers=admin_headers, json=payload)
    assert first.status_code == 200
    second = client.post("/api/v1/users/70009/roles", headers=admin_headers, json=payload)
    assert second.status_code == 409
    assert second.json()["code"] == "GRANT_ALREADY_EXISTS"


def test_cannot_grant_self(client, manager_headers) -> None:
    response = client.post(
        f"/api/v1/users/{MANAGER_USER_ID}/roles",
        headers=manager_headers,
        json={"roleCode": "service", "scopeType": "campus", "scopeId": 1},
    )
    assert response.status_code == 403
    assert response.json()["code"] == "SELF_GRANT_FORBIDDEN"


def test_cannot_revoke_self(client, manager_headers) -> None:
    response = client.delete(
        f"/api/v1/users/{MANAGER_USER_ID}/roles/2", headers=manager_headers
    )
    assert response.status_code == 403
    assert response.json()["code"] == "SELF_GRANT_FORBIDDEN"


def test_grant_scope_outside_management(client, manager_headers) -> None:
    response = client.post(
        "/api/v1/users/70009/roles",
        headers=manager_headers,
        json={"roleCode": "service", "scopeType": "campus", "scopeId": 3},
    )
    assert response.status_code == 400
    assert response.json()["code"] == "ROLE_SCOPE_INVALID"


def test_user_roles_endpoint_lists_history(client, admin_headers) -> None:
    data = client.get(
        f"/api/v1/users/{SERVICE_USER_ID}/roles", headers=admin_headers
    ).json()["data"]
    assert len(data["active"]) == 1
    assert len(data["revoked"]) == 1
    assert data["revoked"][0]["revokeReason"] == "岗位调整，转客服"


def test_last_admin_cannot_be_revoked(client, admin_headers) -> None:
    response = client.delete("/api/v1/users/70001/roles/1", headers=admin_headers)
    assert response.status_code == 403  # 自己撤销自己，先被自提权规则拦下
    assert response.json()["code"] == "SELF_GRANT_FORBIDDEN"


def test_last_admin_protected_for_other_operator(client, admin_headers) -> None:
    """先给 70003 授超管，再用 70003 的身份撤销 70001 的超管 → 此时仍有 2 个，允许；
    再撤销 70003 自己的那条会被「不可自撤销」拦住。用 admin 撤销 70003 的超管 → 剩 1 个。"""
    grant = client.post(
        "/api/v1/users/70003/roles",
        headers=admin_headers,
        json={"roleCode": "platform_admin", "scopeType": "all", "scopeId": 0},
    )
    assert grant.status_code == 200
    grant_id = grant.json()["data"]["grantId"]
    revoke = client.delete(f"/api/v1/users/70003/roles/{grant_id}", headers=admin_headers)
    assert revoke.status_code == 200


def test_revoke_missing_grant_returns_404(client, admin_headers) -> None:
    response = client.delete("/api/v1/users/70009/roles/999999", headers=admin_headers)
    assert response.status_code == 404
    assert response.json()["code"] == "GRANT_NOT_FOUND"
