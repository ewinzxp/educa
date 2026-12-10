/**
 * 「我的账户」（需求 2.1 学员 / 通用账号页）。
 *
 * 为什么不是「我的权限」：
 *   权限点是**治理侧**的东西——谁能不能看哪个菜单、调哪个接口。学员只有 self 域，
 *   把 54 格权限刻度摆给他看，等于把发动机舱盖掀给乘客：信息真实，但对他没有用，
 *   还容易被读成「我的账号只有 32 项权利，少了 22 项」。
 *
 * 学员打开这一页要办的事只有三件：看自己报了哪些课、办过哪些单、
 * 以及如何换账号 / 结束会话。员工账号同样能用这一页看自己。
 *
 * 这里不设「我的权限」入口——那一页已经整页删除（2026-12-10）。本人看自己
 * 的 54 格刻度没有可操作性：能做什么已由导航渲染、进不去的地方由 403 页
 * 就地说明缺哪个权限点；要对照矩阵的是管理员，那条路是「角色与权限」。
 */

import { useEffect, useReducer } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { PageHead, Section } from '@/components/layout/PageHead'
import { Badge, Button, KeyValue, Skeleton } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/Toast'
import { COHORTS, COURSES, ORDERS, PROGRESS, RUNTIME, watchRuntime } from '@/chat/data'
import type { Order } from '@/chat/types'
import { REFUND_STATUS, REFUND_TYPE, TICKET_STATUS, TICKET_TYPE, type Tone } from '@/pages/desk/labels'
import { scopeLabel } from '@/constants/roles'

const ORDER_STATUS: Record<Order['status'], { label: string; tone: Tone }> = {
  paid: { label: '已支付', tone: 'ok' },
  pending: { label: '待支付', tone: 'warn' },
  cancelled: { label: '已取消', tone: 'plain' },
  refunded: { label: '已退款', tone: 'info' },
}

/** RUNTIME 是可变单例：订阅它，别的页面写入后这里跟着刷新 */
function useRuntimeVersion() {
  const [, bump] = useReducer((n: number) => n + 1, 0)
  useEffect(() => watchRuntime(bump), [])
}

