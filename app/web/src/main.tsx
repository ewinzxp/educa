import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './index.css'

/**
 * 开发态先启动 MSW（拦截 /api/v1），再渲染。
 * 这样「开发时看到的」与「测试里跑的」共用同一套 handlers，
 * 不会出现 mock 与实现两套逻辑各自漂移的情况。
 */
async function bootstrap() {
  if (import.meta.env.DEV) {
    const { worker } = await import('./mocks/browser')
    await worker.start({
      onUnhandledRequest: 'bypass',
      serviceWorker: { url: '/mockServiceWorker.js' },
      quiet: true,
    })
  }

  const el = document.getElementById('root')
  if (!el) throw new Error('#root 不存在')

  createRoot(el).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

void bootstrap()
