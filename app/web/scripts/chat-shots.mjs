/**
 * 学员端客服的交互截图。
 *
 * 与 `shots.mjs`（后台页面）分开：那些是静态路由截一张就好，这里必须
 * 真的点按钮、真的等回复，才能证明「多轮」这件事成立。
 *
 *   BASE=http://localhost:5173 node scripts/chat-shots.mjs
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
    // 清掉上一次的会话，截图从欢迎语开始
    Object.keys(localStorage)
      .filter((k) => k.startsWith('edu.chat.'))
      .forEach((k) => localStorage.removeItem(k))
  }, userId)
  return page
}

/** 点包含指定文字的按钮；找不到就返回 false，不抛错中断整轮 */
async function clickText(page, text) {
  const ok = await page.evaluate((t) => {
    const btn = [...document.querySelectorAll('button')].find((b) => b.textContent?.includes(t))
    if (!btn) return false
    btn.click()
    return true
  }, text)
  if (!ok) throw new Error(`按钮未找到：${text}`)
}

async function typeAndSend(page, text) {
  await page.click('textarea[aria-label="消息输入框"]')
  await page.type('textarea[aria-label="消息输入框"]', text, { delay: 12 })
  await page.keyboard.press('Enter')
}

async function shot(page, name, note) {
  await wait(900)
  // 滚到底：多轮之后内容会超出一屏，不滚就只能截到半张卡
  await page.evaluate(() => {
    const box = document.querySelector('[data-testid="chat-scroller"]')
    if (box) box.scrollTop = box.scrollHeight
  })
  await wait(260)
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: false })
  console.log(`✓ ${name}  ${note}`)
}

// ---------------------------------------------------------------- 学员端

{
  const page = await open(70008)
  await page.goto(`${BASE}/chat`, { waitUntil: 'networkidle2', timeout: 30000 })
  await page.waitForSelector('textarea[aria-label="消息输入框"]')
  await shot(page, '20-chat-welcome', '学员进入后的第一屏')

  await clickText(page, '我想了解课程')
  await wait(800)
  // 第一次只给三门课一览（用户没指定方向），点进去才有班次
  await clickText(page, 'Python 全栈开发（就业班）')
  await shot(page, '21-chat-course', '课程咨询：课程详情卡 + 班次卡')

  await typeAndSend(page, 'ORD20240401005')
  await shot(page, '22-chat-order', '订单查询：状态、课程、金额、支付时间')

  await clickText(page, '查学习进度')
  await shot(page, '23-chat-progress', '学习进度：出勤/视频/作业/考试四维')

  await page.close()
}

// 退款多轮 + 确认页
{
  const page = await open(70008)
  await page.goto(`${BASE}/chat`, { waitUntil: 'networkidle2', timeout: 30000 })
  await page.waitForSelector('textarea[aria-label="消息输入框"]')

  await clickText(page, '我要退款')
  await wait(700)
  await clickText(page, '课程内容不符合预期')
  await wait(700)
  await clickText(page, '全额退款')
  await shot(page, '24-chat-refund-confirm', '退款：原因与类型收齐后的确认单')

  await clickText(page, '确认提交')
  await shot(page, '25-chat-refund-done', '退款提交结果：单号、金额、预计到账')
  await page.close()
}

// 工单
{
  const page = await open(70008)
  await page.goto(`${BASE}/chat`, { waitUntil: 'networkidle2', timeout: 30000 })
  await page.waitForSelector('textarea[aria-label="消息输入框"]')

  // 这一句里类型（投诉）与描述（视频加载不出来）都在，系统只补问一个订单号——
  // 需求 3.3 上下文保持：别让用户把同一件事再说一遍
  await typeAndSend(page, '第三章的视频一直加载不出来，我要投诉')
  await wait(700)
  await clickText(page, '不关联')
  await wait(900)
  await shot(page, '26-chat-ticket-confirm', '工单：首句里的类型与描述已采用，只补了订单号')
  await page.close()
}

// 需求 4.1 补齐：课程子问题与班次详情
{
  const page = await open(70008)
  await page.goto(`${BASE}/chat`, { waitUntil: 'networkidle2', timeout: 30000 })
  await page.waitForSelector('textarea[aria-label="消息输入框"]')

  // 只问人群、不带课程名：三门课面向的人各不相同，直接列出来比反问一句有用。
  // 改之前这句会落到「这句我没太判断准」+ 五个跳走的入口。
  await typeAndSend(page, '适用人群')
  await shot(page, '28-chat-audience', '适用人群：不再落到「没太判断准」，直接列三门课各自的人群')

  await clickText(page, 'Python 全栈开发（就业班）')
  await wait(1400)
  // 点名一个具体班次：只答这一期，不把整套课程再讲一遍（4.1 的「选具体班次了解更多」）
  await clickText(page, 'Python 全栈第 6 期')
  await shot(page, '29-chat-cohort', '班次详情：点班次只答这一期的开课、校区、学费与余位')
  await page.close()
}

// 需求 3.3 流程取消：口语里的叫停也要认
{
  const page = await open(70008)
  await page.goto(`${BASE}/chat`, { waitUntil: 'networkidle2', timeout: 30000 })
  await page.waitForSelector('textarea[aria-label="消息输入框"]')

  // 「算了不办了」不是整句「取消」，改之前会被当成退款原因收下，
  // 接着还问「全额还是部分」——用户想叫停，系统在往下推
  await typeAndSend(page, '我要退款')
  await wait(900)
  await typeAndSend(page, '算了不办了')
  await wait(900)
  await shot(page, '30-chat-cancel', '流程取消：口语「算了不办了」也能叫停，不再被记成退款原因')
  await page.close()
}

// 需求 3.3 流程恢复：一件事办完，自动接回暂存的那件
{
  const page = await open(70008)
  await page.goto(`${BASE}/chat`, { waitUntil: 'networkidle2', timeout: 30000 })
  await page.waitForSelector('textarea[aria-label="消息输入框"]')

  await typeAndSend(page, '我要退款')
  await wait(900)
  await typeAndSend(page, '我要投诉')
  await wait(900)
  await clickText(page, '不关联')
  await wait(900)
  await typeAndSend(page, '第三章的视频一直加载不出来')
  await wait(900)
  await clickText(page, '确认提交')
  await wait(1400)
  await shot(page, '31-chat-resume', '流程恢复：投诉办完自动接回退款，并说明接的是哪一件')
  await page.close()
}

// 我的账户（学员）：权限刻度不是学员要看的东西
{
  const page = await open(70008)
  await page.goto(`${BASE}/account`, { waitUntil: 'networkidle2', timeout: 30000 })
  await page.waitForSelector('main')
  await wait(400)
  await shot(page, '32-account-student', '我的账户：账号、我的课程、服务记录，不再摆 54 格权限刻度')
  await page.close()
}

// ---------------------------------------------------------------- 后台对比

{
  const page = await open(70001)
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle2', timeout: 30000 })
  await page.waitForSelector('table, main')
  await shot(page, '27-admin-nav', '管理员仍是权限后台，导航只列拿得到的入口')
  await page.close()
}

await browser.close()
console.log(`\n输出目录：${OUT}`)
