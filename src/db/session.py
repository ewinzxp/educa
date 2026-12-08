"""数据库连接与会话管理（SQLAlchemy 2.0，同步）。

三个约定：
1. **引擎按 URL 惰性建立并缓存**。测试用 `EDU_DATABASE_URL` 指向临时库，因此不能用
   模块级单例；`get_engine()` 每次读当前 URL，URL 变了就建新引擎。
2. **每条连接都开 `PRAGMA foreign_keys`**。SQLite 的外键开关是连接级设置，不随库文件
   保存、默认关闭；漏了它外键约束等于装饰。与 MySQL 不同，这里必须显式执行。
3. **会话由 `session_scope()` 统一提交/回滚**。抛出异常一律回滚，避免半成品写入。
"""

from __future__ import annotations

import threading
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

from sqlalchemy import Engine, create_engine, event
from sqlalchemy.orm import Session, sessionmaker

import config

# RLock：`get_sessionmaker` 持锁期间会调用 `get_engine`，普通 Lock 会自锁。
_lock = threading.RLock()
_engines: dict[str, Engine] = {}
_sessionmakers: dict[str, sessionmaker[Session]] = {}


def _sqlite_path(url: str) -> Path | None:
    if not url.startswith("sqlite:///"):
        return None
    raw = url.removeprefix("sqlite:///")
    if raw in ("", ":memory:"):
        return None
    return Path(raw)


def _create_engine(url: str) -> Engine:
    is_sqlite = url.startswith("sqlite")
    connect_args: dict[str, object] = {}
    if is_sqlite:
        # TestClient 在线程池里跑同步端点，连接会跨线程使用。
        connect_args["check_same_thread"] = False
        connect_args["timeout"] = 15.0
    engine = create_engine(
        url,
        echo=config.sql_echo(),
        future=True,
        connect_args=connect_args,
    )
    if is_sqlite:

        @event.listens_for(engine, "connect")
        def _set_sqlite_pragma(dbapi_connection, _record):  # type: ignore[no-untyped-def]
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys = ON")
            cursor.execute("PRAGMA busy_timeout = 15000")
            cursor.close()

    return engine


def get_engine() -> Engine:
    url = config.database_url()
    engine = _engines.get(url)
    if engine is not None:
        return engine
    with _lock:
        engine = _engines.get(url)
        if engine is not None:
            return engine
        path = _sqlite_path(url)
        if path is not None:
            path.parent.mkdir(parents=True, exist_ok=True)
        engine = _create_engine(url)
        _engines[url] = engine
        return engine


def get_sessionmaker() -> sessionmaker[Session]:
    url = config.database_url()
    factory = _sessionmakers.get(url)
    if factory is not None:
        return factory
    with _lock:
        factory = _sessionmakers.get(url)
        if factory is None:
            factory = sessionmaker(
                bind=get_engine(),
                autoflush=False,
                expire_on_commit=False,
                future=True,
            )
            _sessionmakers[url] = factory
        return factory


@contextmanager
def session_scope() -> Iterator[Session]:
    """事务边界：正常提交，异常回滚。"""
    session = get_sessionmaker()()
    try:
        yield session
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


def get_session() -> Iterator[Session]:
    """FastAPI 依赖：请求级会话。"""
    with session_scope() as session:
        yield session


def dispose_engines() -> None:
    """释放全部引擎（测试清场用）。"""
    with _lock:
        for engine in _engines.values():
            engine.dispose()
        _engines.clear()
        _sessionmakers.clear()
