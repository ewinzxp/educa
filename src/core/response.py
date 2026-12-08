"""统一响应包（PRD 6.1）。

成功：`{"code": 0, "message": "ok", "data": ...}`
失败：`{"code": "<字符串错误码>", "message": "...", "data": null}`

`code` 在成功/失败间类型不同（int / str），这是 PRD 明确登记的已知不一致（Q-04），
本期不修，消费方需做类型兼容。
"""

from __future__ import annotations

from typing import Any


def ok(data: Any = None) -> dict[str, Any]:
    return {"code": 0, "message": "ok", "data": data}


def fail(code: str, message: str) -> dict[str, Any]:
    return {"code": code, "message": message, "data": None}


def page(list_: list[Any], page_no: int, page_size: int, total: int) -> dict[str, Any]:
    """分页响应体；`pageNo`/`pageSize` 回显请求原值（PRD 6.1，Q-05）。"""
    return {"list": list_, "pageNo": page_no, "pageSize": page_size, "total": total}
