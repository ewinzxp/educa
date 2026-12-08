"""角色矩阵 —— 8 个预置角色与「角色 → 权限点」的唯一事实源。

矩阵内容由 `docs/design/db/init_data.sql` 机械生成，与 PRD 附录 D.1 一致；
`tests/test_role_matrix.py` 会按附录 D.1 的区间表达逐角色重算，防止漂移。

`ROLE_CATEGORY_MAPPING` 表达的是人事职务到授权角色的预置映射（PRD 5.3、附录 D.3）。
两者刻意不合并成一张表：同一「教务」职务在两家机构可以有不同权限。
"""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass

from .permissions import Permission


@dataclass(frozen=True, slots=True)
class RoleDef:
    """角色定义，与 `sys_role` 一行对应。"""

    role_code: str
    role_name: str
    scope_type: str
    max_scope_type: str
    is_builtin: bool
    sort_no: int


SCOPE_RANK: dict[str, int] = {'self': 0, 'campus': 1, 'institution': 2, 'all': 3}

ROLE_DEFS: tuple[RoleDef, ...] = (
    RoleDef(role_code='student', role_name='学员', scope_type='self', max_scope_type='self', is_builtin=True, sort_no=1),
    RoleDef(role_code='teacher', role_name='讲师', scope_type='self', max_scope_type='campus', is_builtin=True, sort_no=2),
    RoleDef(role_code='academic', role_name='教务', scope_type='institution', max_scope_type='institution', is_builtin=True, sort_no=3),
    RoleDef(role_code='sales', role_name='销售', scope_type='campus', max_scope_type='campus', is_builtin=True, sort_no=4),
    RoleDef(role_code='service', role_name='客服', scope_type='campus', max_scope_type='institution', is_builtin=True, sort_no=5),
    RoleDef(role_code='operations', role_name='运营', scope_type='institution', max_scope_type='institution', is_builtin=True, sort_no=6),
    RoleDef(role_code='management', role_name='机构管理者', scope_type='institution', max_scope_type='institution', is_builtin=True, sort_no=7),
    RoleDef(role_code='platform_admin', role_name='平台超管', scope_type='all', max_scope_type='all', is_builtin=True, sort_no=8),
)

ROLE_BY_CODE: dict[str, RoleDef] = {role.role_code: role for role in ROLE_DEFS}

