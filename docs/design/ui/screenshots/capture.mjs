/* 截图脚本：puppeteer-core + 本机 Edge，file:// 直开，无需服务。
   运行：node docs/design/ui/screenshots/capture.mjs
   确定性：1440×900、1 倍像素比、隐藏滚动条、prefers-reduced-motion: reduce。 */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const puppeteer = require('D:/study/Education/edu-data/app/web/node_modules/puppeteer-core');
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.dirname(here);
const fileUrl = (name) => 'file:///' + path.join(root, name).replace(/\\/g, '/');

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

const targets = [
  ['01-login.png', 'login.html', ''],
  ['02-overview-student.png', 'index.html', '?as=student'],
  ['03-courses.png', 'courses.html', '?as=student'],
  ['04-course-detail.png', 'course.html', '?as=student'],
  ['05-learning.png', 'learning.html', '?as=student'],
  ['06-orders.png', 'orders.html', '?as=student'],
  ['07-tickets-service.png', 'tickets.html', '?as=service'],
  ['08-refunds-service.png', 'refunds.html', '?as=service'],
  ['09-users-management.png', 'users.html', '?as=management'],
  ['10-roles-admin.png', 'roles.html', '?as=admin'],
  ['11-roles-management-readonly.png', 'roles.html', '?as=management'],
  ['12-permissions-admin.png', 'permissions.html', '?as=admin'],
  ['13-audit-admin.png', 'audit.html', '?as=admin'],
  ['14-overview-service.png', 'index.html', '?as=service'],
  ['15-forbidden.png', '403.html', '?as=student&need=P036&from=tickets&code=FORBIDDEN_PERMISSION'],
];

const browser = await puppeteer.launch({
  executablePath: EDGE,
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files'],
});

const problems = [];
const page = await browser.newPage();
await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);

for (const [out, name, query] of targets) {
  const errors = [];
  const onPage = (e) => errors.push('pageerror: ' + e.message);
  const onConsole = (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); };
  page.on('pageerror', onPage);
  page.on('console', onConsole);
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  await page.goto(fileUrl(name) + query, { waitUntil: 'networkidle0' });
  await new Promise((r) => setTimeout(r, 120));
  const url = page.url();
  if (name !== '403.html' && url.indexOf('403.html') >= 0) errors.push('unexpected redirect to 403');
  await page.screenshot({ path: path.join(here, out), fullPage: true });
  page.off('pageerror', onPage);
  page.off('console', onConsole);
  console.log(out, errors.length ? errors.join(' | ') : 'OK');
  if (errors.length) problems.push(out + ': ' + errors.join(' | '));
}

// 移动端：单独视口
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
const mobileErrors = [];
page.on('pageerror', (e) => mobileErrors.push(e.message));
await page.goto(fileUrl('tickets.html') + '?as=service', { waitUntil: 'networkidle0' });
await page.screenshot({ path: path.join(here, '16-tickets-mobile.png'), fullPage: true });
console.log('16-tickets-mobile.png', mobileErrors.length ? mobileErrors.join(' | ') : 'OK');
if (mobileErrors.length) problems.push('mobile: ' + mobileErrors.join(' | '));

await browser.close();
if (problems.length) {
  console.error('\nPROBLEMS:\n' + problems.join('\n'));
  process.exitCode = 1;
} else {
  console.log('\nAll 16 screenshots captured, 0 page errors.');
}
