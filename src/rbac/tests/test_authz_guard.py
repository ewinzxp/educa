"""全局守卫的越权语义（401 / 403 / 404 / 405）与拒绝审计。"""

from __future__ import annotations

from sqlalchemy import select

from db.models import SysAuthAuditLog
from rbac.tests.helpers import (
    ADMIN_USER_ID,
    INSTITUTION_2,
    ROLELESS_USER_ID,
    SERVICE_USER_ID,
    headers,
)


def test_missing_header_returns_401(client) -> None:
    response = client.get("/api/v1/roles")
    assert response.status_code == 401
    assert response.json()["code"] == "MISSING_USER_ID"


def test_non_numeric_header_returns_401(client) -> None:
    response = client.get("/api/v1/roles", headers={"X-User-Id": "abc"})
    assert response.status_code == 401
    assert response.json()["code"] == "INVALID_USER_ID"


def test_unknown_user_returns_404(client) -> None:
    response = client.get("/api/v1/roles", headers=headers(999999))
    assert response.status_code == 404
    assert response.json()["code"] == "USER_NOT_FOUND_OR_DISABLED"


def test_roleless_user_returns_403_no_role(client, roleless_headers) -> None:
    response = client.get("/api/v1/roles", headers=roleless_headers)
    assert response.status_code == 403
    assert response.json()["code"] == "NO_ROLE_ASSIGNED"


def test_missing_permission_returns_403(client, service_headers) -> None:
    response = client.get("/api/v1/roles", headers=service_headers)
    assert response.status_code == 403
    assert response.json()["code"] == "FORBIDDEN_PERMISSION"


def test_admin_can_access(client, admin_headers) -> None:
    response = client.get("/api/v1/roles", headers=admin_headers)
    assert response.status_code == 200
    assert response.json()["data"]["total"] == 8


def test_unknown_path_returns_404_not_500(client, admin_headers) -> None:
    response = client.get("/api/v1/not-exists", headers=admin_headers)
    assert response.status_code == 404


def test_wrong_method_returns_405_not_500(client, admin_headers) -> None:
    response = client.post("/api/v1/me/permissions", headers=admin_headers)
    assert response.status_code == 405


def test_health_is_exempt(client) -> None:
    assert client.get("/health").status_code == 200


def test_institution_header_non_numeric_returns_400(client, service_headers) -> None:
    response = client.get(
        "/api/v1/me/permissions",
        headers={**service_headers, "X-Institution-Id": "abc"},
    )
    assert response.status_code == 400
    assert response.json()["code"] == "INVALID_INSTITUTION_CONTEXT"


def test_institution_outside_membership_returns_403(client, service_headers) -> None:
    response = client.get(
        "/api/v1/me/permissions",
        headers=headers(SERVICE_USER_ID, INSTITUTION_2),
    )
    assert response.status_code == 403
    assert response.json()["code"] == "INVALID_INSTITUTION_CONTEXT"


def test_denial_writes_audit_row(client, db, service_headers) -> None:
    response = client.get("/api/v1/roles", headers=service_headers)
    assert response.status_code == 403
    rows = list(
        db.execute(
            select(SysAuthAuditLog).where(SysAuthAuditLog.result == "deny")
        ).scalars()
    )
    newest = rows[-1]
    assert newest.user_id == SERVICE_USER_ID
    assert newest.deny_type == "missing_permission"
    assert newest.required_permission == "system:role:read"
    assert newest.path_template == "/api/v1/roles"


def test_zero_role_denial_recorded_as_no_role(client, db, roleless_headers) -> None:
    client.get("/api/v1/permissions", headers=roleless_headers)
    rows = list(
        db.execute(
            select(SysAuthAuditLog).where(SysAuthAuditLog.deny_type == "no_role")
        ).scalars()
    )
    assert rows
    assert rows[-1].user_id == ROLELESS_USER_ID


def test_request_id_propagated_and_reused_in_audit(client, db, service_headers) -> None:
    response = client.get(
        "/api/v1/roles",
        headers={**service_headers, "X-Request-Id": "trace-abc-123"},
    )
    assert response.headers["X-Request-Id"] == "trace-abc-123"
    rows = list(
        db.execute(
            select(SysAuthAuditLog).where(SysAuthAuditLog.request_id == "trace-abc-123")
        ).scalars()
    )
    assert len(rows) == 1


def test_disabled_user_gets_404(client, db) -> None:
    from sqlalchemy import update

    from db.models import SysUser

    db.execute(update(SysUser).where(SysUser.id == SERVICE_USER_ID).values(yn=0))
    db.commit()
    response = client.get("/api/v1/me/permissions", headers=headers(SERVICE_USER_ID))
    assert response.status_code == 404
    assert response.json()["code"] == "USER_NOT_FOUND_OR_DISABLED"


def test_admin_identity_endpoint_without_permission_point(client, admin_headers) -> None:
    """/me/permissions 只能走 identity 分支：零角色也必须 200。"""
    response = client.get("/api/v1/me/permissions", headers=admin_headers)
    assert response.status_code == 200
    assert response.json()["data"]["userId"] == ADMIN_USER_ID