ROLE_PERMISSIONS: dict[str, frozenset[Permission]] = {
    # student：32 个权限点
    'student': frozenset(
        [
            Permission.USER_PROFILE_READ_SELF,
            Permission.USER_STUDENT_PROFILE_READ_SELF,
            Permission.USER_LEARNING_SUMMARY_READ_SELF,
            Permission.MARKETING_FAVORITE_READ_SELF,
            Permission.MARKETING_FAVORITE_WRITE_SELF,
            Permission.MARKETING_CONSULTATION_CREATE_SELF,
            Permission.MARKETING_CONSULTATION_READ_SELF,
            Permission.MARKETING_COUPON_READ,
            Permission.MARKETING_COUPON_RECEIVE_SELF,
            Permission.MARKETING_COUPON_READ_SELF,
            Permission.TRADE_CART_READ_SELF,
            Permission.TRADE_CART_WRITE_SELF,
            Permission.TRADE_ORDER_QUOTE_SELF,
            Permission.TRADE_ORDER_CREATE_SELF,
            Permission.TRADE_ORDER_READ_SELF,
            Permission.TRADE_ORDER_CANCEL_SELF,
            Permission.TRADE_PAYMENT_CREATE_SELF,
            Permission.TRADE_PAYMENT_READ_SELF,
            Permission.TRADE_PAYMENT_CLOSE_SELF,
            Permission.TRADE_REFUND_CREATE_SELF,
            Permission.TRADE_REFUND_READ_SELF,
            Permission.LEARNING_ENROLLMENT_READ_SELF,
            Permission.LEARNING_SESSION_READ_SELF,
            Permission.LEARNING_PROGRESS_READ_SELF,
            Permission.LEARNING_VIDEO_READ_SELF,
            Permission.LEARNING_VIDEO_HISTORY_SELF,
            Permission.LEARNING_HOMEWORK_READ_SELF,
            Permission.LEARNING_EXAM_READ_SELF,
            Permission.INTERACTION_REVIEW_CREATE_SELF,
            Permission.SERVICE_TICKET_CREATE_SELF,
            Permission.SERVICE_TICKET_READ_SELF,
            Permission.SERVICE_SURVEY_CREATE_SELF,
        ]
    ),
    # teacher：33 个权限点
    'teacher': frozenset(
        [
            Permission.USER_PROFILE_READ_SELF,
            Permission.USER_STUDENT_PROFILE_READ_SELF,
            Permission.USER_LEARNING_SUMMARY_READ_SELF,
            Permission.MARKETING_FAVORITE_READ_SELF,
            Permission.MARKETING_FAVORITE_WRITE_SELF,
            Permission.MARKETING_CONSULTATION_CREATE_SELF,
            Permission.MARKETING_CONSULTATION_READ_SELF,
            Permission.MARKETING_COUPON_READ,
            Permission.MARKETING_COUPON_RECEIVE_SELF,
            Permission.MARKETING_COUPON_READ_SELF,
            Permission.TRADE_CART_READ_SELF,
            Permission.TRADE_CART_WRITE_SELF,
            Permission.TRADE_ORDER_QUOTE_SELF,
            Permission.TRADE_ORDER_CREATE_SELF,
            Permission.TRADE_ORDER_READ_SELF,
            Permission.TRADE_ORDER_CANCEL_SELF,
            Permission.TRADE_PAYMENT_CREATE_SELF,
            Permission.TRADE_PAYMENT_READ_SELF,
            Permission.TRADE_PAYMENT_CLOSE_SELF,
            Permission.TRADE_REFUND_CREATE_SELF,
            Permission.TRADE_REFUND_READ_SELF,
            Permission.LEARNING_ENROLLMENT_READ_SELF,
            Permission.LEARNING_SESSION_READ_SELF,
            Permission.LEARNING_PROGRESS_READ_SELF,
            Permission.LEARNING_VIDEO_READ_SELF,
            Permission.LEARNING_VIDEO_HISTORY_SELF,
            Permission.LEARNING_HOMEWORK_READ_SELF,
            Permission.LEARNING_EXAM_READ_SELF,
            Permission.INTERACTION_REVIEW_CREATE_SELF,
            Permission.SERVICE_TICKET_CREATE_SELF,
            Permission.SERVICE_TICKET_READ_SELF,
            Permission.SERVICE_SURVEY_CREATE_SELF,
            Permission.USER_STUDENT_PROFILE_READ_SCOPE,
        ]
    ),
    # academic：35 个权限点
    'academic': frozenset(
        [
            Permission.USER_PROFILE_READ_SELF,
            Permission.USER_STUDENT_PROFILE_READ_SELF,
            Permission.USER_LEARNING_SUMMARY_READ_SELF,
            Permission.MARKETING_FAVORITE_READ_SELF,
            Permission.MARKETING_FAVORITE_WRITE_SELF,
            Permission.MARKETING_CONSULTATION_CREATE_SELF,
            Permission.MARKETING_CONSULTATION_READ_SELF,
            Permission.MARKETING_COUPON_READ,
            Permission.MARKETING_COUPON_RECEIVE_SELF,
            Permission.MARKETING_COUPON_READ_SELF,
            Permission.TRADE_CART_READ_SELF,
            Permission.TRADE_CART_WRITE_SELF,
            Permission.TRADE_ORDER_QUOTE_SELF,
            Permission.TRADE_ORDER_CREATE_SELF,
            Permission.TRADE_ORDER_READ_SELF,
            Permission.TRADE_ORDER_CANCEL_SELF,
            Permission.TRADE_PAYMENT_CREATE_SELF,
            Permission.TRADE_PAYMENT_READ_SELF,
            Permission.TRADE_PAYMENT_CLOSE_SELF,
            Permission.TRADE_REFUND_CREATE_SELF,
            Permission.TRADE_REFUND_READ_SELF,
            Permission.LEARNING_ENROLLMENT_READ_SELF,
            Permission.LEARNING_SESSION_READ_SELF,
            Permission.LEARNING_PROGRESS_READ_SELF,
            Permission.LEARNING_VIDEO_READ_SELF,
            Permission.LEARNING_VIDEO_HISTORY_SELF,
            Permission.LEARNING_HOMEWORK_READ_SELF,
            Permission.LEARNING_EXAM_READ_SELF,
            Permission.INTERACTION_REVIEW_CREATE_SELF,
            Permission.SERVICE_TICKET_CREATE_SELF,
            Permission.SERVICE_TICKET_READ_SELF,
            Permission.SERVICE_SURVEY_CREATE_SELF,
            Permission.SERVICE_TICKET_READ_SCOPE,
            Permission.SERVICE_TICKET_FOLLOW_WRITE,
            Permission.USER_STUDENT_PROFILE_READ_SCOPE,
        ]
    ),
    # sales：34 个权限点
    'sales': frozenset(
        [
            Permission.USER_PROFILE_READ_SELF,
            Permission.USER_STUDENT_PROFILE_READ_SELF,
            Permission.USER_LEARNING_SUMMARY_READ_SELF,
            Permission.MARKETING_FAVORITE_READ_SELF,
            Permission.MARKETING_FAVORITE_WRITE_SELF,
            Permission.MARKETING_CONSULTATION_CREATE_SELF,
            Permission.MARKETING_CONSULTATION_READ_SELF,
            Permission.MARKETING_COUPON_READ,
            Permission.MARKETING_COUPON_RECEIVE_SELF,
            Permission.MARKETING_COUPON_READ_SELF,
            Permission.TRADE_CART_READ_SELF,
            Permission.TRADE_CART_WRITE_SELF,
            Permission.TRADE_ORDER_QUOTE_SELF,
            Permission.TRADE_ORDER_CREATE_SELF,
            Permission.TRADE_ORDER_READ_SELF,
            Permission.TRADE_ORDER_CANCEL_SELF,
            Permission.TRADE_PAYMENT_CREATE_SELF,
            Permission.TRADE_PAYMENT_READ_SELF,
            Permission.TRADE_PAYMENT_CLOSE_SELF,
            Permission.TRADE_REFUND_CREATE_SELF,
            Permission.TRADE_REFUND_READ_SELF,
            Permission.LEARNING_ENROLLMENT_READ_SELF,
            Permission.LEARNING_SESSION_READ_SELF,
            Permission.LEARNING_PROGRESS_READ_SELF,
            Permission.LEARNING_VIDEO_READ_SELF,
            Permission.LEARNING_VIDEO_HISTORY_SELF,
            Permission.LEARNING_HOMEWORK_READ_SELF,
            Permission.LEARNING_EXAM_READ_SELF,
            Permission.INTERACTION_REVIEW_CREATE_SELF,
            Permission.SERVICE_TICKET_CREATE_SELF,
            Permission.SERVICE_TICKET_READ_SELF,
            Permission.SERVICE_SURVEY_CREATE_SELF,
            Permission.MARKETING_CONSULTATION_ASSIGN,
            Permission.USER_STUDENT_PROFILE_READ_SCOPE,
        ]
    ),
    # service：41 个权限点
    'service': frozenset(
        [
            Permission.USER_PROFILE_READ_SELF,
            Permission.USER_STUDENT_PROFILE_READ_SELF,
            Permission.USER_LEARNING_SUMMARY_READ_SELF,
            Permission.MARKETING_FAVORITE_READ_SELF,
            Permission.MARKETING_FAVORITE_WRITE_SELF,
            Permission.MARKETING_CONSULTATION_CREATE_SELF,
            Permission.MARKETING_CONSULTATION_READ_SELF,
            Permission.MARKETING_COUPON_READ,
            Permission.MARKETING_COUPON_RECEIVE_SELF,
            Permission.MARKETING_COUPON_READ_SELF,
            Permission.TRADE_CART_READ_SELF,
            Permission.TRADE_CART_WRITE_SELF,
            Permission.TRADE_ORDER_QUOTE_SELF,
            Permission.TRADE_ORDER_CREATE_SELF,
            Permission.TRADE_ORDER_READ_SELF,
            Permission.TRADE_ORDER_CANCEL_SELF,
            Permission.TRADE_PAYMENT_CREATE_SELF,
            Permission.TRADE_PAYMENT_READ_SELF,
            Permission.TRADE_PAYMENT_CLOSE_SELF,
            Permission.TRADE_REFUND_CREATE_SELF,
            Permission.TRADE_REFUND_READ_SELF,
            Permission.LEARNING_ENROLLMENT_READ_SELF,
            Permission.LEARNING_SESSION_READ_SELF,
            Permission.LEARNING_PROGRESS_READ_SELF,
            Permission.LEARNING_VIDEO_READ_SELF,
            Permission.LEARNING_VIDEO_HISTORY_SELF,
            Permission.LEARNING_HOMEWORK_READ_SELF,
            Permission.LEARNING_EXAM_READ_SELF,
            Permission.INTERACTION_REVIEW_CREATE_SELF,
            Permission.SERVICE_TICKET_CREATE_SELF,
            Permission.SERVICE_TICKET_READ_SELF,
            Permission.SERVICE_SURVEY_CREATE_SELF,
            Permission.SERVICE_TICKET_READ_SCOPE,
            Permission.SERVICE_TICKET_ASSIGN,
            Permission.SERVICE_TICKET_CLOSE,
            Permission.SERVICE_TICKET_FOLLOW_WRITE,
            Permission.TRADE_REFUND_READ_SCOPE,
            Permission.TRADE_REFUND_APPROVE,
            Permission.TRADE_REFUND_REJECT,
            Permission.MARKETING_CONSULTATION_ASSIGN,
            Permission.USER_STUDENT_PROFILE_READ_SCOPE,
        ]
    ),
    # operations：40 个权限点
    'operations': frozenset(
        [
            Permission.USER_PROFILE_READ_SELF,
            Permission.USER_STUDENT_PROFILE_READ_SELF,
            Permission.USER_LEARNING_SUMMARY_READ_SELF,
            Permission.MARKETING_FAVORITE_READ_SELF,
            Permission.MARKETING_FAVORITE_WRITE_SELF,
            Permission.MARKETING_CONSULTATION_CREATE_SELF,
            Permission.MARKETING_CONSULTATION_READ_SELF,
            Permission.MARKETING_COUPON_READ,
            Permission.MARKETING_COUPON_RECEIVE_SELF,
            Permission.MARKETING_COUPON_READ_SELF,
            Permission.TRADE_CART_READ_SELF,
            Permission.TRADE_CART_WRITE_SELF,
            Permission.TRADE_ORDER_QUOTE_SELF,
            Permission.TRADE_ORDER_CREATE_SELF,
            Permission.TRADE_ORDER_READ_SELF,
            Permission.TRADE_ORDER_CANCEL_SELF,
            Permission.TRADE_PAYMENT_CREATE_SELF,
            Permission.TRADE_PAYMENT_READ_SELF,
            Permission.TRADE_PAYMENT_CLOSE_SELF,
            Permission.TRADE_REFUND_CREATE_SELF,
            Permission.TRADE_REFUND_READ_SELF,
            Permission.LEARNING_ENROLLMENT_READ_SELF,
            Permission.LEARNING_SESSION_READ_SELF,
            Permission.LEARNING_PROGRESS_READ_SELF,
            Permission.LEARNING_VIDEO_READ_SELF,
            Permission.LEARNING_VIDEO_HISTORY_SELF,
            Permission.LEARNING_HOMEWORK_READ_SELF,
            Permission.LEARNING_EXAM_READ_SELF,
            Permission.INTERACTION_REVIEW_CREATE_SELF,
            Permission.SERVICE_TICKET_CREATE_SELF,
            Permission.SERVICE_TICKET_READ_SELF,
            Permission.SERVICE_SURVEY_CREATE_SELF,
            Permission.SERVICE_TICKET_READ_SCOPE,
            Permission.SERVICE_TICKET_ASSIGN,
            Permission.TRADE_REFUND_READ_SCOPE,
            Permission.TRADE_REFUND_PAYOUT,
            Permission.MARKETING_CONSULTATION_ASSIGN,
            Permission.USER_STUDENT_PROFILE_READ_SCOPE,
            Permission.SYSTEM_USER_READ,
            Permission.SYSTEM_PERMISSION_READ,
        ]
    ),
    # management：49 个权限点
    'management': frozenset(
        [
            Permission.USER_PROFILE_READ_SELF,
            Permission.USER_STUDENT_PROFILE_READ_SELF,
            Permission.USER_LEARNING_SUMMARY_READ_SELF,
            Permission.MARKETING_FAVORITE_READ_SELF,
            Permission.MARKETING_FAVORITE_WRITE_SELF,
            Permission.MARKETING_CONSULTATION_CREATE_SELF,
            Permission.MARKETING_CONSULTATION_READ_SELF,
            Permission.MARKETING_COUPON_READ,
            Permission.MARKETING_COUPON_RECEIVE_SELF,
            Permission.MARKETING_COUPON_READ_SELF,
            Permission.TRADE_CART_READ_SELF,
            Permission.TRADE_CART_WRITE_SELF,
            Permission.TRADE_ORDER_QUOTE_SELF,
            Permission.TRADE_ORDER_CREATE_SELF,
            Permission.TRADE_ORDER_READ_SELF,
            Permission.TRADE_ORDER_CANCEL_SELF,
            Permission.TRADE_PAYMENT_CREATE_SELF,
            Permission.TRADE_PAYMENT_READ_SELF,
            Permission.TRADE_PAYMENT_CLOSE_SELF,
            Permission.TRADE_REFUND_CREATE_SELF,
            Permission.TRADE_REFUND_READ_SELF,
            Permission.LEARNING_ENROLLMENT_READ_SELF,
            Permission.LEARNING_SESSION_READ_SELF,
            Permission.LEARNING_PROGRESS_READ_SELF,
            Permission.LEARNING_VIDEO_READ_SELF,
            Permission.LEARNING_VIDEO_HISTORY_SELF,
            Permission.LEARNING_HOMEWORK_READ_SELF,
            Permission.LEARNING_EXAM_READ_SELF,
            Permission.INTERACTION_REVIEW_CREATE_SELF,
            Permission.SERVICE_TICKET_CREATE_SELF,
            Permission.SERVICE_TICKET_READ_SELF,
            Permission.SERVICE_SURVEY_CREATE_SELF,
            Permission.SERVICE_TICKET_READ_SCOPE,
            Permission.SERVICE_TICKET_ASSIGN,
            Permission.SERVICE_TICKET_CLOSE,
            Permission.SERVICE_TICKET_FOLLOW_WRITE,
            Permission.TRADE_REFUND_READ_SCOPE,
            Permission.TRADE_REFUND_APPROVE,
            Permission.TRADE_REFUND_REJECT,
            Permission.TRADE_REFUND_PAYOUT,
            Permission.MARKETING_CONSULTATION_ASSIGN,
            Permission.USER_STUDENT_PROFILE_READ_SCOPE,
            Permission.SYSTEM_USER_CREATE,
            Permission.SYSTEM_USER_READ,
            Permission.SYSTEM_USER_UPDATE_STATUS,
            Permission.SYSTEM_USER_ASSIGN_ROLE,
            Permission.SYSTEM_ROLE_READ,
            Permission.SYSTEM_PERMISSION_READ,
            Permission.SYSTEM_AUDIT_LOG_READ,
        ]
    ),
    # platform_admin：54 个权限点
    'platform_admin': frozenset(
        [
            Permission.COURSE_SERIES_READ,
            Permission.COURSE_COHORT_READ,
            Permission.INTERACTION_REVIEW_READ,
            Permission.USER_PROFILE_READ_SELF,
            Permission.USER_STUDENT_PROFILE_READ_SELF,
            Permission.USER_LEARNING_SUMMARY_READ_SELF,
            Permission.MARKETING_FAVORITE_READ_SELF,
            Permission.MARKETING_FAVORITE_WRITE_SELF,
            Permission.MARKETING_CONSULTATION_CREATE_SELF,
            Permission.MARKETING_CONSULTATION_READ_SELF,
            Permission.MARKETING_COUPON_READ,
            Permission.MARKETING_COUPON_RECEIVE_SELF,
            Permission.MARKETING_COUPON_READ_SELF,
            Permission.TRADE_CART_READ_SELF,
            Permission.TRADE_CART_WRITE_SELF,
            Permission.TRADE_ORDER_QUOTE_SELF,
            Permission.TRADE_ORDER_CREATE_SELF,
            Permission.TRADE_ORDER_READ_SELF,
            Permission.TRADE_ORDER_CANCEL_SELF,
            Permission.TRADE_PAYMENT_CREATE_SELF,
            Permission.TRADE_PAYMENT_READ_SELF,
            Permission.TRADE_PAYMENT_CLOSE_SELF,
            Permission.TRADE_REFUND_CREATE_SELF,
            Permission.TRADE_REFUND_READ_SELF,
            Permission.LEARNING_ENROLLMENT_READ_SELF,
            Permission.LEARNING_SESSION_READ_SELF,
            Permission.LEARNING_PROGRESS_READ_SELF,
            Permission.LEARNING_VIDEO_READ_SELF,
            Permission.LEARNING_VIDEO_HISTORY_SELF,
            Permission.LEARNING_HOMEWORK_READ_SELF,
            Permission.LEARNING_EXAM_READ_SELF,
            Permission.INTERACTION_REVIEW_CREATE_SELF,
            Permission.SERVICE_TICKET_CREATE_SELF,
            Permission.SERVICE_TICKET_READ_SELF,
            Permission.SERVICE_SURVEY_CREATE_SELF,
            Permission.SERVICE_TICKET_READ_SCOPE,
            Permission.SERVICE_TICKET_ASSIGN,
            Permission.SERVICE_TICKET_CLOSE,
            Permission.SERVICE_TICKET_FOLLOW_WRITE,
            Permission.TRADE_REFUND_READ_SCOPE,
            Permission.TRADE_REFUND_APPROVE,
            Permission.TRADE_REFUND_REJECT,
            Permission.TRADE_REFUND_PAYOUT,
            Permission.MARKETING_CONSULTATION_ASSIGN,
            Permission.USER_STUDENT_PROFILE_READ_SCOPE,
            Permission.SYSTEM_USER_CREATE,
            Permission.SYSTEM_USER_READ,
            Permission.SYSTEM_USER_UPDATE_STATUS,
            Permission.SYSTEM_USER_ASSIGN_ROLE,
            Permission.SYSTEM_ROLE_READ,
            Permission.SYSTEM_ROLE_UPDATE_PERMISSIONS,
            Permission.SYSTEM_PERMISSION_READ,
            Permission.SYSTEM_ROLE_WRITE,
            Permission.SYSTEM_AUDIT_LOG_READ,
        ]
    ),
}

