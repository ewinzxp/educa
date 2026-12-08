"""运行期配置。

配置只从环境变量读，不读 `.env`：旧实现把数据库口令放在 `.env`，本工程的 MVP 用 SQLite，
没有口令需求；上线切 MySQL 时把 `EDU_DATABASE_URL` 直接指向 MySQL 即可，不需要改代码。

变量：
- `EDU_DATABASE_URL`：SQLAlchemy URL，缺省为仓库下 `var/edu.db` 的 SQLite 文件。
- `EDU_SQL_ECHO`：`1` 时打印 SQL（仅排障用，默认关闭）。
- `EDU_RBAC_CACHE_TTL`：权限上下文缓存 TTL 秒数，默认 60（鉴权执行引擎-plan Task 3）。
- `EDU_SKIP_STARTUP_CHECKS`：`1` 时跳过启动自检，仅用于本地排障；CI 与测试不得设置。
- `APP_PORT`：`python src/main.py` 的监听端口，默认 8001（避免与旧实现 8000 冲突）。
"""

from __future__ import annotations

import os
from pathlib import Path

SRC_DIR = Path(__file__).resolve().parent
REPO_DIR = SRC_DIR.parent

VAR_DIR = REPO_DIR / "var"
DEFAULT_DB_PATH = VAR_DIR / "edu.db"

SCHEMA_SCRIPT = REPO_DIR / "docs" / "design" / "db" / "script.sql"
SEED_SCRIPT = REPO_DIR / "docs" / "design" / "db" / "init_data.sql"

#: 「未撤销」哨兵值（权限数据模型-plan D2）。全库唯一写法，禁止在业务代码里另写字面量。
REVOKED_SENTINEL = "9999-12-31 23:59:59"

#: 无组织节点时 `scope_id` 的取值（权限数据模型-plan D3）。
NO_SCOPE_ID = 0

DEFAULT_CACHE_TTL_SECONDS = 60.0
CACHE_MAX_ENTRIES = 5000


def database_url() -> str:
    """返回当前生效的数据库 URL。

    每次调用都读环境变量，测试用 `monkeypatch.setenv` 切换库文件后无需重载模块。
    """
    url = os.getenv("EDU_DATABASE_URL")
    if url:
        return url
    return f"sqlite:///{DEFAULT_DB_PATH.as_posix()}"


def sql_echo() -> bool:
    return os.getenv("EDU_SQL_ECHO", "0") == "1"


def cache_ttl_seconds() -> float:
    raw = os.getenv("EDU_RBAC_CACHE_TTL")
    if raw is None or raw == "":
        return DEFAULT_CACHE_TTL_SECONDS
    try:
        return max(float(raw), 0.0)
    except ValueError:
        return DEFAULT_CACHE_TTL_SECONDS


def skip_startup_checks() -> bool:
    return os.getenv("EDU_SKIP_STARTUP_CHECKS", "0") == "1"


def app_port() -> int:
    try:
        return int(os.getenv("APP_PORT", "8001"))
    except ValueError:
        return 8001
