/**
 * 客服工作台的交互截图。
 *
 * 与 `chat-shots.mjs` 分开，因为这里要证明的是**它不是聊天**：截图里必须出现
 * 队列、上下文快照、处理动作与处理记录，而不是一个输入框。
 *
 * 两件事值得注意：
 * 1. 28 号图是**跨身份**拍的——学员点了「转人工」之后在同一个标签页里切到客服。
 *    `RUNTIME` 是模块级内存，只有不刷新页面才保留；刷新即复位到种子。
 *    这也是演示数据在页面底部明示「刷新后重置」的原因。
 * 2. 31 号图回到**种子里那笔已审批的退款**，不依赖前一张图的操作结果——
 *    换身份会重载页面，内存状态不会跟过去。
 *
 *   BASE=http://localhost:5173 node scripts/desk-shots.mjs
 */
import { mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import puppeteer from 'puppeteer-core'

const BASE = process.env.BASE ?? 'http://localhost:5173'
const OUT = process.env.OUT ?? path.resolve('../..', 'docs/test/integration/screenshots')

const CANDIDATES = [
  process.env.BROWSER_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
].filter(Boolean)

const executablePath = CANDIDATES.find((p) => existsSync(p))
if (!executablePath) {
  console.error('找不到可用的 Chrome/Edge，请用 BROWSER_PATH 指定')
  process.exit(1)
}

await mkdir(OUT, { recursive: true })

const browser = await puppeteer.launch({
  executablePath,
  headless: true,
  args: ['--hide-scrollbars', '--force-device-scale-factor=1', '--window-size=1440,900'],
  defaultViewport: { width: 1440, height: 900 },
})

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

async function open(userId) {
  const page = await browser.newPage()
  await page.evaluateOnNewDocument((uid) => {
    localStorage.setItem('edu.rbac.identity', JSON.stringify({ userId: uid }))
    Object.keys(localStorage)
      .filter((k) => k.startsWith('edu.chat.'))
      .forEach((k) => localStorage.removeItem(k))
  }, userId)
  return page
}

async function clickText(page, text) {
  const ok = await page.evaluate((t) => {
    const btn = [...document.querySelectorAll('button')].find((b) => b.textContent?.includes(t))
    if (!btn) return false
    btn.click()
    return true
  }, text)
  if (!ok) throw new Error(`按钮未找到：${text}`)
}

/** 点一张身份卡：登录页改成「先选身份再填账号」，不能再按昵称点 */
async function clickPortal(page, label) {
  const ok = await page.evaluate((t) => {
    const card = [...document.querySelectorAll('[role="radio"]')].find((b) => b.textContent?.trim().startsWith(t))
    if (!card) return false
    card.click()
    return true
  }, label)
  if (!ok) throw new Error(`身份卡未找到：${label}`)
}

async function shot(page, name, note) {
  await wait(800)
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: false })
  console.log(`✓ ${name}  ${note}`)
}

// ------------------------------------------------ 28：学员转人工 → 客服待接入

{
  const page = await open(70008)
  await page.goto(`${BASE}/chat`, { waitUntil: 'networkidle2', timeout: 30000 })
  await page.waitForSelector('textarea[aria-label="消息输入框"]')

  // 先让对话进入退款流程并收集到原因，转人工时才有一份真实的上下文可移交
  await clickText(page, '我要退款')
  await wait(700)
  await clickText(page, '课程内容不符合预期')
  await wait(700)

  await clickText(page, '转人工')
  await wait(600)

  // 同标签页切身份：内存里的 RUNTIME 才带着刚提交的会话
  await clickText(page, '切换身份')
  await page.waitForSelector('input#login-account', { timeout: 10000 })
  await clickPortal(page, '客服')
  await clickText(page, '登录')
  await page.waitForSelector('[data-testid="desk-list"]', { timeout: 15000 })
  await wait(600)

  await clickText(page, '学员-陈同学 · 学员主动要求')
  await shot(page, '28-desk-handoff', '客服台接收学员转人工：上下文快照 + 已收集槽位（不是聊天框）')
  await page.close()
}

// ------------------------------------------------ 29/30：工单与退款

{
  const page = await open(70004)
  await page.goto(`${BASE}/desk`, { waitUntil: 'networkidle2', timeout: 30000 })
  await page.waitForSelector('[data-testid="desk-list"]')

  await clickText(page, '工单')
  await wait(400)
  await clickText(page, '第三章的视频反复加载失败')
  await shot(page, '29-desk-ticket', '工单详情：关联订单已解析成课程名与班次名，右侧是处理与时间线')

  await clickText(page, '退款审核')
  await wait(400)
  await clickText(page, '课程内容与试听时讲的不一致')
  await wait(400)
  await clickText(page, '审批通过')
  await shot(page, '30-desk-refund', '退款审批通过后进入待打款；打款按钮不出现，改为说明 P043 在运营手上')
  await page.close()
}

// ------------------------------------------------ 31：运营的同一页面

{
  const page = await open(70003)
  await page.goto(`${BASE}/desk`, { waitUntil: 'networkidle2', timeout: 30000 })
  await page.waitForSelector('[data-testid="desk-list"]')

  await clickText(page, '退款审核')
  await wait(400)
  await clickText(page, '申请转班未成功')
  await shot(page, '31-desk-payout', '同一个页面换个身份：持有 P043 的运营能看到「确认打款」')
  await page.close()
}

await browser.close()
console.log(`\n输出目录：${OUT}`)
