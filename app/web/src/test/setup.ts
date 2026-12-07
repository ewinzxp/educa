import '@testing-library/jest-dom/vitest'
import { afterAll, afterEach, beforeAll } from 'vitest'
import { cleanup, configure } from '@testing-library/react'
import { server } from '@/mocks/server'
import { resetDb } from '@/mocks/db'
import { setIdentity } from '@/api/client'

/**
 * 默认 1000ms 的 waitFor 窗口对本项目的列表页偏紧：
 * 一次筛选要经过 260ms 防抖 → MSW 拦截 → 一次完整重渲染，
 * 冷启动的第一次渲染还要加上模块编译时间。放到 3000ms 消除时序抖动。
 */
configure({ asyncUtilTimeout: 3000 })

/**
 * 每个用例一套干净的内存库 + 一套全新的 MSW 拦截。
 * 顺序很重要：先 resetDb 再 start，否则 handlers 会读到上一个用例的残留。
 */
beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' })
})

afterEach(() => {
  cleanup()
  server.resetHandlers()
  resetDb()
  setIdentity(null)
})

afterAll(() => {
  server.close()
})
