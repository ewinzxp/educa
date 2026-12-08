"""权限点目录与鉴权审计查询（PRD 6.3 #13、#15）。"""

from __future__ import annotations

from sqlalchemy import select

from db.models import SysPermission
from rbac.tests.helpers import SERVICE_USER_ID


def test_returns_54_permissions(client, admin_headers) -> None:
    data = client.get("/api/v1/permissions", headers=admin_headers).json()["data"]
    assert data["total"] == 54
    flat = [item for group in data["domains"] for item in group["permissions"]]
    assert len(flat) == 54
    # 排序是「域顺序固定 + 组内按编号升序」，不是全局按编号升序：
    # 公共域的 P001/P002 排在自助域的 P003 之前，跨域摊平必然出现编号回退。
    # 因此逐域校验升序，另用编号集合校验完整性。
    for group in data["domains"]:
        numbers = [item["permissionNo"] for item in group["permissions"]]
        assert numbers == sorted(numbers), group["domain"]
    assert {item["permissionNo"] for item in flat} == {
        f"P{index:03d}" for index in range(1, 55)
    }


def test_grouped_by_domain(client, admin_headers) -> None:
    data = client.get("/api/v1/permissions", headers=admin_headers).json()["data"]
    domains = [group["domain"] for group in data["domains"]]
    assert domains == [
        "course",
        "marketing",
        "trade",
        "learning",
        "interaction",
        "service",
        "user",
        "system",
    ]


def test_includes_flags(client, admin_headers) -> None:
    data = client.get("/api/v1/permissions", headers=admin_headers).json()["data"]
    flat = [item for group in data["domains"] for item in group["permissions"]]
    for item in flat:
        for flag in ("anonymous", "self", "scope", "admin"):
            assert isinstance(item[flag], bool)
    by_no = {item["permissionNo"]: item for item in flat}
    assert by_no["P001"]["anonymous"] is True
    assert by_no["P018"]["self"] is True
    assert by_no["P036"]["scope"] is True
    assert by_no["P046"]["admin"] is True


def _audit(client, headers, **params):
    return client.get("/api/v1/auth-audit-logs", headers=headers, params=params)


def test_filter_by_user(client, admin_headers, service_headers) -> None:
    client.get("/api/v1/roles", headers=service_headers)  # 制造一条拒绝
    data = _audit(client, admin_headers, userId=SERVICE_USER_ID).json()["data"]
    assert data["total"] >= 1
    assert all(item["userId"] == SERVICE_USER_ID for item in data["list"])


def test_filter_by_result(client, admin_headers, service_headers) -> None:
    client.get("/api/v1/roles", headers=service_headers)
    denied = _audit(client, admin_headers, result="deny").json()["data"]
    assert denied["total"] >= 1
    assert all(item["result"] == "deny" for item in denied["list"])


def test_filter_by_time_range(client, admin_headers) -> None:
    future = _audit(client, admin_headers, **{"from": "2030-01-01 00:00:00"}).json()["data"]
    assert future["total"] == 0
    past = _audit(client, admin_headers, to="2000-01-01 00:00:00").json()["data"]
    assert past["total"] == 0


def test_pagination_standard(client, admin_headers) -> None:
    data = _audit(client, admin_headers, pageNo=1, pageSize=2).json()["data"]
    assert set(data) == {"list", "pageNo", "pageSize", "total"}
    assert data["pageNo"] == 1
    assert data["pageSize"] == 2
    assert len(data["list"]) <= 2


def test_invalid_result_value(client, admin_headers) -> None:
    response = _audit(client, admin_headers, result="maybe")
    assert response.status_code == 400


def test_admin_change_written_with_diff(client, admin_headers, db) -> None:
    role_id = client.get("/api/v1/roles", headers=admin_headers).json()["data"]["list"][0][
        "roleId"
    ]
    permission = db.execute(
        select(SysPermission).where(SysPermission.permission_no == "P018")
    ).scalar_one()
    client.put(
        f"/api/v1/roles/{role_id}/permissions",
        headers=admin_headers,
        json={"permissionCodes": [permission.permission_code]},
    )
    rows = _audit(client, admin_headers, result="allow").json()["data"]["list"]
    details = [item["detail"] or "" for item in rows]
    assert any("overwrite_role_permissions" in detail for detail in details)
    assert any('"added"' in detail for detail in details)


def test_audit_rows_carry_user_name(client, admin_headers, service_headers) -> None:
    """审计列表要能显示「谁被拒了」。只给 userId 的话页面就得再查一次用户。"""
    client.get("/api/v1/roles", headers=service_headers)  # 触发一条 deny

    items = client.get(
        "/api/v1/auth-audit-logs?pageSize=50", headers=admin_headers
    ).json()["data"]["list"]
    hit = [item for item in items if item["userId"] == 70004 and item["result"] == "deny"]
    assert hit, "未找到刚才那条拒绝记录"
    assert hit[0]["userName"] == "星辰-客服"