export function AccountPage({ standalone = false }: { standalone?: boolean }) {
  const { me, loading, signOut, isAdmin, isCaseWorker, canOps } = useAuth()
  useRuntimeVersion()
  const toast = useToast()

  if (loading) return <Skeleton rows={8} />
  if (!me) {
    return (
      <div className="border border-rule px-6 py-10 text-center">
        <p className="text-sm text-chalk-dim">尚未选择身份。</p>
        <Link to="/login" className="mt-3 inline-block">
          <Button variant="primary">选择身份</Button>
        </Link>
      </div>
    )
  }

  const staff = isAdmin || isCaseWorker || canOps
  const mine = ORDERS.filter((o) => o.ownerId === me.userId)
  const tickets = RUNTIME.tickets.filter((t) => t.studentId === me.userId)
  const refunds = RUNTIME.refunds.filter((r) => r.studentId === me.userId)

  const body = (
    <>
      <PageHead
        crumb="我的账户"
        title={`${me.nickname ?? `#${me.userId}`} 的账户`}
        lede={
          staff
            ? '账号信息、身份与登录方式。要改权限请走「角色与权限」，这一页只管账号本身。'
            : '你报了什么课、办过哪些单、怎么换账号，都在这一页。学员账号只看得到自己的数据。'
        }
        meta={
          <>
            <Badge tone="info">{me.roleNames.join(' / ') || '无角色'}</Badge>
            <Badge tone="plain">{scopeLabel(me.scopeType)}</Badge>
            <span className="tabular text-2xs text-chalk-faint">#{me.userId}</span>
          </>
        }
        actions={
          // 学员端顶栏已经有「回到对话 / 切换身份」，这里不再重复一遍
          standalone ? undefined : (
            <>
              <Link to="/chat">
                <Button>回到对话</Button>
              </Link>
              <Button variant="primary" onClick={signOut}>
                切换身份
              </Button>
            </>
          )
        }
      />

      <div className="grid grid-cols-1 gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className="flex flex-col gap-6">
          <Section title="账号">
            <div className="border-t border-rule pt-4">
              <KeyValue
                items={[
                  { k: '昵称', v: me.nickname ?? '—' },
                  { k: '用户 ID', v: <span className="tabular">#{me.userId}</span> },
                  { k: '机构', v: me.institutionName ?? '—' },
                  { k: '校区', v: me.campusName ?? '—' },
                  { k: '身份', v: me.roleNames.join('、') || '无角色' },
                  { k: '能看到的范围', v: scopeLabel(me.scopeType) },
                ]}
              />
            </div>
            <p className="mt-3 text-2xs leading-relaxed text-chalk-faint">
              {staff
                ? '手机号与密码由机构统一管理，这里不提供修改入口。'
                : '学员只能看到自己的订单、学习进度和工单。手机号与密码由机构统一管理，这里不提供修改入口。'}
            </p>
          </Section>

          <Section title="登录与会话">
            <div className="flex flex-col divide-y divide-[rgba(232,235,227,0.07)] border-y border-rule">
              <div className="flex items-center justify-between gap-3 py-3">
                <div>
                  <div className="text-sm text-chalk">切换身份</div>
                  <div className="mt-0.5 text-2xs text-chalk-faint">
                    共用设备时用它退出当前账号，回到选身份页。
                  </div>
                </div>
                <Button onClick={signOut}>切换</Button>
              </div>
              <div className="flex items-center justify-between gap-3 py-3">
                <div>
                  <div className="text-sm text-chalk">清除本机会话</div>
                  <div className="mt-0.5 text-2xs text-chalk-faint">
                    删掉这个账号在这台设备上保存的对话记录，不影响业务单据。
                  </div>
                </div>
                <Button
                  onClick={() => {
                    // 只清当前账号的键，别把同设备其他人的会话一起删掉
                    const prefix = 'edu.chat.'
                    const keys = Object.keys(localStorage)
                    keys.forEach((k) => {
                      if (k.startsWith(prefix) && k.endsWith(`.${me.userId}`)) {
                        localStorage.removeItem(k)
                      }
                    })
                    toast.push('本机对话记录已清除', 'ok')
                  }}
                >
                  清除
                </Button>
              </div>
            </div>
          </Section>
        </div>

        <div className="flex flex-col gap-6">
          <Section
            title="我的课程"
            hint={mine.length > 0 ? `共 ${mine.length} 笔报名` : undefined}
          >
            {mine.length === 0 ? (
              <p className="border-y border-rule py-4 text-sm text-chalk-dim">
                {staff
                  ? '这是员工账号，没有学员报名记录。学习数据只挂在学员账号下。'
                  : '还没报过课。可以回到对话里问「有什么课程」。'}
              </p>
            ) : (
              <div className="flex flex-col divide-y divide-[rgba(232,235,227,0.07)] border-y border-rule">
                {mine.map((o) => {
                  const series = COURSES.find((c) => c.seriesId === o.seriesId)
                  const cohort = COHORTS.find((c) => c.cohortId === o.cohortId)
                  const progress = PROGRESS.find((p) => p.cohortId === o.cohortId)
                  const status = ORDER_STATUS[o.status]
                  return (
                    <div key={o.orderNo} className="py-3">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                        <span className="text-sm text-chalk">{series?.title ?? o.seriesId}</span>
                        <Badge tone={status.tone}>{status.label}</Badge>
                        {cohort ? (
                          <span className="text-2xs text-chalk-faint">{cohort.title}</span>
                        ) : null}
                        <span className="tabular ml-auto text-2xs text-chalk-dim">
                          ¥{o.amount.toLocaleString('zh-CN')}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs text-chalk-faint">
                        <span className="tabular">{o.orderNo}</span>
                        <span>{o.paidAt ? `支付于 ${o.paidAt.slice(0, 10)}` : '未支付'}</span>
                        {progress ? (
                          <span className="tabular">
                            出勤 {progress.attendance.present}/{progress.attendance.total} · 视频{' '}
                            {progress.video.finished}/{progress.video.total} · 作业{' '}
                            {progress.homework.submitted}/{progress.homework.total} · 考试{' '}
                            {progress.exam.taken}/{progress.exam.total}
                          </span>
                        ) : o.status === 'cancelled' ? (
                          // 取消的单不会有学习记录，别套用「开课后才有」——那是在暗示它还会开
                          <span>订单已取消，没有学习记录</span>
                        ) : o.status === 'refunded' ? (
                          <span>已退款，学习记录随之关闭</span>
                        ) : (
                          <span>开课后才有学习记录</span>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
            <p className="mt-3 text-2xs leading-relaxed text-chalk-faint">
              报名与支付由机构线下确认，这里展示的是账号下的全部订单，含待支付与已取消。
            </p>
          </Section>

          <Section
            title="我的服务记录"
            hint={tickets.length + refunds.length > 0 ? `${tickets.length + refunds.length} 条` : undefined}
          >
            {tickets.length === 0 && refunds.length === 0 ? (
              <p className="border-y border-rule py-4 text-sm text-chalk-dim">
                还没提交过工单或退款申请。需要的时候在对话里说「我要投诉」或「我要退款」。
              </p>
            ) : (
              <div className="flex flex-col divide-y divide-[rgba(232,235,227,0.07)] border-y border-rule">
                {[...refunds]
                  .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
                  .map((r) => (
                    <div key={r.refundNo} className="flex items-start gap-3 py-2.5">
                      <Badge tone={REFUND_STATUS[r.status].tone}>退款</Badge>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-x-2">
                          <span className="tabular text-xs text-chalk">{r.refundNo}</span>
                          <span className="text-2xs text-chalk-faint">
                            {REFUND_TYPE[r.type]} · ¥{r.amount.toLocaleString('zh-CN')}
                          </span>
                        </div>
                        <p className="mt-0.5 line-clamp-1 text-2xs text-chalk-faint">
                          {r.orderNo} · {r.reason}
                        </p>
                      </div>
                      <span className="shrink-0 text-2xs text-chalk-dim">
                        {REFUND_STATUS[r.status].label}
                      </span>
                    </div>
                  ))}
                {[...tickets]
                  .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
                  .map((t) => (
                    <div key={t.ticketNo} className="flex items-start gap-3 py-2.5">
                      <Badge tone={TICKET_STATUS[t.status].tone}>工单</Badge>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-x-2">
                          <span className="tabular text-xs text-chalk">{t.ticketNo}</span>
                          <span className="text-2xs text-chalk-faint">{TICKET_TYPE[t.type]}</span>
                        </div>
                        <p className="mt-0.5 line-clamp-1 text-2xs text-chalk-faint">
                          {t.description || '（无描述）'}
                        </p>
                      </div>
                      <span className="shrink-0 text-2xs text-chalk-dim">
                        {TICKET_STATUS[t.status].label}
                      </span>
                    </div>
                  ))}
              </div>
            )}
            <p className="mt-3 text-2xs leading-relaxed text-chalk-faint">
              演示数据：新提交的退款与工单会出现在这里，刷新页面后回到初始状态。
              客服在另一侧处理，进度以他们那边的状态为准。
            </p>
          </Section>
        </div>
      </div>
    </>
  )

  if (!standalone) return <div className="animate-rise">{body}</div>

  /**
   * 学员端不套后台侧栏：那一侧是治理导航，学员进去只会看到一堆灰掉的入口。
   * 给一条自己的顶栏，品牌 + 回对话 + 换账号，三样就够。
   */
  return (
    <div className="min-h-[100dvh] bg-board">
      <header className="flex items-center justify-between gap-3 border-b border-rule px-4 py-3 lg:px-8">
        <Link to="/" className="flex items-center gap-2">
          <span className="grid h-6 w-6 place-items-center border border-yellow/50 text-[11px] text-yellow">
            星
          </span>
          <div className="leading-tight">
            <div className="text-sm text-chalk">星辰教育</div>
            <div className="text-2xs tracking-[0.14em] text-chalk-faint">我的账户</div>
          </div>
        </Link>
        <div className="flex items-center gap-3 text-2xs">
          <Link to="/chat" className="text-chalk-dim hover:text-chalk">
            回到对话
          </Link>
          <button type="button" onClick={signOut} className="text-chalk-faint hover:text-yellow">
            切换身份
          </button>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl px-4 py-8 lg:px-8">{body}</main>
    </div>
  )
}
