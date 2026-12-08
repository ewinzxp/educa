"""角色管理端点（PRD 6.3 #1~#5）。"""

from __future__ import annotations

from sqlalchemy import select

from rbac.tests.helpers import SERVICE_USER_ID, headers


def _create_role(client, headers, role_code: str = "auditor") -> int:
    response = client.post(
        "/api/v1/roles",
        headers=headers,
        json={
            "roleCode": role_code,
            "roleName": "审计员",
            "scopeType": "institution",
            "maxScopeType": "institution",
        },
    )
    assert response.status_code == 200
    return int(response.json()["data"]["roleId"])


def _role_id(client, admin_headers, role_code: str) -> int:
    response = client.get("/api/v1/roles", headers=admin_headers)
    for item in response.json()["data"]["list"]:
        if item["roleCode"] == role_code:
            return int(item["roleId"])
    raise AssertionError(f"未找到角色 {role_code}")


def test_create_role_with_empty_permissions(client, admin_headers, db) -> None:
    response = client.post(
        "/api/v1/roles",
        headers=admin_headers,
        json={
            "roleCode": "auditor",
            "roleName": "审计员",
            "scopeType": "institution",
            "maxScopeType": "institution",
        },
    )
    assert response.status_code == 200
    data = response.json()["data"]
    assert data["roleCode"] == "auditor"
    assert data["scopeType"] == "institution"

    detail = client.get(f"/api/v1/roles/{data['roleId']}", headers=admin_headers).json()["data"]
    assert detail["permissions"] == []
    assert detail["builtin"] is False


def test_create_duplicate_role_code_conflict(client, admin_headers) -> None:
    response = client.post(
        "/api/v1/roles",
        headers=admin_headers,
        json={"roleCode": "student", "roleName": "重复", "scopeType": "self"},
    )
    assert response.status_code == 409
    assert response.json()["code"] == "ROLE_CODE_EXISTS"


def test_role_scope_above_ceiling_rejected(client, admin_headers) -> None:
    response = client.post(
        "/api/v1/roles",
        headers=admin_headers,
        json={
            "roleCode": "wide_reader",
            "roleName": "越界只读",
            "scopeType": "all",
            "maxScopeType": "self",
        },
    )
    assert response.status_code == 400
    assert response.json()["code"] == "ROLE_SCOPE_INVALID"


def test_update_role_name_and_scope(client, admin_headers) -> None:
    role_id = _create_role(client, admin_headers)
    response = client.put(
        f"/api/v1/roles/{role_id}",
        headers=admin_headers,
        json={"roleName": "高级审计员", "scopeType": "campus", "maxScopeType": "institution"},
    )
    assert response.status_code == 200
    data = response.json()["data"]
    assert data["roleName"] == "高级审计员"
    assert data["scopeType"] == "campus"
    assert data["roleCode"] == "auditor"


def test_platform_admin_cannot_be_disabled(client, admin_headers) -> None:
    role_id = _role_id(client, admin_headers, "platform_admin")
    response = client.put(
        f"/api/v1/roles/{role_id}", headers=admin_headers, json={"enabled": False}
    )
    assert response.status_code == 403
    assert response.json()["code"] == "PLATFORM_ADMIN_REQUIRED"


def test_disable_role_removes_permissions_immediately(client, admin_headers) -> None:
    role_id = _role_id(client, admin_headers, "service")
    response = client.put(
        f"/api/v1/roles/{role_id}", headers=admin_headers, json={"enabled": False}
    )
    assert response.status_code == 200

    denied = client.get("/api/v1/roles", headers=headers(SERVICE_USER_ID))
    assert denied.status_code == 403
    assert denied.json()["code"] == "NO_ROLE_ASSIGNED"


def test_overwrite_permissions_returns_diff(client, admin_headers, db) -> None:
    role_id = _role_id(client, admin_headers, "student")
    target = [f"P{index:03d}" for index in range(1, 21)]
    permission_codes = _codes_for(db, target)
    response = client.put(
        f"/api/v1/roles/{role_id}/permissions",
        headers=admin_headers,
        json={"permissionCodes": permission_codes},
    )
    assert response.status_code == 200
    data = response.json()["data"]
    assert data["total"] == 20
    assert set(data["added"]) == {"course:series:read", "course:cohort:read", "interaction:review:read"}
    assert len(data["removed"]) == 15

    detail = client.get(f"/api/v1/roles/{role_id}", headers=admin_headers).json()["data"]
    assert len(detail["permissions"]) == 20


