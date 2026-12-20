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
  /** maritime chokepoints and stylized trade routes: one layer */
  showMaritime?: boolean
  setShowMaritime?: (v: boolean) => void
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
export default function LayersMenu(p: Props & { inline?: boolean }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const on = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', on)
    return () => document.removeEventListener('mousedown', on)
  }, [open])
  const active = (p.showConflict ? 1 : 0) + (p.showEnergy && p.countrySelected ? 1 : 0) + (p.showMaritime ? 1 : 0)
  const groups = (
    <>
          {(p.conflictAvailable || p.setShowEnergy) && <div className="layers-group" role="group" aria-labelledby="lg-events">
            <div className="layers-h" id="lg-events">Events and sites</div>
            {p.conflictAvailable && (
              <label className="toggle"><input type="checkbox" checked={p.showConflict} onChange={(e) => p.setShowConflict(e.target.checked)} /> Conflict events (UCDP)</label>
            )}
            {p.setShowEnergy && (
              <label className={`toggle ${p.countrySelected ? '' : 'muted'}`} title={p.countrySelected ? '' : 'Select a country first (country view only)'}>
                <input type="checkbox" disabled={!p.countrySelected} checked={!!p.showEnergy && !!p.countrySelected} onChange={(e) => p.setShowEnergy?.(e.target.checked)} /> Energy sites (country view)</label>
            )}
          </div>}
          {p.setShowMaritime && <div className="layers-group" role="group" aria-labelledby="lg-maritime">
            <div className="layers-h" id="lg-maritime">Maritime</div>
            <label className="toggle"><input type="checkbox" checked={!!p.showMaritime} onChange={(e) => p.setShowMaritime?.(e.target.checked)} /> Maritime chokepoints &amp; trade routes</label>
          </div>}
          <div className="layers-group" role="group" aria-labelledby="lg-display">
            <div className="layers-h" id="lg-display">Display</div>
            <label className="toggle"><input type="checkbox" checked={p.autoRotate} onChange={(e) => p.setAutoRotate(e.target.checked)} /> Rotate globe</label>
          </div>
    </>
  )
  // inline: the grouped checkboxes shown directly (Map panel of the left rail)
  if (p.inline) return <div className="layers-inline" role="group" aria-label="Map layers">{groups}</div>
  return (
    <div className="layers" ref={ref}>
      <button className="link-btn" aria-expanded={open} aria-haspopup="true" aria-controls="layers-pop" onClick={() => setOpen(!open)}>Layers{active ? ` (${active})` : ''} ▾</button>
      {open && (
        <div className="layers-pop" id="layers-pop" role="group" aria-label="Map layers"
          onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); setOpen(false) } }}>
          {groups}
        </div>
      )}
    </div>
  )
}
