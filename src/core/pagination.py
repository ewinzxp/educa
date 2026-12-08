"""分页参数与夹逼规则（PRD 6.1）。

- `pageNo` 从 1 起，`pageSize` 默认 20；
- 服务端夹逼到 `[1, 100]`，但**响应回显的是请求原值**（Q-05），因此 `PageParams`
  同时保留 `raw_page_no` / `raw_page_size`，序列化时用原值、取偏移时才用夹逼值。
"""

from __future__ import annotations

from dataclasses import dataclass

from fastapi import Query

MIN_PAGE_SIZE = 1
MAX_PAGE_SIZE = 100


@dataclass(frozen=True)
class PageParams:
    page_no: int
    page_size: int

    @property
    def safe_page_no(self) -> int:
        return max(self.page_no, 1)

    @property
    def safe_page_size(self) -> int:
        return max(min(self.page_size, MAX_PAGE_SIZE), MIN_PAGE_SIZE)

    @property
    def offset(self) -> int:
        return (self.safe_page_no - 1) * self.safe_page_size

    @property
    def limit(self) -> int:
        return self.safe_page_size


def page_params(
    page_no: int = Query(1, alias="pageNo", description="页码，从 1 起"),
    page_size: int = Query(20, alias="pageSize", description="每页条数，服务端夹逼到 [1,100]"),
) -> PageParams:
    return PageParams(page_no=page_no, page_size=page_size)
