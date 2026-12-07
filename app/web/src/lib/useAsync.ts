import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError } from '@/api/client'

interface State<T> {
  data: T | null
  loading: boolean
  error: ApiError | null
}

/**
 * 极简数据获取钩子。刻意不引入 TanStack Query：
 * 本模块只有 6 个列表页与 2 个详情页，缓存失效策略用「操作后显式 reload」更可预测，
 * 也避免为了一个页面集合多背一个运行时依赖。
 */
export function useAsync<T>(
  fn: () => Promise<T>,
  deps: unknown[],
  options: { skip?: boolean } = {},
): State<T> & { reload: () => void } {
  const [state, setState] = useState<State<T>>({ data: null, loading: !options.skip, error: null })
  const [nonce, setNonce] = useState(0)
  const latest = useRef(0)
  const fnRef = useRef(fn)
  fnRef.current = fn

  useEffect(() => {
    if (options.skip) {
      setState({ data: null, loading: false, error: null })
      return
    }
    const ticket = ++latest.current
    setState((s) => ({ ...s, loading: true, error: null }))
    fnRef
      .current()
      .then((data) => {
        if (ticket === latest.current) setState({ data, loading: false, error: null })
      })
      .catch((err: unknown) => {
        if (ticket !== latest.current) return
        const apiErr =
          err instanceof ApiError ? err : new ApiError(0, 'UNKNOWN_ERROR', String(err))
        setState({ data: null, loading: false, error: apiErr })
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce, options.skip])

  const reload = useCallback(() => setNonce((n) => n + 1), [])
  return { ...state, reload }
}

/** 输入防抖：筛选条件变化时避免每次按键都打接口 */
export function useDebounced<T>(value: T, delay = 260): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(value), delay)
    return () => window.clearTimeout(id)
  }, [value, delay])
  return debounced
}
