import { useRef, useState, type ReactNode } from 'react'

/** Small ⓘ button; the explanation opens on hover, focus or tap. The popover is
 *  position: fixed so the scrolling panel never clips it. */
export default function Info({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLButtonElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number; up: boolean } | null>(null)
  const W = 270
  const open = () => {
    const r = ref.current?.getBoundingClientRect()
    if (!r) return
    const left = Math.max(8, Math.min(window.innerWidth - W - 8, r.left + r.width / 2 - W / 2))
    const up = r.bottom > window.innerHeight - 220
    setPos({ left, top: up ? r.top - 6 : r.bottom + 6, up })
  }
  return (
    <>
      <button ref={ref} type="button" className="info-btn" aria-label={`About: ${label}`}
        onMouseEnter={open} onMouseLeave={() => setPos(null)} onFocus={open} onBlur={() => setPos(null)}
        onClick={(e) => { e.stopPropagation(); if (pos) setPos(null); else open() }}>ⓘ</button>
      {pos && (
        <div role="tooltip" className={`info-pop ${pos.up ? 'up' : ''}`} style={{ left: pos.left, top: pos.top, width: W }}>
          {children}
        </div>
      )}
    </>
  )
}
