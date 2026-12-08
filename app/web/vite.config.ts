import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    // 真实后端：src/ 的 FastAPI 默认监听 8001（旧 app/ 用 8000，两者可并存）。
    // 走代理而不是直连跨域，前端就不需要后端开 CORS，也不必在代码里写死域名。
    proxy: {
      '/api': {
        target: process.env.VITE_PROXY_TARGET ?? 'http://127.0.0.1:8001',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    reporters: ['verbose'],
    pool: 'forks',
    // 串行执行：并行 worker 间通过临时文件中转结果，在部分 Windows 环境会偶发
    // EPERM 并静默丢掉一个测试文件的报告（表现为文件数 6/7 抖动）。
    // 本套件串行只需 ~30s，换来确定性。
    fileParallelism: false,
    testTimeout: 15000,
    hookTimeout: 20000,
  },
})
