/**
 * 运营控制台的交互截图。
 *
 * 这个脚本的重点不是「页面长什么样」，而是**一条闭环跑通**：
 *
 *   待补问题 → 转 FAQ 草稿 → 补答案 → 学员端立刻用新答案
 *
 * 所以 32–37 是在**同一个页面**里连续拍下来的：全程不刷新，`RUNTIME` 是模块级内存，
 * 一旦 reload 就回到种子状态，闭环就断了。最后一张（37）是切身份到学员端，
 * 问同一句话看收到的答案——它和 34 里运营写进去的那句必须一致，否则这个功能就是假的。
 *
 *   BASE=http://localhost:5173 node scripts/ops-shots.mjs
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

const page = await browser.newPage()
await page.evaluateOnNewDocument((uid) => {
  localStorage.setItem('edu.rbac.identity', JSON.stringify({ userId: uid }))
  Object.keys(localStorage)
    .filter((k) => k.startsWith('edu.chat.'))
    .forEach((k) => localStorage.removeItem(k))
}, 70003)

async function clickText(text) {
  const ok = await page.evaluate((t) => {
    const btn = [...document.querySelectorAll('button')].find((b) => b.textContent?.includes(t))
    if (!btn) return false
    btn.click()
    return true
  }, text)
  if (!ok) throw new Error(`按钮未找到：${text}`)
}

/** 登录页现在是「先选身份 → 再填账号」，点身份卡这一步不能跳 */
async function clickPortal(label) {
  const ok = await page.evaluate((t) => {
    const card = [...document.querySelectorAll('[role="radio"]')].find((b) =>
      b.textContent?.trim().startsWith(t),
    )
    if (!card) return false
    card.click()
    return true
  }, label)
  if (!ok) throw new Error(`身份卡未找到：${label}`)
}

async function shot(name, note) {
  await wait(700)
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: false })
  console.log(`✓ ${name}  ${note}`)
}

/** 清空再输入：直接 type 会追加到原内容后面 */
async function replaceIn(selector, text) {
  await page.click(selector)
  await page.keyboard.down('Control')
  await page.keyboard.press('A')
  await page.keyboard.up('Control')
  await page.type(selector, text, { delay: 8 })
}

// ------------------------------------------------ 32：待补问题（运营的每日起点）

await page.goto(`${BASE}/ops`, { waitUntil: 'networkidle2', timeout: 30000 })
await page.waitForSelector('[data-testid="ops-list"]', { timeout: 15000 })

await clickText('能不能分期付款')
await shot('32-ops-gap', '待补问题：学员真实问过、但引擎答不上来的句子，按出现次数排序')

// ------------------------------------------------ 33：一键转成 FAQ 草稿

await clickText('转成 FAQ 草稿')
await page.waitForSelector('#faq-answer', { timeout: 10000 })
await shot('33-ops-gap-to-faq', '转成草稿后落在 FAQ 编辑页：未启用、答案为空——答案要人来写，不是自动编一句')

// ------------------------------------------------ 34：改一条在用的 FAQ

await clickText('退款规则是什么')
await wait(300)
await replaceIn(
  '#faq-answer',
  '退款到账：审核 1~3 个工作日，款项原路退回原支付渠道，银行处理另需 1~7 个工作日。（本回答已于 12-09 由运营更新）',
)
await clickText('保存')
await shot('34-ops-faq-edit', '改 FAQ 答案并保存：toast 明示「学员端即刻生效」，右侧是关键词与分类')

// ------------------------------------------------ 35：流程话术配置

await clickText('服务流程')
// 等上一个动作的 toast 消失：留着会让人以为这张图刚保存过
await wait(3200)
await clickText('退款申请')
await shot('35-ops-flow', '流程配置：逐槽位对照「系统默认」与运营定制；槽位顺序不开放修改')

// ------------------------------------------------ 36：知识库文章

await clickText('知识库文章')
await wait(3200)
await clickText('学习中心使用指南')
await shot('36-ops-kb', '知识库文章：标题、检索关键词与正文，学员问「使用指南」时命中的就是这篇')

// ------------------------------------------------ 37：学员端收到刚改的答案

await clickText('切换身份')
await page.waitForSelector('[role="radio"]', { timeout: 10000 })
await wait(400)
await clickPortal('学员')
await clickText('登录')
await page.waitForSelector('textarea[aria-label="消息输入框"]', { timeout: 15000 })

await page.type('textarea[aria-label="消息输入框"]', '退款多久到账', { delay: 12 })
await clickText('发送')
await wait(1600)

await shot('37-ops-effect', '同一句「退款多久到账」，学员现在收到的是 34 里运营刚写进去的新答案')

await browser.close()
console.log(`\n输出目录：${OUT}`)
