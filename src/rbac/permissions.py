"""权限点注册表 —— 全系统唯一权限码定义处（NFR-15）。

本文件由 `docs/design/db/init_data.sql` 机械生成，**不要手工增删成员**：
编号 `P001`~`P054` 一旦发布不复用、不重排（PRD 5.4）。新增权限点的顺序是
先改本文件的 `Permission` 与 `PERMISSION_INFO`，再由 `rbac/seed.py` 导入数据库；
数据库是投影，不是事实源。

标记位含义（PRD 5.4）：
- `anonymous`：可匿名调用，不查角色（P001~P003）
- `self`：强制追加 `user_id = 当前用户`（自助域）
- `scope`：受数据范围约束（作业域）
- `admin`：管理域，需留痕（P046~P054）
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum


class Permission(StrEnum):
    """54 个权限点；成员值即权限码。"""

    # P001 课程系列读取
    COURSE_SERIES_READ = 'course:series:read'
    # P002 班次读取
    COURSE_COHORT_READ = 'course:cohort:read'
    # P003 班次评价读取
    INTERACTION_REVIEW_READ = 'interaction:review:read'
    # P004 个人资料
    USER_PROFILE_READ_SELF = 'user:profile:read_self'
    # P005 学员档案
    USER_STUDENT_PROFILE_READ_SELF = 'user:student_profile:read_self'
    # P006 学习汇总
    USER_LEARNING_SUMMARY_READ_SELF = 'user:learning_summary:read_self'
    # P007 收藏列表
    MARKETING_FAVORITE_READ_SELF = 'marketing:favorite:read_self'
    # P008 收藏增删
    MARKETING_FAVORITE_WRITE_SELF = 'marketing:favorite:write_self'
    # P009 提交咨询
    MARKETING_CONSULTATION_CREATE_SELF = 'marketing:consultation:create_self'
    # P010 我的咨询
    MARKETING_CONSULTATION_READ_SELF = 'marketing:consultation:read_self'
    # P011 可领券列表
    MARKETING_COUPON_READ = 'marketing:coupon:read'
    # P012 领取优惠券
    MARKETING_COUPON_RECEIVE_SELF = 'marketing:coupon:receive_self'
    # P013 我的优惠券
    MARKETING_COUPON_READ_SELF = 'marketing:coupon:read_self'
    # P014 购物车查看
    TRADE_CART_READ_SELF = 'trade:cart:read_self'
    # P015 购物车增删
    TRADE_CART_WRITE_SELF = 'trade:cart:write_self'
    # P016 订单试算
    TRADE_ORDER_QUOTE_SELF = 'trade:order:quote_self'
    # P017 创建订单
    TRADE_ORDER_CREATE_SELF = 'trade:order:create_self'
    # P018 订单查看
    TRADE_ORDER_READ_SELF = 'trade:order:read_self'
    # P019 取消订单
    TRADE_ORDER_CANCEL_SELF = 'trade:order:cancel_self'
    # P020 创建支付
    TRADE_PAYMENT_CREATE_SELF = 'trade:payment:create_self'
    # P021 支付查看
    TRADE_PAYMENT_READ_SELF = 'trade:payment:read_self'
    # P022 关闭支付
    TRADE_PAYMENT_CLOSE_SELF = 'trade:payment:close_self'
    # P023 申请退款
    TRADE_REFUND_CREATE_SELF = 'trade:refund:create_self'
    # P024 退款查看
    TRADE_REFUND_READ_SELF = 'trade:refund:read_self'
    # P025 我的班次
    LEARNING_ENROLLMENT_READ_SELF = 'learning:enrollment:read_self'
    # P026 课次查看
    LEARNING_SESSION_READ_SELF = 'learning:session:read_self'
    # P027 学习进度
    LEARNING_PROGRESS_READ_SELF = 'learning:progress:read_self'
    # P028 视频与章节
    LEARNING_VIDEO_READ_SELF = 'learning:video:read_self'
    # P029 播放记录
    LEARNING_VIDEO_HISTORY_SELF = 'learning:video:history_self'
    # P030 作业查看
    LEARNING_HOMEWORK_READ_SELF = 'learning:homework:read_self'
    # P031 考试查看
    LEARNING_EXAM_READ_SELF = 'learning:exam:read_self'
    # P032 提交评价
    INTERACTION_REVIEW_CREATE_SELF = 'interaction:review:create_self'
    # P033 创建工单
    SERVICE_TICKET_CREATE_SELF = 'service:ticket:create_self'
    # P034 我的工单
    SERVICE_TICKET_READ_SELF = 'service:ticket:read_self'
    # P035 提交满意度
    SERVICE_SURVEY_CREATE_SELF = 'service:survey:create_self'
    # P036 范围内工单查看
    SERVICE_TICKET_READ_SCOPE = 'service:ticket:read_scope'
    # P037 工单指派
    SERVICE_TICKET_ASSIGN = 'service:ticket:assign'
    # P038 工单结案
    SERVICE_TICKET_CLOSE = 'service:ticket:close'
    # P039 追加跟进记录
    SERVICE_TICKET_FOLLOW_WRITE = 'service:ticket:follow:write'
    # P040 范围内退款查看
    TRADE_REFUND_READ_SCOPE = 'trade:refund:read_scope'
    # P041 退款审批通过
    TRADE_REFUND_APPROVE = 'trade:refund:approve'
    # P042 退款驳回
    TRADE_REFUND_REJECT = 'trade:refund:reject'
    # P043 退款打款确认
    TRADE_REFUND_PAYOUT = 'trade:refund:payout'
    # P044 咨询分配改派
    MARKETING_CONSULTATION_ASSIGN = 'marketing:consultation:assign'
    # P045 范围内学员档案查看
    USER_STUDENT_PROFILE_READ_SCOPE = 'user:student_profile:read_scope'
    # P046 创建用户
    SYSTEM_USER_CREATE = 'system:user:create'
    # P047 查看用户
    SYSTEM_USER_READ = 'system:user:read'
    # P048 启用停用用户
    SYSTEM_USER_UPDATE_STATUS = 'system:user:update_status'
    # P049 授予撤销角色
    SYSTEM_USER_ASSIGN_ROLE = 'system:user:assign_role'
    # P050 查看角色
    SYSTEM_ROLE_READ = 'system:role:read'
    # P051 配置角色权限
    SYSTEM_ROLE_UPDATE_PERMISSIONS = 'system:role:update_permissions'
    # P052 查看权限点
    SYSTEM_PERMISSION_READ = 'system:permission:read'
    # P053 创建修改角色
    SYSTEM_ROLE_WRITE = 'system:role:write'
    # P054 查看鉴权审计
    SYSTEM_AUDIT_LOG_READ = 'system:audit_log:read'


PERMISSION_ORDER: tuple[Permission, ...] = (
    Permission.COURSE_SERIES_READ,  # P001
    Permission.COURSE_COHORT_READ,  # P002
    Permission.INTERACTION_REVIEW_READ,  # P003
    Permission.USER_PROFILE_READ_SELF,  # P004
    Permission.USER_STUDENT_PROFILE_READ_SELF,  # P005
    Permission.USER_LEARNING_SUMMARY_READ_SELF,  # P006
    Permission.MARKETING_FAVORITE_READ_SELF,  # P007
    Permission.MARKETING_FAVORITE_WRITE_SELF,  # P008
    Permission.MARKETING_CONSULTATION_CREATE_SELF,  # P009
    Permission.MARKETING_CONSULTATION_READ_SELF,  # P010
    Permission.MARKETING_COUPON_READ,  # P011
    Permission.MARKETING_COUPON_RECEIVE_SELF,  # P012
    Permission.MARKETING_COUPON_READ_SELF,  # P013
    Permission.TRADE_CART_READ_SELF,  # P014
    Permission.TRADE_CART_WRITE_SELF,  # P015
    Permission.TRADE_ORDER_QUOTE_SELF,  # P016
    Permission.TRADE_ORDER_CREATE_SELF,  # P017
    Permission.TRADE_ORDER_READ_SELF,  # P018
    Permission.TRADE_ORDER_CANCEL_SELF,  # P019
    Permission.TRADE_PAYMENT_CREATE_SELF,  # P020
    Permission.TRADE_PAYMENT_READ_SELF,  # P021
    Permission.TRADE_PAYMENT_CLOSE_SELF,  # P022
    Permission.TRADE_REFUND_CREATE_SELF,  # P023
    Permission.TRADE_REFUND_READ_SELF,  # P024
    Permission.LEARNING_ENROLLMENT_READ_SELF,  # P025
    Permission.LEARNING_SESSION_READ_SELF,  # P026
    Permission.LEARNING_PROGRESS_READ_SELF,  # P027
    Permission.LEARNING_VIDEO_READ_SELF,  # P028
    Permission.LEARNING_VIDEO_HISTORY_SELF,  # P029
    Permission.LEARNING_HOMEWORK_READ_SELF,  # P030
    Permission.LEARNING_EXAM_READ_SELF,  # P031
    Permission.INTERACTION_REVIEW_CREATE_SELF,  # P032
    Permission.SERVICE_TICKET_CREATE_SELF,  # P033
    Permission.SERVICE_TICKET_READ_SELF,  # P034
    Permission.SERVICE_SURVEY_CREATE_SELF,  # P035
    Permission.SERVICE_TICKET_READ_SCOPE,  # P036
    Permission.SERVICE_TICKET_ASSIGN,  # P037
    Permission.SERVICE_TICKET_CLOSE,  # P038
    Permission.SERVICE_TICKET_FOLLOW_WRITE,  # P039
    Permission.TRADE_REFUND_READ_SCOPE,  # P040
    Permission.TRADE_REFUND_APPROVE,  # P041
    Permission.TRADE_REFUND_REJECT,  # P042
    Permission.TRADE_REFUND_PAYOUT,  # P043
    Permission.MARKETING_CONSULTATION_ASSIGN,  # P044
    Permission.USER_STUDENT_PROFILE_READ_SCOPE,  # P045
    Permission.SYSTEM_USER_CREATE,  # P046
    Permission.SYSTEM_USER_READ,  # P047
    Permission.SYSTEM_USER_UPDATE_STATUS,  # P048
    Permission.SYSTEM_USER_ASSIGN_ROLE,  # P049
    Permission.SYSTEM_ROLE_READ,  # P050
    Permission.SYSTEM_ROLE_UPDATE_PERMISSIONS,  # P051
    Permission.SYSTEM_PERMISSION_READ,  # P052
    Permission.SYSTEM_ROLE_WRITE,  # P053
    Permission.SYSTEM_AUDIT_LOG_READ,  # P054
)


@dataclass(frozen=True, slots=True)
class PermissionInfo:
    """权限点的静态元数据（与 `sys_permission` 一行对应）。"""

    permission_no: str
    permission_code: str
    permission_name: str
    domain: str
    resource: str
    action: str
    flags: frozenset[str]


def _info(
    permission: Permission,
    no: str,
    name: str,
    domain: str,
    resource: str,
    action: str,
    flags: tuple[str, ...],
) -> tuple[Permission, PermissionInfo]:
    return permission, PermissionInfo(
        permission_no=no,
        permission_code=permission.value,
        permission_name=name,
        domain=domain,
        resource=resource,
        action=action,
        flags=frozenset(flags),
    )


PERMISSION_INFO: dict[Permission, PermissionInfo] = dict(
    [
        _info(
            Permission.COURSE_SERIES_READ,
            'P001',
            '课程系列读取',
            'course',
            'series',
            'read',
            ('anonymous',),
        ),
        _info(
            Permission.COURSE_COHORT_READ,
            'P002',
            '班次读取',
            'course',
            'cohort',
            'read',
            ('anonymous',),
        ),
        _info(
            Permission.INTERACTION_REVIEW_READ,
            'P003',
            '班次评价读取',
            'interaction',
            'review',
            'read',
            ('anonymous',),
        ),
        _info(
            Permission.USER_PROFILE_READ_SELF,
            'P004',
            '个人资料',
            'user',
            'profile',
            'read_self',
            ('self',),
        ),
        _info(
            Permission.USER_STUDENT_PROFILE_READ_SELF,
            'P005',
            '学员档案',
            'user',
            'student_profile',
            'read_self',
            ('self',),
        ),
        _info(
            Permission.USER_LEARNING_SUMMARY_READ_SELF,
            'P006',
            '学习汇总',
            'user',
            'learning_summary',
            'read_self',
            ('self',),
        ),
        _info(
            Permission.MARKETING_FAVORITE_READ_SELF,
            'P007',
            '收藏列表',
            'marketing',
            'favorite',
            'read_self',
            ('self',),
        ),
        _info(
            Permission.MARKETING_FAVORITE_WRITE_SELF,
            'P008',
            '收藏增删',
            'marketing',
            'favorite',
            'write_self',
            ('self',),
        ),
        _info(
            Permission.MARKETING_CONSULTATION_CREATE_SELF,
            'P009',
            '提交咨询',
            'marketing',
            'consultation',
            'create_self',
            ('self',),
        ),
        _info(
            Permission.MARKETING_CONSULTATION_READ_SELF,
            'P010',
            '我的咨询',
            'marketing',
            'consultation',
            'read_self',
            ('self',),
        ),
        _info(
            Permission.MARKETING_COUPON_READ,
            'P011',
            '可领券列表',
            'marketing',
            'coupon',
            'read',
            (),
        ),
        _info(
            Permission.MARKETING_COUPON_RECEIVE_SELF,
            'P012',
            '领取优惠券',
            'marketing',
            'coupon',
            'receive_self',
            ('self',),
        ),
        _info(
            Permission.MARKETING_COUPON_READ_SELF,
            'P013',
            '我的优惠券',
            'marketing',
            'coupon',
            'read_self',
            ('self',),
        ),
        _info(
            Permission.TRADE_CART_READ_SELF,
            'P014',
            '购物车查看',
            'trade',
            'cart',
            'read_self',
            ('self',),
        ),
        _info(
            Permission.TRADE_CART_WRITE_SELF,
            'P015',
            '购物车增删',
            'trade',
            'cart',
            'write_self',
            ('self',),
        ),
        _info(
            Permission.TRADE_ORDER_QUOTE_SELF,
            'P016',
            '订单试算',
            'trade',
            'order',
            'quote_self',
            ('self',),
        ),
        _info(
            Permission.TRADE_ORDER_CREATE_SELF,
            'P017',
            '创建订单',
            'trade',
            'order',
            'create_self',
            ('self',),
        ),
        _info(
            Permission.TRADE_ORDER_READ_SELF,
            'P018',
            '订单查看',
            'trade',
            'order',
            'read_self',
            ('self',),
        ),
        _info(
            Permission.TRADE_ORDER_CANCEL_SELF,
            'P019',
            '取消订单',
            'trade',
            'order',
            'cancel_self',
            ('self',),
        ),
        _info(
            Permission.TRADE_PAYMENT_CREATE_SELF,
            'P020',
            '创建支付',
            'trade',
            'payment',
            'create_self',
            ('self',),
        ),
        _info(
            Permission.TRADE_PAYMENT_READ_SELF,
            'P021',
            '支付查看',
            'trade',
            'payment',
            'read_self',
            ('self',),
        ),
        _info(
            Permission.TRADE_PAYMENT_CLOSE_SELF,
            'P022',
            '关闭支付',
            'trade',
            'payment',
            'close_self',
            ('self',),
        ),
        _info(
            Permission.TRADE_REFUND_CREATE_SELF,
            'P023',
            '申请退款',
            'trade',
            'refund',
            'create_self',
            ('self',),
        ),
        _info(
            Permission.TRADE_REFUND_READ_SELF,
            'P024',
            '退款查看',
            'trade',
            'refund',
            'read_self',
            ('self',),
        ),
        _info(
            Permission.LEARNING_ENROLLMENT_READ_SELF,
            'P025',
            '我的班次',
            'learning',
            'enrollment',
            'read_self',
            ('self',),
        ),
        _info(
            Permission.LEARNING_SESSION_READ_SELF,
            'P026',
            '课次查看',
            'learning',
            'session',
            'read_self',
            ('self',),
        ),
        _info(
            Permission.LEARNING_PROGRESS_READ_SELF,
            'P027',
            '学习进度',
            'learning',
            'progress',
            'read_self',
            ('self',),
        ),
        _info(
            Permission.LEARNING_VIDEO_READ_SELF,
            'P028',
            '视频与章节',
            'learning',
            'video',
            'read_self',
            ('self',),
        ),
        _info(
            Permission.LEARNING_VIDEO_HISTORY_SELF,
            'P029',
            '播放记录',
            'learning',
            'video',
            'history_self',
            ('self',),
        ),
        _info(
            Permission.LEARNING_HOMEWORK_READ_SELF,
            'P030',
            '作业查看',
            'learning',
            'homework',
            'read_self',
            ('self',),
        ),
        _info(
            Permission.LEARNING_EXAM_READ_SELF,
            'P031',
            '考试查看',
            'learning',
            'exam',
            'read_self',
            ('self',),
        ),
        _info(
            Permission.INTERACTION_REVIEW_CREATE_SELF,
            'P032',
            '提交评价',
            'interaction',
            'review',
            'create_self',
            ('self',),
        ),
        _info(
            Permission.SERVICE_TICKET_CREATE_SELF,
            'P033',
            '创建工单',
            'service',
            'ticket',
            'create_self',
            ('self',),
        ),
        _info(
            Permission.SERVICE_TICKET_READ_SELF,
            'P034',
            '我的工单',
            'service',
            'ticket',
            'read_self',
            ('self',),
        ),
        _info(
            Permission.SERVICE_SURVEY_CREATE_SELF,
            'P035',
            '提交满意度',
            'service',
            'survey',
            'create_self',
            ('self',),
        ),
        _info(
            Permission.SERVICE_TICKET_READ_SCOPE,
            'P036',
            '范围内工单查看',
            'service',
            'ticket',
            'read_scope',
            ('scope',),
        ),
        _info(
            Permission.SERVICE_TICKET_ASSIGN,
            'P037',
            '工单指派',
            'service',
            'ticket',
            'assign',
            (),
        ),
        _info(
            Permission.SERVICE_TICKET_CLOSE,
            'P038',
            '工单结案',
            'service',
            'ticket',
            'close',
            (),
        ),
        _info(
            Permission.SERVICE_TICKET_FOLLOW_WRITE,
            'P039',
            '追加跟进记录',
            'service',
            'ticket:follow',
            'write',
            (),
        ),
        _info(
            Permission.TRADE_REFUND_READ_SCOPE,
            'P040',
            '范围内退款查看',
            'trade',
            'refund',
            'read_scope',
            ('scope',),
        ),
        _info(
            Permission.TRADE_REFUND_APPROVE,
            'P041',
            '退款审批通过',
            'trade',
            'refund',
            'approve',
            (),
        ),
        _info(
            Permission.TRADE_REFUND_REJECT,
            'P042',
            '退款驳回',
            'trade',
            'refund',
            'reject',
            (),
        ),
        _info(
            Permission.TRADE_REFUND_PAYOUT,
            'P043',
            '退款打款确认',
            'trade',
            'refund',
            'payout',
            (),
        ),
        _info(
            Permission.MARKETING_CONSULTATION_ASSIGN,
            'P044',
            '咨询分配改派',
            'marketing',
            'consultation',
            'assign',
            (),
        ),
        _info(
            Permission.USER_STUDENT_PROFILE_READ_SCOPE,
            'P045',
            '范围内学员档案查看',
            'user',
            'student_profile',
            'read_scope',
            ('scope',),
        ),
        _info(
            Permission.SYSTEM_USER_CREATE,
            'P046',
            '创建用户',
            'system',
            'user',
            'create',
            ('admin',),
        ),
        _info(
            Permission.SYSTEM_USER_READ,
            'P047',
            '查看用户',
            'system',
            'user',
            'read',
            ('admin',),
        ),
        _info(
            Permission.SYSTEM_USER_UPDATE_STATUS,
            'P048',
            '启用停用用户',
            'system',
            'user',
            'update_status',
            ('admin',),
        ),
        _info(
            Permission.SYSTEM_USER_ASSIGN_ROLE,
            'P049',
            '授予撤销角色',
            'system',
            'user',
            'assign_role',
            ('admin',),
        ),
        _info(
            Permission.SYSTEM_ROLE_READ,
            'P050',
            '查看角色',
            'system',
            'role',
            'read',
            ('admin',),
        ),
        _info(
            Permission.SYSTEM_ROLE_UPDATE_PERMISSIONS,
            'P051',
            '配置角色权限',
            'system',
            'role',
            'update_permissions',
            ('admin',),
        ),
        _info(
            Permission.SYSTEM_PERMISSION_READ,
            'P052',
            '查看权限点',
            'system',
            'permission',
            'read',
            ('admin',),
        ),
        _info(
            Permission.SYSTEM_ROLE_WRITE,
            'P053',
            '创建修改角色',
            'system',
            'role',
            'write',
            ('admin',),
        ),
        _info(
            Permission.SYSTEM_AUDIT_LOG_READ,
            'P054',
            '查看鉴权审计',
            'system',
            'audit_log',
            'read',
            ('admin',),
        ),
    ]
)


FLAGS: dict[Permission, frozenset[str]] = {
    permission: info.flags for permission, info in PERMISSION_INFO.items()
}

ANONYMOUS_PERMISSIONS: frozenset[Permission] = frozenset(
    p for p, f in FLAGS.items() if "anonymous" in f
)
SELF_PERMISSIONS: frozenset[Permission] = frozenset(
    p for p, f in FLAGS.items() if "self" in f
)
SCOPE_PERMISSIONS: frozenset[Permission] = frozenset(
    p for p, f in FLAGS.items() if "scope" in f
)
ADMIN_PERMISSIONS: frozenset[Permission] = frozenset(
    p for p, f in FLAGS.items() if "admin" in f
)

_NO_BY_PERMISSION: dict[Permission, str] = {
    permission: info.permission_no for permission, info in PERMISSION_INFO.items()
}
_BY_NO: dict[str, Permission] = {
    info.permission_no: permission for permission, info in PERMISSION_INFO.items()
}
_BY_CODE: dict[str, Permission] = {permission.value: permission for permission in Permission}


def permission_no(permission: Permission) -> str:
    """返回 `P001` 形式的编号。"""
    return _NO_BY_PERMISSION[permission]


def permission_by_no(no: str) -> Permission | None:
    return _BY_NO.get(no)


def permission_by_code(code: str) -> Permission | None:
    """权限码 → 枚举。未知编码返回 None（由调用方决定报错还是忽略）。"""
    return _BY_CODE.get(code)

