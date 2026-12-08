"""请求体与查询参数的 Pydantic 模型。

只用于**入参**校验；出参用显式 dict（`serializers.py`）序列化。理由：出参契约是
PRD 6.3 的 camelCase 字段清单，用 Pydantic 的 alias 生成器再转一次只会多一层容易
漂移的映射，不如把字段名写在一处可读的地方。
"""

from __future__ import annotations

from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

NonEmptyStr = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
ScopeType = Annotated[
    str,
    StringConstraints(pattern=r"^(self|campus|institution|all)$"),
]
MobileStr = Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^[0-9+\- ]{6,20}$")]


class _CamelModel(BaseModel):
    model_config = ConfigDict(populate_by_name=True, extra="forbid")


class RoleCreateIn(_CamelModel):
    role_code: NonEmptyStr = Field(alias="roleCode", max_length=64)
    role_name: NonEmptyStr = Field(alias="roleName", max_length=64)
    scope_type: ScopeType = Field(alias="scopeType")
    max_scope_type: ScopeType | None = Field(default=None, alias="maxScopeType")
    remark: str | None = Field(default=None, max_length=255)


class RoleUpdateIn(_CamelModel):
    role_name: NonEmptyStr | None = Field(default=None, alias="roleName", max_length=64)
    scope_type: ScopeType | None = Field(default=None, alias="scopeType")
    max_scope_type: ScopeType | None = Field(default=None, alias="maxScopeType")
    enabled: bool | None = None
    remark: str | None = Field(default=None, max_length=255)


class RolePermissionOverwriteIn(_CamelModel):
    permission_codes: list[str] = Field(default_factory=list, alias="permissionCodes")


class UserCreateIn(_CamelModel):
    nickname: NonEmptyStr = Field(max_length=64)
    mobile: MobileStr | None = None
    email: str | None = Field(default=None, max_length=128)
    real_name: str | None = Field(default=None, alias="realName", max_length=64)
    gender: str | None = Field(default=None, max_length=16)
    institution_id: int | None = Field(default=None, alias="institutionId", ge=1)
    campus_id: int | None = Field(default=None, alias="campusId", ge=1)

    @model_validator(mode="after")
    def _contact_required(self) -> UserCreateIn:
        if not self.mobile and not self.email:
            raise ValueError("手机号与邮箱至少提供一项")
        return self


class UserStatusIn(_CamelModel):
    enabled: bool
    reason: str | None = Field(default=None, max_length=255)


class GrantCreateIn(_CamelModel):
    role_code: NonEmptyStr = Field(alias="roleCode", max_length=64)
    scope_type: ScopeType | None = Field(default=None, alias="scopeType")
    scope_id: int | None = Field(default=None, alias="scopeId", ge=0)
