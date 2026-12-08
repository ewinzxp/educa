"""SQLAlchemy 声明式基类与通用列类型。"""

from __future__ import annotations

from sqlalchemy.orm import DeclarativeBase


class Base(DeclarativeBase):
    """所有 ORM 模型的基类。

    说明：模型**不是** DDL 的事实源。表结构由 `docs/design/db/script.sql` 定义并
    经 `python -m db.bootstrap` 落库；这里的映射只覆盖本模块读写到的列。
    新增列请改 script.sql 并同步映射，不要用 `Base.metadata.create_all()` 造表。
    """