ROLE_CATEGORY_MAPPING: dict[str, str] = {
    'teacher': 'teacher',
    'academic': 'academic',
    'sales': 'sales',
    'operations': 'operations',
    'service': 'service',
    'management': 'management',
}


def effective_permissions(role_codes: Iterable[str]) -> frozenset[Permission]:
    """多角色取并集（PRD 5.9、FR-IAM-08）。未知角色编码忽略。"""
    merged: set[Permission] = set()
    for code in role_codes:
        merged |= ROLE_PERMISSIONS.get(code, frozenset())
    return frozenset(merged)


def max_scope_of(role_codes: Iterable[str]) -> str:
    """多角色可授予的最宽范围 = 各角色上限的**交集**（取最窄的那个上限）。

    `sales`（上限 campus）+ `service`（上限 institution）→ `campus`：
    给一个上限更窄的角色，不能顺带把上限放开（PRD 5.9）。
    """
    ceilings = [ROLE_BY_CODE[code].max_scope_type for code in role_codes if code in ROLE_BY_CODE]
    if not ceilings:
        return 'self'
    return min(ceilings, key=lambda item: SCOPE_RANK[item])


def default_scope_of(role_codes: Iterable[str]) -> str:
    """多角色的默认数据范围：取各角色默认档位中最宽的一个。"""
    defaults = [ROLE_BY_CODE[code].scope_type for code in role_codes if code in ROLE_BY_CODE]
    if not defaults:
        return 'self'
    return max(defaults, key=lambda item: SCOPE_RANK[item])

