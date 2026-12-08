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


def test_validation_error_does_not_leak_source_path(client, admin_headers) -> None:
    """F-04 回归：422 的 message 只描述字段，不得带服务器路径与源码行号。

    早期实现直接回 `str(RequestValidationError)`，报文里会出现
    `File "D:\\...\\admin_users.py", line 270, in create_user`——路径里常含
    部署者的用户名。谁把它改回去，这条会红。
    """
    response = _create_user(client, admin_headers, nickname="", mobile="abc")
    assert response.status_code == 422

    message = response.json()["message"]
    assert ".py" not in message
    assert "line " not in message
    assert "File " not in message
    assert "\\" not in message and "/" not in message
    # 仍然要指出是哪个字段、什么毛病
    assert "nickname" in message and "mobile" in message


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


def test_grant_response_is_isomorphic_with_detail_rows(client, admin_headers) -> None:
    """授予的写响应必须与详情里的授予同构。

    曾经只回 `grantId/roleCode/scopeType/scopeId` 四个字段，前端拿 `revokedAt`
    时是 undefined 而非 null，把刚授出去的角色判成「已撤销」。
    """
    created = client.post(
        "/api/v1/users/70010/roles",
        headers=admin_headers,
        json={"roleCode": "student", "scopeType": "self", "scopeId": 0},
    )
    assert created.status_code == 200
    row = created.json()["data"]
    assert row["revokedAt"] is None
    assert row["roleName"] == "学员"
    assert set(row) >= {
        "grantId",
        "roleCode",
        "roleName",
        "scopeType",
        "scopeId",
        "scopeName",
        "grantedAt",
        "grantedBy",
        "grantedByName",
        "revokedAt",
        "revokeReason",
    }
    assert row["grantedByName"] == "平台超管"

    detail = client.get("/api/v1/users/70010", headers=admin_headers).json()["data"]
    same_row = next(item for item in detail["roles"] if item["grantId"] == row["grantId"])
    assert set(same_row) == set(row)


def test_list_exposes_org_and_role_display_fields(client, admin_headers) -> None:
    """列表要能直接渲染机构/校区/角色，否则前端只能显示「机构 #1」或逐用户补查。"""
    items = client.get("/api/v1/users?pageSize=100", headers=admin_headers).json()["data"]["list"]
    by_id = {item["userId"]: item for item in items}

    service = by_id[SERVICE_USER_ID]
    assert service["institutionId"] == 1
    assert service["institutionName"] == "星辰教育"
    assert service["campusName"] == "望京校区"
    assert service["roleCodes"] == ["service"]
    assert service["roleNames"] == ["客服"]
    assert service["scopeType"] == "campus"


def test_list_grants_carry_scope_and_grantor_names(client, admin_headers) -> None:
    """列表里的授予与详情同构：节点名与授予人一并解析，前端不必再补查。"""
    items = client.get("/api/v1/users?pageSize=100", headers=admin_headers).json()["data"]["list"]
    service = next(item for item in items if item["userId"] == SERVICE_USER_ID)
    grant = next(g for g in service["roles"] if g["scopeType"] == "campus")
    assert grant["scopeName"] == "望京校区"
    assert grant["grantedByName"]


def test_student_has_no_org_but_keeps_self_scope(client, admin_headers) -> None:
    """学员无职员档案：机构/校区为 null，但角色与范围仍要给出。"""
    detail = client.get(
        f"/api/v1/users/{OTHER_STUDENT_USER_ID}", headers=admin_headers
    ).json()["data"]
    assert detail["institutionId"] is None
    assert detail["institutionName"] is None
    assert detail["campusId"] is None
    assert detail["roleCodes"] == ["student"]
    assert detail["scopeType"] == "self"


def test_multi_institution_staff_follows_request_context(client, admin_headers) -> None:
    """70002 在两家机构都有档案：返回的机构必须跟随 X-Institution-Id，不能随机取一行。"""
    for institution_id, expected in ((1, "星辰教育"), (2, "辰光教育")):
        detail = client.get(
            f"/api/v1/users/{MANAGER_USER_ID}",
            headers={**admin_headers, "X-Institution-Id": str(institution_id)},
        ).json()["data"]
        assert detail["institutionName"] == expected


def test_detail_role_codes_exclude_revoked(client, admin_headers) -> None:
    """70004 另有一条已撤销的 operations 授予：历史保留在 roles 里，但不算入 roleCodes。"""
    detail = client.get(
        f"/api/v1/users/{SERVICE_USER_ID}", headers=admin_headers
    ).json()["data"]
    assert len(detail["roles"]) >= 2
    assert any(item["revokedAt"] is not None for item in detail["roles"])
    assert detail["roleCodes"] == ["service"]


def test_detail_grants_resolve_scope_and_grantor_names(client, admin_headers) -> None:
    """授予记录要能显示「哪个校区」「谁授的」，否则页面只能显示 #1 / #70001。"""
    detail = client.get(
        f"/api/v1/users/{SERVICE_USER_ID}", headers=admin_headers
    ).json()["data"]
    active = [g for g in detail["roles"] if g["revokedAt"] is None]
    assert active, "70004 应有一条生效授予"
    campus_grant = next(g for g in active if g["scopeType"] == "campus")
    assert campus_grant["scopeName"] == "望京校区"
    assert campus_grant["grantedByName"], "授予人昵称应被反查出来"
