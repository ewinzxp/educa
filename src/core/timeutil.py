"""时间工具。

数据库里时间列是 `TEXT`（见 `docs/design/db/script.sql` 的方言约定：SQLite 无原生
DATETIME），因此应用侧统一用 `YYYY-MM-DD HH:mm:ss` 字符串，时区语义固定
Asia/Shanghai 且**不带**时区标记 —— 与 PRD 6.1 的格式要求一致。

不用 `datetime` 类型映射的理由：init_data.sql 里的种值就是定宽字符串，若 ORM 用
`DateTime` 落库会写成 `...:00.000000`，与种值的 `...:00` 不一致，`revoked_at` 的
哨兵比较会静默失配。
"""

from __future__ import annotations

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

LOCAL_TZ = ZoneInfo("Asia/Shanghai")
DATETIME_FORMAT = "%Y-%m-%d %H:%M:%S"


def local_now() -> datetime:
    """当前本地时间（无时区标记）。"""
    return datetime.now(LOCAL_TZ).replace(tzinfo=None)


def now_str() -> str:
    return local_now().strftime(DATETIME_FORMAT)


def format_datetime(value: datetime) -> str:
    return value.strftime(DATETIME_FORMAT)


def parse_datetime(value: str, field_name: str = "时间") -> datetime:
    """解析 `YYYY-MM-DD HH:mm:ss`，同时容忍 ISO 的 `T` 分隔符。"""
    for fmt in (DATETIME_FORMAT, "%Y-%m-%dT%H:%M:%S"):
        try:
            return datetime.strptime(value, fmt)
        except ValueError:
            continue
    raise ValueError(f"{field_name} 格式必须为 YYYY-MM-DD HH:mm:ss")


def next_day_end_str(days: int = 0) -> str:
    return (local_now() + timedelta(days=days)).strftime(DATETIME_FORMAT)
