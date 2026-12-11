/**
 * 浏览器本地存储的统一入口（G-10）。
 *
 * 为什么单开一层而不是各处直接写 `localStorage`：
 *
 * 1. **版本**：数据结构一改，旧数据要么能读懂、要么必须丢掉，两种都不能崩。
 *    键名带版本号，读的时候对不上就当作没有，不去猜旧结构。
 * 2. **失败**：隐私模式、Safari 的配额报错、被用户手动禁用——这些都不是异常场景，
 *    是正常用户会遇到的场景。写入失败必须静默退化为内存态，不能打断对话。
 * 3. **一处可查**：演示前要「清空所有本地状态」时，只有这里知道该清哪些键。
 *
 * 这里只做读写与版本判断，不管业务对象长什么样——那是调用方的事。
 */

/** 结构版本：改会话 / 运行时数据的形状时必须 +1，否则旧数据会被当成新结构读 */
export const STORAGE_VERSION = 'v2'

const PREFIX = `edu.chat.${STORAGE_VERSION}`

/** 会话键：按账号分开，避免两个学员的对话串台 */
export function sessionKey(userId: number): string {
  return `${PREFIX}.sessions.${userId}`
}

export const RUNTIME_KEY = `${PREFIX}.runtime`
export const TRACE_KEY = `${PREFIX}.trace`
export const PREF_KEY = `${PREFIX}.prefs`

/** 旧版本的键前缀，用于一次性清理，避免残留数据被误读 */
const LEGACY_PREFIXES = ['edu.chat.v1']

function storage(): Storage | null {
  try {
    // 访问 localStorage 本身就可能抛（部分隐私模式），必须包起来
    return window.localStorage
  } catch {
    return null
  }
}

/** 读；不存在、解析失败、版本不符一律返回 fallback，不抛 */
export function readStored<T>(key: string, fallback: T): T {
  const store = storage()
  if (!store) return fallback
  try {
    const raw = store.getItem(key)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as T
    return parsed ?? fallback
  } catch {
    return fallback
  }
}

/** 写；返回是否写成功，调用方可以据此提示「本次改动仅在本页有效」 */
export function writeStored(key: string, value: unknown): boolean {
  const store = storage()
  if (!store) return false
  try {
    store.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

export function removeStored(key: string): void {
  const store = storage()
  if (!store) return
  try {
    store.removeItem(key)
  } catch {
    /* 删不掉也不影响正确性：读的时候版本不符会当没有 */
  }
}

/**
 * 清空本项目在本地留下的全部数据。
 *
 * 只清自己前缀下的键：同一域名下还有别的演示在跑时，不能把别人的数据一起清了。
 */
export function clearStored(): void {
  const store = storage()
  if (!store) return
  try {
    const keys: string[] = []
    for (let i = 0; i < store.length; i += 1) {
      const key = store.key(i)
      if (!key) continue
      if (key.startsWith(PREFIX) || LEGACY_PREFIXES.some((p) => key.startsWith(p))) keys.push(key)
    }
    keys.forEach((k) => store.removeItem(k))
  } catch {
    /* 同上：清不掉不影响启动 */
  }
}
