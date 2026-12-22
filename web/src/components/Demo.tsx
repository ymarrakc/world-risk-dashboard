// Live demo UI: the first-visit welcome card and the step box. The steps (demo.ts) change the real app; App.tsx applies them.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { DEMO_STEPS, placeBox, type Rect } from '../demo'

/** Small first-visit card. Start demo, Skip, ×, Esc, or using anything else on the page closes it for good. */
export function WelcomeCard({ onStart, onClose }: { onStart: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const outside = (e: Event) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose() }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); return }
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('wheel', outside, true)
    document.addEventListener('keydown', key, true)
    return () => { document.removeEventListener('pointerdown', outside, true); document.removeEventListener('wheel', outside, true); document.removeEventListener('keydown', key, true) }
  }, [onClose])
  return (
    <div ref={ref} className="welcome-card" role="dialog" aria-modal="false" aria-labelledby="welcome-title" aria-describedby="welcome-text">
      <button type="button" className="icon-btn welcome-x" aria-label="Close" onClick={onClose}>×</button>
      <h2 id="welcome-title">New here? See what this site can do.</h2>
      <p id="welcome-text">A short live demo. You can stop at any time.</p>
      <div className="welcome-actions">
        <button type="button" className="demo-primary" onClick={onStart} autoFocus>Start demo</button>
        <button type="button" className="demo-secondary" onClick={onClose}>Skip</button>
      </div>
    </div>
  )
}

const typing = (el: Element | null) => !!el && (el.matches('input, select, textarea, [contenteditable="true"], [role="slider"], [role="listbox"], [role="combobox"], [role="menu"]'))
const visible = (el: Element) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 }
const rectOf = (el: Element | null): Rect | null => { if (!el || !visible(el)) return null; const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom } }

interface BoxProps { step: number; onBack: () => void; onNext: () => void; onExit: () => void; onStay: () => void }

