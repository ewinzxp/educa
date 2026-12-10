import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import {
  DEMO_PASSWORD,
  PORTALS,
  findAccount,
  permissionCount,
  type PortalKey,
} from '@/constants/demo'
import { Button, Field, Input } from '@/components/ui/primitives'
import { cn } from '@/lib/cn'

/**
 * 登录 = 选身份 + 填账号密码。
 *
 * 上一版把 10 个种子账号平铺成一列，点哪个进哪个——那不是登录，是身份切换器，
 * 而且列表里一半的账号点进去只有空的对话页。这一版按市面常见做法拆成两步：
 * 先选门户（学员 / 客服 / 运营 / 系统管理），再填学号或工号与密码。
 *
 * 「选错门户」不会被悄悄放进去，而是明确告诉你该切到哪一个。身份在这里不是装饰：
 * 它决定后端拿哪个账号去算权限，选学员而填运营的工号，等于拿运营的身份进学员的门。
 */
export function LoginPage() {
  const { signIn, me } = useAuth()
  const navigate = useNavigate()

  const [portalKey, setPortalKey] = useState<PortalKey>('student')
  const portal = PORTALS.find((p) => p.key === portalKey) ?? PORTALS[0]
  const [account, setAccount] = useState(portal.accounts[0].account)
  const [password, setPassword] = useState(DEMO_PASSWORD)
  const [problem, setProblem] = useState<string | null>(null)

  const hit = findAccount(account)

  const pickPortal = (key: PortalKey) => {
    const next = PORTALS.find((p) => p.key === key) ?? PORTALS[0]
    setPortalKey(key)
    setAccount(next.accounts[0].account)
    setPassword(DEMO_PASSWORD)
    setProblem(null)
  }

  const pickAccount = (next: string) => {
    setAccount(next)
    setProblem(null)
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const typed = account.trim()

    if (!/^\d{5,6}$/.test(typed)) {
      setProblem('账号是 5~6 位数字：学员填学号，员工填工号')
      return
    }
    const found = findAccount(typed)
    if (!found) {
      setProblem(`账号 ${typed} 不在演示名单里。可登录的账号就是下面列出的这几个`)
      return
    }
    if (found.portal.key !== portalKey) {
      setProblem(`${typed} 是「${found.portal.label}」的账号，请先切到「${found.portal.label}」再登录`)
      return
    }
    if (password !== DEMO_PASSWORD) {
      setProblem('密码不正确。演示环境统一密码是 123456')
      return
    }

    setProblem(null)
    signIn(found.account.userId)
    navigate('/')
  }

  return (
    <div className="grid min-h-[100dvh] grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      {/* 左：这一屏要回答「为什么登录还分身份」，不是放一句口号 */}
      <section className="flex flex-col justify-between border-b border-rule px-6 py-8 lg:border-b-0 lg:border-r lg:px-12 lg:py-12">
        <div>
          <div className="flex items-center gap-2">
            <span className="grid h-7 w-7 place-items-center border border-yellow/50 text-xs text-yellow">
              星
            </span>
            <div className="leading-tight">
              <div className="text-sm text-chalk">星辰教育</div>
              <div className="text-2xs tracking-[0.14em] text-chalk-faint">智能客服 · 权限治理</div>
            </div>
          </div>

          <h1 className="mt-14 max-w-[18ch] text-[32px] leading-[1.28] tracking-[-0.02em] text-chalk">
            不同身份，
            <br />
            进不同的门。
          </h1>
          <p className="mt-4 max-w-[40ch] text-sm leading-relaxed text-chalk-dim">
            需求文档里只有三种人：学员问课与查单，客服接住答不了的问题，运营维护知识库与话术。
            他们看到的不是同一套界面换皮肤——落地页按身份分开。
          </p>
        </div>

        <div className="mt-10 flex flex-col gap-3.5 border-t border-rule pt-5 text-2xs leading-relaxed text-chalk-faint">
          <p>
            演示环境不接真实认证：密码在前端比对，登录后把身份写进{' '}
            <code className="text-yellow">X-User-Id</code> 随请求发出。
          </p>
          <p>
            判定分两步：先看角色里有没有这个权限点（没有 → 403），再看资源在不在数据范围内
            （不在 → 404，且不告诉你它存在）。
          </p>
          <p>
            种子库里还有几个岗位账号，它们不作为登录入口：点进去只有空的对话页或一句「无角色」，
            摆在登录页上只是凑数。
          </p>
        </div>
      </section>

      {/* 右：登录表单 */}
      <section className="flex items-center justify-center px-6 py-10 lg:px-12">
        <form onSubmit={submit} className="w-full max-w-[420px]">
          <h2 className="text-sm text-chalk">登录星辰教育</h2>
          <p className="mt-1 text-2xs leading-relaxed text-chalk-faint">
            先选身份，再填账号。身份决定登录后落在哪个界面。
          </p>

          {me ? (
            <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 border border-rule bg-white/[0.02] px-3 py-2 text-2xs text-chalk-dim">
              <span className="text-chalk-faint">当前身份</span>
              <span className="text-chalk">{me.nickname}</span>
              <span className="tabular text-chalk-faint">#{me.userId}</span>
              <span className="text-chalk-faint">· 重新登录会替换</span>
            </div>
          ) : null}

          <div role="radiogroup" aria-label="选择登录身份" className="mt-6 grid grid-cols-2 gap-2">
            {PORTALS.map((p, idx) => {
              const active = p.key === portalKey
              return (
                <button
                  key={p.key}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => pickPortal(p.key)}
                  className={cn(
                    'flex flex-col items-start gap-1 rounded-sm border px-3 py-2.5 text-left transition-colors duration-150',
                    active
                      ? 'border-yellow/60 bg-yellow/[0.06]'
                      : 'border-rule hover:border-chalk-faint/40 hover:bg-white/[0.02]',
                  )}
                  style={{ animation: `rise 320ms cubic-bezier(0.16,1,0.3,1) ${idx * 40}ms both` }}
                >
                  <span className="flex w-full items-baseline justify-between gap-2">
                    <span className={cn('text-sm', active ? 'text-chalk' : 'text-chalk-dim')}>
                      {p.label}
                    </span>
                    <span className="tabular text-2xs text-chalk-faint">{p.spec ?? '—'}</span>
                  </span>
                  <span className="text-2xs leading-snug text-chalk-faint">{p.landing}</span>
                </button>
              )
            })}
          </div>

          <p className="mt-2.5 min-h-[2.7em] text-2xs leading-relaxed text-chalk-dim">{portal.duty}</p>
          {portal.spec === null ? (
            <p className="mt-1 text-2xs leading-relaxed text-chalk-faint">
              这一项不在需求文档的角色表里：本仓库同时承载权限治理后台，没有这个入口，
              用户、角色、权限点与审计四个页面就没人能进。
            </p>
          ) : null}

          <div className="mt-5 flex flex-col gap-4">
            <Field
              label={portal.accountLabel}
              htmlFor="login-account"
              hint={hit?.account.note ?? '填 5~6 位数字'}
            >
              <Input
                id="login-account"
                inputMode="numeric"
                autoComplete="username"
                value={account}
                onChange={(e) => pickAccount(e.target.value)}
              />
            </Field>

            <Field label="密码" htmlFor="login-password" hint="演示环境统一为 123456">
              <Input
                id="login-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value)
                  setProblem(null)
                }}
              />
            </Field>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-2xs">
            <span className="text-chalk-faint">演示账号</span>
            {portal.accounts.map((a) => (
              <button
                key={a.userId}
                type="button"
                onClick={() => pickAccount(a.account)}
                className={cn(
                  'rounded-sm border px-2 py-0.5 transition-colors duration-150',
                  a.account === account.trim()
                    ? 'border-yellow/50 text-yellow'
                    : 'border-rule text-chalk-dim hover:border-chalk-faint/50 hover:text-chalk',
                )}
              >
                {a.account} {a.name}
                <span className="ml-1.5 tabular text-chalk-faint">{permissionCount(a)} 点</span>
              </button>
            ))}
          </div>

          {problem ? (
            <p
              role="alert"
              className="mt-4 rounded-sm border border-seal/40 bg-seal/[0.07] px-3 py-2 text-2xs leading-relaxed text-seal"
            >
              {problem}
            </p>
          ) : null}

          <Button type="submit" variant="primary" className="mt-5 h-10 w-full">
            登录
          </Button>

          <p className="mt-4 text-2xs leading-relaxed text-chalk-faint">
            登录后按身份分流：学员进对话，客服进工作台，运营进控制台，系统管理进权限后台。
            想验证越权：以学员身份在地址栏直接输入 <code className="text-chalk-dim">/users</code>
            ，会看到后端判定的 403，而不是被藏起来的菜单。
          </p>
        </form>
      </section>
    </div>
  )
}
