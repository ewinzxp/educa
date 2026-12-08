"""数据库初始化：把 `docs/design/db/` 的两个脚本落到 SQLite。

为什么不在 Python 里重写一份 DDL：`script.sql` 与 `init_data.sql` 已经过实跑与
39 项数据断言校验，重写等于引入第二份表结构定义，必然漂移。

用法（在仓库根执行，`src/` 是源码根，故需 `PYTHONPATH=src`）：
    PYTHONPATH=src python -m db.bootstrap           # 建库 + 初始化数据（可重复执行）
    PYTHONPATH=src python -m db.bootstrap --reset   # 先删除库文件再重建
    PYTHONPATH=src python -m db.bootstrap --database-url sqlite:///D:/tmp/other.db
"""

from __future__ import annotations

import argparse
import sqlite3
import sys
from pathlib import Path

import config


def _sqlite_file(url: str) -> Path:
    if not url.startswith("sqlite:///"):
        raise SystemExit(
            f"bootstrap 只支持 SQLite，当前 URL 为 {url!r}；"
            "MySQL 请用 mysql 客户端执行同一对脚本（见 database-design.md 第 9 章）。"
        )
    return Path(url.removeprefix("sqlite:///"))


def bootstrap(db_path: Path, *, reset: bool = False) -> dict[str, int]:
    """执行建表与初始化脚本，返回关键表行数。"""
    if reset and db_path.exists():
        db_path.unlink()
    db_path.parent.mkdir(parents=True, exist_ok=True)

    connection = sqlite3.connect(db_path)
    try:
        # 外键在脚本执行期间由脚本自己开关；初始化阶段关闭可避免 DROP 顺序问题。
        connection.execute("PRAGMA foreign_keys = OFF")
        connection.executescript(config.SCHEMA_SCRIPT.read_text(encoding="utf-8"))
        connection.executescript(config.SEED_SCRIPT.read_text(encoding="utf-8"))
        connection.commit()
        counts = {}
        for table in (
            "sys_permission",
            "sys_role",
            "sys_role_permission",
            "sys_user_role",
            "sys_user",
            "sys_auth_audit_log",
        ):
            row = connection.execute(f"SELECT COUNT(*) FROM {table}").fetchone()
            counts[table] = int(row[0]) if row else 0
        table_total = connection.execute(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"
        ).fetchone()
        counts["__tables__"] = int(table_total[0]) if table_total else 0
    finally:
        connection.close()
    return counts


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="初始化 edu-data SQLite 库")
    parser.add_argument("--reset", action="store_true", help="先删除库文件再重建")
    parser.add_argument("--database-url", default=None, help="覆盖 EDU_DATABASE_URL")
    args = parser.parse_args(argv)

    url = args.database_url or config.database_url()
    db_path = _sqlite_file(url)
    counts = bootstrap(db_path, reset=args.reset)
    print(f"database = {db_path}")
    print(f"tables = {counts['__tables__']}")
    for key, value in counts.items():
        if not key.startswith("__"):
            print(f"{key} = {value}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
