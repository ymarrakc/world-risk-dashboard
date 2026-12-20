import { useEffect, useRef, useState } from 'react'
import { blocLabel, groupedBlocs } from '../alliance'
import type { Bloc } from '../types'

interface Props {
  conflictAvailable: boolean
  showConflict: boolean
  setShowConflict: (v: boolean) => void
  autoRotate: boolean
  setAutoRotate: (v: boolean) => void
  countrySelected?: boolean
  showChokepoints?: boolean
  setShowChokepoints?: (v: boolean) => void
  showRoutes?: boolean
  setShowRoutes?: (v: boolean) => void
  showEnergy?: boolean
  setShowEnergy?: (v: boolean) => void
}

/** Stage 1.2: the Alliance picker sits in the top bar, next to "Color by" and the search box. */
export function AllianceSelect({ blocs, blocId, setBlocId }: { blocs: Bloc[]; blocId: string; setBlocId: (id: string) => void }) {
  return (
    <label className="ctl alliance-ctl">
      <span>Alliance</span>
      <select value={blocId} onChange={(e) => setBlocId(e.target.value)} aria-label="Alliance">
        <option value="">None</option>
        {groupedBlocs(blocs).map((g) => (
          <optgroup key={g.label} label={g.label}>
            {g.blocs.map((b) => <option key={b.id} value={b.id}>{blocLabel(b)}</option>)}
          </optgroup>
        ))}
      </select>
    </label>
  )
}

/** "Layers" dropdown: conflict events, energy sites, rotation (kept out of the default screen). */
export default function LayersMenu(p: Props) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const on = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', on)
    return () => document.removeEventListener('mousedown', on)
  }, [open])
  const active = (p.showConflict ? 1 : 0) + (p.showEnergy && p.countrySelected ? 1 : 0) + (p.showChokepoints ? 1 : 0) + (p.showRoutes ? 1 : 0)
  return (
    <div className="layers" ref={ref}>
      <button className="link-btn" aria-expanded={open} onClick={() => setOpen(!open)}>Layers{active ? ` (${active})` : ''} ▾</button>
      {open && (
        <div className="layers-pop" role="menu">
          {p.conflictAvailable && (
            <label className="toggle"><input type="checkbox" checked={p.showConflict} onChange={(e) => p.setShowConflict(e.target.checked)} /> Conflict events (UCDP)</label>
          )}
          {p.setShowEnergy && (
            <label className={`toggle ${p.countrySelected ? '' : 'muted'}`} title={p.countrySelected ? '' : 'Select a country first (country view only)'}>
              <input type="checkbox" disabled={!p.countrySelected} checked={!!p.showEnergy && !!p.countrySelected} onChange={(e) => p.setShowEnergy?.(e.target.checked)} /> Energy sites (country view)</label>
          )}
          {p.setShowChokepoints && (
            <label className="toggle"><input type="checkbox" checked={!!p.showChokepoints} onChange={(e) => p.setShowChokepoints?.(e.target.checked)} /> Maritime chokepoints</label>
          )}
          {p.setShowRoutes && (
            <label className="toggle"><input type="checkbox" checked={!!p.showRoutes} onChange={(e) => p.setShowRoutes?.(e.target.checked)} /> Trade routes (stylized)</label>
          )}
          <label className="toggle"><input type="checkbox" checked={p.autoRotate} onChange={(e) => p.setAutoRotate(e.target.checked)} /> Rotate globe</label>
        </div>
      )}
    </div>
  )
}
