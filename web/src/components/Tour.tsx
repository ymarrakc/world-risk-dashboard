// First-visit guided tour: five short steps pointing at the main features. Dismissible and remembered (localStorage).
import { useEffect, useState } from 'react'

export const TOUR_KEY = 'wrd:tour:v1'
export const TOUR_STEPS: { target: string; title: string; text: string }[] = [
  { target: '.topbar select', title: 'Color the globe', text: 'Pick a measure in “Color by”: the overall risk score, a pillar or a single indicator. The legend at the bottom left explains the colors.' },
  { target: '.topbar input[type="search"], .topbar input', title: 'Open a country', text: 'Click a country, search for one, or use the Ranking. The panel shows its score, pillars, economy, governance, conflict and alliances.' },
  { target: '.rail [data-rail="map"]', title: 'Layers', text: 'The globe icon on the left holds the layers (conflict events, energy sites, maritime chokepoints and trade routes) and the alliance highlight.' },
  { target: '.rail [data-rail="networks"]', title: 'Networks', text: 'See trade, commodity, energy, sanctions and alliance links as a graph, or run Contagion: who is hit next (a stylized model, not a forecast).' },
  { target: '.rail [data-rail="whatif"]', title: 'What if?', text: 'Close a chokepoint or cut trade and see who is exposed (the lightning icon), or open a Replay of a real past disruption. Compare two countries from any country panel.' },
]

export function tourSeen(storage: Pick<Storage, 'getItem'> | null): boolean {
  try { return storage?.getItem(TOUR_KEY) === 'done' } catch { return true }
}
export function markTourSeen(storage: Pick<Storage, 'setItem'> | null) {
  try { storage?.setItem(TOUR_KEY, 'done') } catch { /* private mode: the tour simply shows again next time */ }
}

export default function Tour({ open, onClose, start = 0 }: { open: boolean; onClose: () => void; start?: number }) {
  const [i, setI] = useState(start)
  useEffect(() => { if (open) setI(start) }, [open, start])
  useEffect(() => {
    if (!open) return
    const el = document.querySelector(TOUR_STEPS[i].target)
    el?.classList.add('tour-target')
    return () => el?.classList.remove('tour-target')
  }, [open, i])
  useEffect(() => {
    if (!open) return
    const on = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); onClose() } }
    document.addEventListener('keydown', on)
    return () => document.removeEventListener('keydown', on)
  }, [open, onClose])
  if (!open) return null
  const st = TOUR_STEPS[i]
  const last = i === TOUR_STEPS.length - 1
  return (
    <div className="tour" role="dialog" aria-modal="false" aria-labelledby="tour-title">
      <div className="tour-step muted small">Quick tour · {i + 1} of {TOUR_STEPS.length}</div>
      <h3 id="tour-title">{st.title}</h3>
      <p>{st.text}</p>
      {/* fixed slots on every step: Skip on the left (hidden on the last step), then Back, then the primary button
          (Next, or Done on the last step) always in the same place; hidden buttons keep their space */}
      <div className="tour-actions">
        <button type="button" className="link-btn small tour-skip" onClick={onClose} style={last ? { visibility: 'hidden' } : undefined} aria-hidden={last || undefined} tabIndex={last ? -1 : undefined}>Skip tour</button>
        <span className="tour-nav">
          <button type="button" className="link-btn small tour-back" onClick={() => setI(i - 1)} style={i === 0 ? { visibility: 'hidden' } : undefined} aria-hidden={i === 0 || undefined} tabIndex={i === 0 ? -1 : undefined}>Back</button>
          <button type="button" className="link-btn small primary tour-primary" onClick={last ? onClose : () => setI(i + 1)} autoFocus>{last ? 'Done' : 'Next'}</button>
        </span>
      </div>
    </div>
  )
}
