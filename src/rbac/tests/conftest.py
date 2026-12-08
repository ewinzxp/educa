"""测试夹具。

隔离策略：**每个测试一份独立的数据库文件**。

`init_data.sql` 自带 10 个演示账号与 318 条绑定，测试直接复用它们，不另造数据——
这样「测试用的角色矩阵」与「生产用的角色矩阵」不可能漂移。写操作（建角色、授角色、
撤销）会污染库，因此不能共享一个库；用「事务回滚」又要求全部查询走同一个 Session，
与 FastAPI 的请求级会话冲突。文件级复制最笨也最可靠：模板库只建一次，每个用例拷一份。
"""

from __future__ import annotations

import shutil
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from rbac.tests.helpers import (
    ADMIN_USER_ID,
    INSTITUTION_1,
    MANAGER_USER_ID,
    ROLELESS_USER_ID,
    SERVICE_USER_ID,
    STUDENT_USER_ID,
    headers,
)


@pytest.fixture(scope="session")
def template_db(tmp_path_factory: pytest.TempPathFactory) -> Path:
    from db.bootstrap import bootstrap

    path = tmp_path_factory.mktemp("template") / "edu-template.db"
    bootstrap(path, reset=True)
    return path


@pytest.fixture()
def db_path(tmp_path: Path, template_db: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[Path]:
    from db import session as db_session
    from rbac import authz

    target = tmp_path / "edu.db"
    shutil.copyfile(template_db, target)
    monkeypatch.setenv("EDU_DATABASE_URL", f"sqlite:///{target.as_posix()}")
    authz.clear_cache()
    db_session.dispose_engines()
    yield target
    authz.clear_cache()
    db_session.dispose_engines()


@pytest.fixture()
def db(db_path: Path) -> Iterator[Session]:
    from db.session import session_scope

    with session_scope() as session:
        yield session


@pytest.fixture()
def client(db_path: Path) -> Iterator[TestClient]:
    from main import app

    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture()
def admin_headers() -> dict[str, str]:
    return headers(ADMIN_USER_ID)


@pytest.fixture()
def manager_headers() -> dict[str, str]:
    return headers(MANAGER_USER_ID, INSTITUTION_1)


@pytest.fixture()
def service_headers() -> dict[str, str]:
    return headers(SERVICE_USER_ID)


@pytest.fixture()
def student_headers() -> dict[str, str]:
    return headers(STUDENT_USER_ID)


@pytest.fixture()
def roleless_headers() -> dict[str, str]:
    return headers(ROLELESS_USER_ID)


@pytest.fixture()
def sql_counter():
    """统计某段代码执行的 SQL 语句数（验证「一次解析一次查询」）。"""
    from sqlalchemy import event

    from db.session import get_engine

    engine = get_engine()
    statements: list[str] = []

    def _before(_conn, _cursor, statement, _params, _context, _executemany):  # type: ignore[no-untyped-def]
        statements.append(statement)

    event.listen(engine, "before_cursor_execute", _before)
    try:
        yield statements
    finally:
        event.remove(engine, "before_cursor_execute", _before)
