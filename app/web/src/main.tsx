import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { API_MODE, IS_MOCK } from './api/mode'
import './index.css'

/**
 * 开发态只在 `VITE_API_MODE=mock` 时启动 MSW；默认直连真实后端（走 Vite 代理）。
 * 两种模式共用同一套页面代码，切换只靠环境变量，不需要改任何组件。
 */
async function bootstrap() {
  if (import.meta.env.DEV && IS_MOCK) {
    const { worker } = await import('./mocks/browser')
    await worker.start({
      onUnhandledRequest: 'bypass',
      serviceWorker: { url: '/mockServiceWorker.js' },
      quiet: true,
    })
  }

  // 控制台留一行，联调时先确认「请求到底打到哪儿了」，省掉抓包这一步。
  console.info(`[edu-rbac] API_MODE=${API_MODE}`)

  const el = document.getElementById('root')
  if (!el) throw new Error('#root 不存在')

  createRoot(el).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

void bootstrap()
