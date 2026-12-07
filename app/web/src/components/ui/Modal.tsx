import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { cn } from '@/lib/cn'
import { Button } from './primitives'

interface ModalProps {
  open: boolean
  title: string
  description?: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  width?: 'sm' | 'md' | 'lg'
}

export function Modal({
  open,
  title,
  description,
  onClose,
  children,
  footer,
  width = 'md',
}: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  /**
   * 只依赖 open。依赖里放 onClose 会让父组件每次渲染（包括每次输入）
   * 都重跑本效应，而效应里有 panelRef.focus()——输入框会在敲下第一个字后
   * 被夺走焦点，第二个字起全部落到面板上。这是实测出来的，不是推测。
   */
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current()
    }
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    panelRef.current?.focus()
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [open])

  if (typeof document === 'undefined') return null

  return createPortal(
    <AnimatePresence>
      {open ? (
        /**
         * AnimatePresence 的直接子节点必须带稳定 key，且只允许一个。
         * 初版这里放了背景层与面板两个 keyless 子节点，导致每次 state 更新
         * 都会重建 DOM——受控输入框因此每敲一个字就丢内容（只剩首字符）。
         */
        <motion.div
          key="modal-root"
          className="fixed inset-0 z-50 flex items-start justify-center px-4 py-[8vh]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
        >
          <div
            className="absolute inset-0 bg-board-deep/80 backdrop-blur-[2px]"
            onClick={onClose}
            aria-hidden
          />
          <motion.div
            ref={panelRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={{ opacity: 0, y: 10, scale: 0.995 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.995 }}
            transition={{ type: 'spring', stiffness: 320, damping: 30 }}
            className={cn(
              'relative w-full border border-rule bg-board-raise shadow-lift outline-none',
              width === 'sm' ? 'max-w-[420px]' : width === 'lg' ? 'max-w-[880px]' : 'max-w-[560px]',
            )}
          >
            <div className="flex items-start justify-between gap-4 border-b border-rule px-5 py-4">
              <div>
                <h2 className="text-[15px] tracking-tight text-chalk">{title}</h2>
                {description ? (
                  <p className="mt-1 max-w-[46ch] text-xs leading-relaxed text-chalk-faint">
                    {description}
                  </p>
                ) : null}
              </div>
              <Button variant="quiet" size="sm" onClick={onClose} aria-label="关闭">
                ✕
              </Button>
            </div>
            <div className="max-h-[64vh] overflow-y-auto px-5 py-4">{children}</div>
            {footer ? (
              <div className="flex items-center justify-end gap-2 border-t border-rule px-5 py-3">
                {footer}
              </div>
            ) : null}
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  )
}
