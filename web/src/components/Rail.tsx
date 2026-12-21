// Left icon rail: one panel at a time (Map, Networks, What if, Commodities, Currencies, Ranking, Weights). The last open panel is remembered.
import type { ReactNode } from 'react'
import { navFrozen } from '../nav'

export type RailId = 'map' | 'networks' | 'whatif' | 'commodities' | 'fx' | 'ranking' | 'weights'
export const RAIL_KEY = 'wrd:rail'
const I = (d: ReactNode) => <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
export const RAIL: { id: RailId; label: string; icon: ReactNode }[] = [
  { id: 'map', label: 'Map and layers', icon: I(<><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.6 2.4 2.6 14.6 0 17M12 3.5c-2.6 2.4-2.6 14.6 0 17" /></>) },
  { id: 'networks', label: 'Networks', icon: I(<><circle cx="6" cy="7" r="2.2" /><circle cx="18" cy="6" r="2.2" /><circle cx="12" cy="17.5" r="2.2" /><path d="M8 7.6l7.9-1.1M7.3 8.9l3.6 6.7M17 8.1l-3.9 7.5" /></>) },
  { id: 'whatif', label: 'What if (disruption)', icon: I(<path d="M13 3L5 13.5h6L10 21l8-10.5h-6L13 3z" />) },
  { id: 'commodities', label: 'Commodities', icon: I(<><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" /><path d="M4 7.5l8 4.5 8-4.5M12 12v9" /></>) },
  { id: 'fx', label: 'Currencies', icon: I(<><circle cx="12" cy="12" r="8.5" /><path d="M14.6 9.3c-.6-.8-1.6-1.3-2.7-1.3-1.5 0-2.6.8-2.6 2 0 2.7 5.4 1.3 5.4 4.1 0 1.2-1.1 2-2.7 2-1.2 0-2.2-.5-2.9-1.4M12 6v2M12 16v2" /></>) },
  { id: 'ranking', label: 'Ranking', icon: I(<><path d="M5 19V11M12 19V5M19 19v-6" /></>) },
  { id: 'weights', label: 'Pillar weights', icon: I(<><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></>) },
]

/** Last open panel from local storage; nothing stored (first visit) or a collapsed rail = no panel, so the starter cards and globe have room. */
export function initialRail(storage: Pick<Storage, 'getItem'> | null): RailId | null {
  try {
    const v = storage?.getItem(RAIL_KEY)
    return RAIL.some((r) => r.id === v) ? (v as RailId) : null
  } catch { return null }
}
export function rememberRail(v: RailId | null, storage: Pick<Storage, 'setItem'> | null) {
  if (navFrozen()) return // the live demo never changes saved settings
  try { storage?.setItem(RAIL_KEY, v ?? 'none') } catch { /* private mode */ }
}

export default function Rail({ active, onPick, badges }: { active: RailId | null; onPick: (id: RailId) => void; badges?: Partial<Record<RailId, boolean>> }) {
  return (
    <nav className="rail" aria-label="Panels">
      {RAIL.map((r) => (
        <button key={r.id} type="button" data-rail={r.id} className={`rail-btn ${active === r.id ? 'on' : ''}`} aria-pressed={active === r.id}
          aria-label={r.label} title={r.label} onClick={() => onPick(r.id)}>
          {r.icon}{badges?.[r.id] && <i className="rail-dot" aria-hidden="true" />}
        </button>
      ))}
    </nav>
  )
}
