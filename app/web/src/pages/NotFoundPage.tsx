import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/primitives'

export function NotFoundPage() {
  return (
    <div className="animate-rise py-10">
      <span className="tabular text-[64px] leading-none tracking-[-0.04em] text-rule">404</span>
      <h1 className="mt-2 text-xl text-chalk">这个地址没有对应页面</h1>
      <p className="mt-2 max-w-[56ch] text-sm text-chalk-dim">
        可能是链接写错了，或该页面尚未纳入本模块。左侧导航里只有五个治理页面。
      </p>
      <Link to="/" className="mt-5 inline-block">
        <Button variant="primary">回到概览</Button>
      </Link>
    </div>
  )
}