def _codes_for(db, numbers: list[str]) -> list[str]:
    from db.models import SysPermission

    rows = db.execute(
        select(SysPermission).where(SysPermission.permission_no.in_(numbers))
    ).scalars()
    return [row.permission_code for row in rows]


def test_overwrite_permissions_idempotent(client, admin_headers, db) -> None:
    role_id = _role_id(client, admin_headers, "teacher")
    codes = _codes_for(db, ["P004", "P005", "P006"])
    first = client.put(
        f"/api/v1/roles/{role_id}/permissions",
        headers=admin_headers,
        json={"permissionCodes": codes},
    ).json()["data"]
    second = client.put(
        f"/api/v1/roles/{role_id}/permissions",
        headers=admin_headers,
        json={"permissionCodes": codes},
    ).json()["data"]
    assert first["total"] == second["total"] == 3
    assert second["added"] == []
    assert second["removed"] == []


def test_overwrite_unknown_permission_rejected(client, admin_headers) -> None:
    role_id = _role_id(client, admin_headers, "sales")
    response = client.put(
        f"/api/v1/roles/{role_id}/permissions",
        headers=admin_headers,
        json={"permissionCodes": ["nope:not:exists"]},
    )
    assert response.status_code == 400
    assert response.json()["code"] == "PERMISSION_NOT_FOUND"


def test_platform_admin_permissions_immutable_over_http(client, admin_headers) -> None:
    role_id = _role_id(client, admin_headers, "platform_admin")
    response = client.put(
        f"/api/v1/roles/{role_id}/permissions",
        headers=admin_headers,
        json={"permissionCodes": ["course:series:read"]},
    )
    assert response.status_code == 403
    assert response.json()["code"] == "PLATFORM_ADMIN_REQUIRED"


def test_role_list_includes_grant_count(client, admin_headers) -> None:
    items = client.get("/api/v1/roles", headers=admin_headers).json()["data"]["list"]
    by_code = {item["roleCode"]: item for item in items}
    assert by_code["student"]["grantCount"] == 2  # 70008、70009
    assert by_code["platform_admin"]["grantCount"] == 1


def test_role_detail_lists_permission_codes(client, admin_headers) -> None:
    role_id = _role_id(client, admin_headers, "student")
    detail = client.get(f"/api/v1/roles/{role_id}", headers=admin_headers).json()["data"]
    assert len(detail["permissions"]) == 32
    assert detail["permissions"][0]["permissionNo"] == "P004"


def test_role_not_found(client, admin_headers) -> None:
    response = client.get("/api/v1/roles/999999", headers=admin_headers)
    assert response.status_code == 404
    assert response.json()["code"] == "ROLE_NOT_FOUND"


def test_role_list_filter(client, admin_headers) -> None:
    response = client.get(
        "/api/v1/roles", headers=admin_headers, params={"keyword": "客服", "pageSize": 5}
    )
    data = response.json()["data"]
    assert data["total"] == 1
    assert data["list"][0]["roleCode"] == "service"


def test_list_rows_carry_permissions(client, admin_headers) -> None:
    """角色列表要带权限点：前端矩阵（8 角色 × 54 点）靠它渲染，缺了就得逐角色查详情。"""
    items = client.get("/api/v1/roles?pageSize=100", headers=admin_headers).json()["data"]["list"]
    by_code = {item["roleCode"]: item for item in items}
    assert by_code["platform_admin"]["permissionCount"] == 54
    assert by_code["student"]["permissionCount"] == 32
    assert {"permissionNo", "permissionCode"} <= set(by_code["student"]["permissions"][0])


def test_created_role_returns_full_row(client, admin_headers) -> None:
    """创建响应与列表同构，前端不需要为它维护另一套字段解读。"""
    created = client.post(
        "/api/v1/roles",
        headers=admin_headers,
        json={"roleCode": "row_shape", "roleName": "行形态", "scopeType": "self"},
    ).json()["data"]
    assert created["permissions"] == []
    assert created["permissionCount"] == 0
    assert created["grantCount"] == 0
    assert "remark" in created and "builtin" in created
