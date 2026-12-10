/**
 * 联调存证截图。用系统自带的 Edge/Chrome 跑 headless，不额外下载浏览器。
 *
 *   node scripts/shots.mjs            # 需先起 vite dev 与 src/ 后端
 *   BASE=http://127.0.0.1:5180 node scripts/shots.mjs
 *
 * 身份不走登录点击，直接写 localStorage 的 `edu.rbac.identity`——这和 AuthContext
 * 存的是同一个键，省掉一串脆弱的定位器。
 */
import { mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import puppeteer from 'puppeteer-core'

const BASE = process.env.BASE ?? 'http://127.0.0.1:5180'
const OUT = process.env.OUT ?? path.resolve('../..', 'docs/test/integration/screenshots')

const CANDIDATES = [
  process.env.BROWSER_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/microsoft-edge',
  '/usr/bin/google-chrome',
].filter(Boolean)

const executablePath = CANDIDATES.find((p) => existsSync(p))
if (!executablePath) {
  console.error('找不到可用的 Chrome/Edge，请用 BROWSER_PATH 指定')
  process.exit(1)
}

/**
 * 每条：文件名、路由、身份（null 表示未登录）、等哪个信号算加载完。
 *
 * 11–14 是「同一页面、不同身份」的对照组。
 *
 * 注意：前端对无权限的路由会在守卫层就拦住，不再发请求，所以这些页面
 * **不会**自己产生审计记录（实测：跑完 14 张，`sys_auth_audit_log` 不增行）。
 * 想让审计页同时出现「历史」和「刚刚发生」，要在跑本脚本前先直接 curl 打后端，
 * 见 `docs/test/integration/integration-report.md` 的复现步骤。
 */
const SHOTS = [
  { name: '01-login', route: '/login', as: null, wait: 'h1' },
  { name: '02-overview', route: '/', as: 70001, wait: 'main' },
  { name: '03-users', route: '/users', as: 70001, wait: 'table' },
  { name: '04-user-detail', route: '/users/70004', as: 70001, wait: 'main' },
  { name: '05-roles', route: '/roles', as: 70001, wait: 'table' },
  { name: '06-role-detail', route: '/roles/8', as: 70001, wait: 'main' },
  { name: '07-permissions', route: '/permissions', as: 70001, wait: 'main' },
  { name: '08-audit', route: '/audit', as: 70001, wait: 'main' },
  // 客服（campus 范围）看不到用户管理 —— 403 由后端 FORBIDDEN_PERMISSION 给出
  { name: '10-forbidden-user-list', route: '/users', as: 70004, wait: 'main' },
  // 机构管理者：P047 有、P051 没有，看到 9 个人（含 2 名无机构档案的学员）
  { name: '11-management-user-list', route: '/users', as: 70002, wait: 'table' },
  // 同是审计页：机构管理者能进，但记录限于自己范围内
  { name: '12-management-audit', route: '/audit', as: 70002, wait: 'main' },
  // 学员（self 范围）连审计页都进不去
  { name: '13-student-forbidden-audit', route: '/audit', as: 70008, wait: 'main' },
]

const browser = await puppeteer.launch({
  executablePath,
  headless: true,
  args: ['--hide-scrollbars', '--force-device-scale-factor=1', '--window-size=1440,900'],
  defaultViewport: { width: 1440, height: 900 },
})

await mkdir(OUT, { recursive: true })

// ONLY=01-login 只重出某几张：改过单个页面时不必重置整套联调存证
const only = process.env.ONLY ? process.env.ONLY.split(',').map((x) => x.trim()) : null

for (const shot of SHOTS) {
  if (only && !only.includes(shot.name)) continue
  const page = await browser.newPage()
  const errors = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  page.on('pageerror', (err) => errors.push(String(err)))

  // 首帧之前把身份写进去，避免守卫先跳一次 /login 再回来
  await page.evaluateOnNewDocument((identity) => {
    if (identity) localStorage.setItem('edu.rbac.identity', JSON.stringify(identity))
    else localStorage.removeItem('edu.rbac.identity')
  }, shot.as ? { userId: shot.as } : null)

  await page.goto(`${BASE}${shot.route}`, { waitUntil: 'networkidle2', timeout: 30000 })
  await page.waitForSelector(shot.wait, { timeout: 15000 }).catch(() => {})
  // 等动画落定（全局过渡 200ms 量级）
  await new Promise((resolve) => setTimeout(resolve, 700))

  const file = path.join(OUT, `${shot.name}.png`)
  await page.screenshot({ path: file, fullPage: true })
  const title = await page.title()
  console.log(`✓ ${shot.name}  ${shot.route}  title=${JSON.stringify(title)}`)
  if (errors.length) console.log(`  ! console: ${errors.slice(0, 3).join(' | ')}`)
  await page.close()
}

await browser.close()
console.log(`\n输出目录：${OUT}`)