/** The step box: "3 of 13", a progress bar, title, text, Skip demo · Back · Next (Done on the last step, same place). */
export function DemoBox({ step, onBack, onNext, onExit, onStay }: BoxProps) {
  const st = DEMO_STEPS[step]
  const last = step === DEMO_STEPS.length - 1
  const box = useRef<HTMLDivElement>(null)
  const primary = useRef<HTMLButtonElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && window.innerWidth <= 800)
  // phone: the box moves to the top when the outlined element is pinned low on the screen and cannot scroll above it
  const [phoneTop, setPhoneTop] = useState(false)
  const phoneTopRef = useRef(false)

  // keyboard: arrows move between steps (not while typing or on a slider or menu); Esc exits. Capture phase, so the
  // app's own Esc handlers (close the country, leave Networks) see the event as handled and do nothing.
  const cb = useRef({ onBack, onNext, onExit, step, last }); cb.current = { onBack, onNext, onExit, step, last }
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cb.current.onExit(); return }
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
      if (typing(document.activeElement) || e.altKey || e.ctrlKey || e.metaKey) return
      e.preventDefault()
      if (e.key === 'ArrowRight') { if (!cb.current.last) cb.current.onNext() } else if (cb.current.step > 0) cb.current.onBack()
    }
    window.addEventListener('keydown', on, true)
    return () => window.removeEventListener('keydown', on, true)
  }, [])

  // focus stays in the box when the step changes
  useEffect(() => {
    const a = document.activeElement
    if (!a || a === document.body || box.current?.contains(a)) primary.current?.focus({ preventScroll: true })
  }, [step])

  // outline the step's element, and keep the box clear of it, the legend, the country panel and the open panels.
  // Panels and data appear a moment after the step is applied (and a legend can grow), so this re-measures while the step is shown.
  useLayoutEffect(() => {
    let target: Element | null = null
    let alive = true
    // phone: keep the outlined element in view (lazy panels load and shift the layout) until the visitor scrolls or touches the
    // page; from then on their own scrolling is left alone
    let userScrolled = false
    const onUser = () => { userScrolled = true }
    window.addEventListener('wheel', onUser, { passive: true }); window.addEventListener('touchmove', onUser, { passive: true })
    const measure = () => {
      if (!alive) return
      const el = [...document.querySelectorAll(st.target)].find(visible) ?? null
      if (el !== target) { target?.classList.remove('demo-target'); el?.classList.add('demo-target'); target = el }
      const isPhone = window.innerWidth <= 800
      setPhone(isPhone)
      const b = box.current
      if (!b) return
      if (isPhone) { // the box sits at the bottom; scroll the outlined element into the space above it
        const app = document.querySelector('.app') as HTMLElement | null
        if (app && el && !phoneTopRef.current && !userScrolled) {
          const r = el.getBoundingClientRect(), boxTop = b.getBoundingClientRect().top
          const room = boxTop - 8
          if (r.top < 0 || r.bottom > room) app.scrollTop += r.height > room ? r.top - 8 : r.bottom - room + 8 + Math.min(0, r.top)
          const r2 = el.getBoundingClientRect(), bb = b.getBoundingClientRect()
          if (r2.top < bb.bottom && bb.top < r2.bottom && r2.top > window.innerHeight / 2) { phoneTopRef.current = true; setPhoneTop(true) }
        }
        return
      }
      const avoid = [rectOf(el), ...['.legend-chip', 'aside.panel', '.rail-panel', '.net-toolbar', '.headline', '.caption'].map((s) => rectOf(document.querySelector(s)))]
        .filter((r): r is Rect => !!r && r.right - r.left < window.innerWidth * 0.9) // the full-screen graph canvas is not an obstacle
      const top = (document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 56) + 8
      const foot = document.querySelector('.footer')?.getBoundingClientRect().top ?? window.innerHeight - 30
      const dock = document.querySelector('.persona-dock')?.getBoundingClientRect()
      const bottom = Math.min(foot - 8, dock && st.target !== '.persona-dock' ? dock.top - 8 : foot - 8)
      const p = placeBox(window.innerWidth, window.innerHeight, { w: b.offsetWidth, h: b.offsetHeight }, avoid, { top, bottom })
      setPos((o) => (o && o.left === p.left && o.top === p.top ? o : p))
    }
    phoneTopRef.current = false; setPhoneTop(false)
    measure()
    const t = window.setInterval(measure, 300)
    window.addEventListener('resize', measure)
    return () => { alive = false; window.clearInterval(t); window.removeEventListener('resize', measure); window.removeEventListener('wheel', onUser); window.removeEventListener('touchmove', onUser); target?.classList.remove('demo-target') }
  }, [st.target, step])

  return (
    <div ref={box} className={phone ? `demo-box phone${phoneTop ? ' top' : ''}` : 'demo-box'} role="dialog" aria-modal="false" aria-labelledby="demo-title" aria-describedby="demo-text"
      style={!phone && pos ? { left: pos.left, top: pos.top, right: 'auto', bottom: 'auto' } : undefined}>
      <div className="demo-count muted small">{step + 1} of {DEMO_STEPS.length}</div>
      <div className="demo-progress" aria-hidden="true"><i style={{ width: `${((step + 1) / DEMO_STEPS.length) * 100}%` }} /></div>
      <h2 id="demo-title">{st.title}</h2>
      <p id="demo-text">{st.text}</p>
      <p className="sr-only" aria-live="polite">{`Step ${step + 1} of ${DEMO_STEPS.length}: ${st.title}. ${st.text}`}</p>
      <button type="button" className="link-btn small demo-stay" onClick={onStay}>Stay on this view</button>
      {/* fixed slots on every step (fix B3): Skip on the left (hidden on the last step), then Back, then the primary button
          (Next, or Done on the last step) always in the same place; hidden buttons keep their space */}
      <div className="demo-actions">
        <button type="button" className="link-btn small demo-skip" onClick={onExit} style={last ? { visibility: 'hidden' } : undefined} aria-hidden={last || undefined} tabIndex={last ? -1 : undefined}>Skip demo</button>
        <span className="demo-nav">
          <button type="button" className="demo-secondary demo-back" onClick={onBack} style={step === 0 ? { visibility: 'hidden' } : undefined} aria-hidden={step === 0 || undefined} tabIndex={step === 0 ? -1 : undefined}>Back</button>
          <button ref={primary} type="button" className="demo-primary" onClick={last ? onExit : onNext} autoFocus>{last ? 'Done' : 'Next'}</button>
        </span>
      </div>
    </div>
  )
}
