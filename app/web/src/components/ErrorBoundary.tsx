/**
 * 页面级错误边界（需求 6.1「单次失败不应影响整体」）。
 *
 * 为什么必须逐页包一层，而不是在根上包一个大边界：
 * 根边界的失败态是整站白屏——学员在对话里触发一个渲染异常，连侧栏和「换身份」
 * 一起没了，只能刷新。逐页包之后，出错的是「这一页」，导航还在，切换身份还在，
 * 学员换一页就能继续用。
 *
 * 边界只拦**渲染期**异常。事件处理器里的异常、异步 Promise 的异常它拦不到，
 * 那两类分别由 `engine.respond` 的 try/catch 与调用方的 toast 处理——
 * 边界不是万能的，指望它兜住一切只会得到「看起来没报错」的系统。
 */

import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Button } from '@/components/ui/primitives'

interface Props {
  children: ReactNode
  /** 出错时告诉用户「哪一页坏了」，比一句「出错了」有用 */
  name: string
  /** 变化时自动清掉错误态：路由切走了就不该继续显示上一页的报错 */
  resetKey?: string
}

interface State {
  error: Error | null
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // 不吞：控制台留堆栈，否则「闪了一下又好了」根本无从排查
    console.error(`[${this.props.name}] 渲染失败`, error, info.componentStack)
  }

  componentDidUpdate(prev: Props): void {
    if (this.state.error && prev.resetKey !== this.props.resetKey) {
      this.setState({ error: null })
    }
  }

  private reset = (): void => {
    this.setState({ error: null })
  }

  render(): ReactNode {
    const { error } = this.state
    if (!error) return this.props.children

    return (
      <div className="grid min-h-[60dvh] place-items-center px-6 py-10">
        <div className="w-full max-w-[52ch] border border-rule bg-board-raise/40 p-5">
          <div className="text-sm text-chalk">「{this.props.name}」这一页没能渲染出来</div>
          <p className="mt-2 text-xs leading-relaxed text-chalk-dim">
            其他页面不受影响，可以切走继续用。下面是这一页的错误信息：
          </p>
          <pre className="mt-3 max-h-40 overflow-auto border border-rule-faint bg-board-deep/60 p-3 text-2xs leading-relaxed whitespace-pre-wrap text-seal">
            {error.message || String(error)}
          </pre>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button onClick={this.reset}>重试这一页</Button>
            <Button variant="quiet" onClick={() => window.location.reload()}>
              刷新整个页面
            </Button>
            <span className="text-2xs text-chalk-faint">
              如果在对话中途出错，会话已保存在本地，刷新后能接着看
            </span>
          </div>
        </div>
      </div>
    )
  }
}
