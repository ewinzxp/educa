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
    // 真实后端就绪后，把 /api 代理到 FastAPI 即可脱离 MSW
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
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
