import { useEffect, useRef, useState, type ReactNode } from 'react'

/** Small ⓘ button. Hover/focus shows the explanation; a click pins it open so its link to the
 *  Sources page can be clicked. The popover is position: fixed so a scrolling panel never clips it. */
export default function Info({ label, children, sourceId, placement = 'auto' }: { label: string; children: ReactNode; sourceId?: string
  /** 'up' always opens above the button, so it never covers the rows below it */
  placement?: 'auto' | 'up' }) {
  const ref = useRef<HTMLButtonElement>(null)
  const popRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number; up: boolean } | null>(null)
  const [pinned, setPinned] = useState(false)
  const W = 270
  const open = () => {
    const r = ref.current?.getBoundingClientRect()
    if (!r) return
    const left = Math.max(8, Math.min(window.innerWidth - W - 8, r.left + r.width / 2 - W / 2))
    const up = placement === 'up' ? r.top > 140 : r.bottom > window.innerHeight - 220
    setPos({ left, top: up ? r.top - 6 : r.bottom + 6, up })
  }
  const close = () => { setPos(null); setPinned(false) }
  useEffect(() => {
    if (!pinned) return
    const onDown = (e: MouseEvent) => {
      if (!popRef.current?.contains(e.target as Node) && !ref.current?.contains(e.target as Node)) close()
    }
    // document listeners run before the app's window listeners: claim this Esc so it only closes the popover
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); close() } }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [pinned])
  return (
    <>
      <button ref={ref} type="button" className="info-btn" aria-label={`About: ${label}`} aria-expanded={!!pos}
        onMouseEnter={() => { if (!pinned) open() }} onMouseLeave={() => { if (!pinned) setPos(null) }}
        onFocus={() => { if (!pinned) open() }} onBlur={() => { if (!pinned) setPos(null) }}
        onClick={(e) => { e.stopPropagation(); if (pinned) close(); else { open(); setPinned(true) } }}>ⓘ</button>
      {pos && (
        <div ref={popRef} role="tooltip" className={`info-pop ${pos.up ? 'up' : ''} ${pinned ? 'pinned' : ''}`}
          style={{ left: pos.left, top: pos.top, width: W }}>
          {children}
          <p className="info-src"><a href={`#/sources${sourceId ? `/${sourceId}` : ''}`} onClick={close}>Sources page ↗</a>
            {!pinned && <span className="muted"> (click ⓘ to keep open)</span>}</p>
        </div>
      )}
    </>
  )
}
