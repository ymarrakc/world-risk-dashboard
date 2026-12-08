import { useEffect, useRef, useState } from 'react'
import type { Bloc } from '../types'

interface Props {
  blocs: Bloc[]
  blocId: string
  setBlocId: (id: string) => void
  conflictAvailable: boolean
  showConflict: boolean
  setShowConflict: (v: boolean) => void
  autoRotate: boolean
  setAutoRotate: (v: boolean) => void
  disputedAvailable?: boolean
  showDisputed?: boolean
  setShowDisputed?: (v: boolean) => void
}

/** "Layers" dropdown: bloc highlight, conflict events, rotation (kept out of the default screen). */
export default function LayersMenu(p: Props) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const on = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', on)
    return () => document.removeEventListener('mousedown', on)
  }, [open])
  const active = (p.blocId ? 1 : 0) + (p.showConflict ? 1 : 0) + (p.showDisputed ? 1 : 0)
  return (
    <div className="layers" ref={ref}>
      <button className="link-btn" aria-expanded={open} onClick={() => setOpen(!open)}>Layers{active ? ` (${active})` : ''} ▾</button>
      {open && (
        <div className="layers-pop" role="menu">
          {p.blocs.length > 0 && (
            <label className="ctl">
              <span>Highlight bloc</span>
              <select value={p.blocId} onChange={(e) => p.setBlocId(e.target.value)} aria-label="Highlight a bloc">
                <option value="">None</option>
                {p.blocs.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.members.length})</option>)}
              </select>
            </label>
          )}
          {p.conflictAvailable && (
            <label className="toggle"><input type="checkbox" checked={p.showConflict} onChange={(e) => p.setShowConflict(e.target.checked)} /> Conflict events (UCDP)</label>
          )}
          {p.disputedAvailable && (
            <label className="toggle"><input type="checkbox" checked={!!p.showDisputed} onChange={(e) => p.setShowDisputed?.(e.target.checked)} /> Disputed areas (hatched)</label>
          )}
          <label className="toggle"><input type="checkbox" checked={p.autoRotate} onChange={(e) => p.setAutoRotate(e.target.checked)} /> Rotate globe</label>
        </div>
      )}
    </div>
  )
}
