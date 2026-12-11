import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach } from 'vitest'
import { cleanup, configure } from '@testing-library/react'
import { setIdentity } from '@/api/client'
import { clearStored } from '@/chat/persist'
import { saveStreamPref } from '@/chat/useChat'

/**
 * 默认 1000ms 的 waitFor 窗口对本项目偏紧：一次输入要经过防抖与完整重渲染，
 * 冷启动第一次还要算模块编译时间。放到 3000ms 消除时序抖动。
 */
configure({ asyncUtilTimeout: 3000 })

/**
 * 每个用例从干净的本地存储开始。
 *
 * 会话、运行时业务数据、处理轨迹都落在 localStorage 里（键带 v2 前缀）。
 * 不清理的话，上一个用例建的退款单会出现在下一个用例里——测试之间产生隐式依赖，
 * 而且这种依赖只在某个顺序下暴露，最难查。
 */
beforeEach(() => {
  clearStored()
  // 逐字动画的帧时序不是单元测试的断言对象：默认关掉，
  // 让「回复到了」等于「内容可见、卡片已挂」。流式本身另有专门的用例打开验证。
  saveStreamPref(false)
})

/**
 * 每个用例一套干净身份。
 *
 * 初版这里还要 start MSW、resetDb——那套 mock 服务的是 RBAC 管理端点
 * （用户 / 角色 / 权限点 / 审计）。权限体系整体删除后，业务数据来自本地种子
 * 与 RUNTIME 单例，登录身份来自本地账号目录，都不走网络，
 * 所以不再需要请求拦截层。
 */
afterEach(() => {
  cleanup()
  setIdentity(null)
})
