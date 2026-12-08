"""RBAC 模块读写的 12 张表的 ORM 映射。

刻意只映射本模块用到的列，不追求覆盖 71 张表：`script.sql` 才是表结构的事实源，
ORM 只负责让查询不拼字符串。若本模块将来要多读一列，在这里补一行即可，不会与
DDL 产生第二次定义。

时间列统一映射为 `String`（见 `core/timeutil` 的说明）：SQLite 下是 TEXT，MySQL
下是 DATETIME，驱动会按字符串读写，格式始终是 `YYYY-MM-DD HH:mm:ss`。
"""

from __future__ import annotations

from sqlalchemy import Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base


class SysUser(Base):
    __tablename__ = "sys_user"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    nickname: Mapped[str] = mapped_column(String, nullable=False)
    real_name: Mapped[str | None] = mapped_column(String)
    mobile: Mapped[str | None] = mapped_column(String)
    email: Mapped[str | None] = mapped_column(String)
    gender: Mapped[str | None] = mapped_column(String)
    yn: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    created_at: Mapped[str] = mapped_column(String, nullable=False)
    updated_at: Mapped[str] = mapped_column(String, nullable=False)


class OrgInstitution(Base):
    __tablename__ = "org_institution"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    institution_code: Mapped[str] = mapped_column(String, nullable=False)
    institution_name: Mapped[str] = mapped_column(String, nullable=False)
    institution_type: Mapped[str] = mapped_column(String, nullable=False)
    yn: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    created_at: Mapped[str] = mapped_column(String, nullable=False)
    updated_at: Mapped[str] = mapped_column(String, nullable=False)


class OrgCampus(Base):
    __tablename__ = "org_campus"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    institution_id: Mapped[int] = mapped_column(Integer, nullable=False)
    campus_code: Mapped[str] = mapped_column(String, nullable=False)
    campus_name: Mapped[str] = mapped_column(String, nullable=False)
    yn: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    created_at: Mapped[str] = mapped_column(String, nullable=False)
    updated_at: Mapped[str] = mapped_column(String, nullable=False)


class OrgDepartment(Base):
    __tablename__ = "org_department"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    institution_id: Mapped[int] = mapped_column(Integer, nullable=False)
    campus_id: Mapped[int | None] = mapped_column(Integer)
    parent_id: Mapped[int | None] = mapped_column(Integer)
    dept_code: Mapped[str] = mapped_column(String, nullable=False)
    dept_name: Mapped[str] = mapped_column(String, nullable=False)
    yn: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    created_at: Mapped[str] = mapped_column(String, nullable=False)
    updated_at: Mapped[str] = mapped_column(String, nullable=False)


class OrgStaffRole(Base):
    __tablename__ = "org_staff_role"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    institution_id: Mapped[int] = mapped_column(Integer, nullable=False)
    role_code: Mapped[str] = mapped_column(String, nullable=False)
    role_name: Mapped[str] = mapped_column(String, nullable=False)
    role_category: Mapped[str] = mapped_column(String, nullable=False)
    sort_no: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    yn: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    created_at: Mapped[str] = mapped_column(String, nullable=False)
    updated_at: Mapped[str] = mapped_column(String, nullable=False)


class StaffProfile(Base):
    __tablename__ = "staff_profile"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(Integer, nullable=False)
    institution_id: Mapped[int] = mapped_column(Integer, nullable=False)
    campus_id: Mapped[int | None] = mapped_column(Integer)
    dept_id: Mapped[int | None] = mapped_column(Integer)
    staff_no: Mapped[str] = mapped_column(String, nullable=False)
    staff_role_id: Mapped[int] = mapped_column(Integer, nullable=False)
    yn: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    created_at: Mapped[str] = mapped_column(String, nullable=False)
    updated_at: Mapped[str] = mapped_column(String, nullable=False)


class StudentProfile(Base):
    __tablename__ = "student_profile"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(Integer, nullable=False)
    learner_identity_id: Mapped[int] = mapped_column(Integer, nullable=False)
    learning_goal_id: Mapped[int] = mapped_column(Integer, nullable=False)
    yn: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    created_at: Mapped[str] = mapped_column(String, nullable=False)
    updated_at: Mapped[str] = mapped_column(String, nullable=False)


class SysRole(Base):
    __tablename__ = "sys_role"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    role_code: Mapped[str] = mapped_column(String, nullable=False)
    role_name: Mapped[str] = mapped_column(String, nullable=False)
    scope_type: Mapped[str] = mapped_column(String, nullable=False)
    max_scope_type: Mapped[str] = mapped_column(String, nullable=False)
    is_builtin: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    sort_no: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    remark: Mapped[str | None] = mapped_column(String)
    yn: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    created_at: Mapped[str] = mapped_column(String, nullable=False)
    updated_at: Mapped[str] = mapped_column(String, nullable=False)


class SysPermission(Base):
    __tablename__ = "sys_permission"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    permission_no: Mapped[str] = mapped_column(String, nullable=False)
    permission_code: Mapped[str] = mapped_column(String, nullable=False)
    permission_name: Mapped[str] = mapped_column(String, nullable=False)
    domain: Mapped[str] = mapped_column(String, nullable=False)
    resource: Mapped[str] = mapped_column(String, nullable=False)
    action: Mapped[str] = mapped_column(String, nullable=False)
    flag_anonymous: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    flag_self: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    flag_scope: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    flag_admin: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    is_builtin: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    sort_no: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    yn: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    created_at: Mapped[str] = mapped_column(String, nullable=False)
    updated_at: Mapped[str] = mapped_column(String, nullable=False)


class SysRolePermission(Base):
    __tablename__ = "sys_role_permission"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    role_id: Mapped[int] = mapped_column(Integer, nullable=False)
    permission_id: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[str] = mapped_column(String, nullable=False)


class SysUserRole(Base):
    __tablename__ = "sys_user_role"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(Integer, nullable=False)
    role_id: Mapped[int] = mapped_column(Integer, nullable=False)
    scope_type: Mapped[str] = mapped_column(String, nullable=False)
    scope_id: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    granted_by: Mapped[int | None] = mapped_column(Integer)
    granted_at: Mapped[str] = mapped_column(String, nullable=False)
    revoked_at: Mapped[str] = mapped_column(String, nullable=False)
    revoke_reason: Mapped[str | None] = mapped_column(String)
    created_at: Mapped[str] = mapped_column(String, nullable=False)
    updated_at: Mapped[str] = mapped_column(String, nullable=False)


class SysAuthAuditLog(Base):
    """鉴权审计，只追加，无 `yn`（PRD 7.1）。"""

    __tablename__ = "sys_auth_audit_log"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int | None] = mapped_column(Integer)
    institution_id: Mapped[int | None] = mapped_column(Integer)
    request_id: Mapped[str | None] = mapped_column(String)
    http_method: Mapped[str] = mapped_column(String, nullable=False)
    path_template: Mapped[str] = mapped_column(String, nullable=False)
    required_permission: Mapped[str | None] = mapped_column(String)
    result: Mapped[str] = mapped_column(String, nullable=False)
    deny_type: Mapped[str | None] = mapped_column(String)
    detail: Mapped[str | None] = mapped_column(String)
    client_ip: Mapped[str | None] = mapped_column(String)
    created_at: Mapped[str] = mapped_column(String, nullable=False)
