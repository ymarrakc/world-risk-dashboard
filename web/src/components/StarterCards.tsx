// First-load starter cards: one click runs an existing preset or view. Light, not boxy; dismissible; reopened with "Start here".
import { navFrozen } from '../nav'
export const STARTER_KEY = 'wrd:starter'
export type StarterId = 'hormuz' | 'russia' | 'crude_oil' | 'riskiest'
export const STARTERS: { id: StarterId; title: string; sub: string }[] = [
  { id: 'hormuz', title: 'Close the Strait of Hormuz', sub: 'Who is exposed? (what-if scenario)' },
  { id: 'russia', title: 'Russia sanctioned', sub: 'Trade each country would lose' },
  { id: 'crude_oil', title: 'Who produces crude oil?', sub: 'Share of world production' },
  { id: 'riskiest', title: 'Riskiest 10 countries', sub: 'The ranking, highest risk first' },
]
export function starterDismissed(storage: Pick<Storage, 'getItem'> | null): boolean {
  try { return storage?.getItem(STARTER_KEY) === 'dismissed' } catch { return false }
}
export function setStarterDismissed(v: boolean, storage: Pick<Storage, 'setItem' | 'removeItem'> | null) {
  if (navFrozen()) return // the live demo never changes saved settings
  try { if (v) storage?.setItem(STARTER_KEY, 'dismissed'); else storage?.removeItem(STARTER_KEY) } catch { /* private mode */ }
}

export default function StarterCards({ onRun, onDismiss }: { onRun: (id: StarterId) => void; onDismiss: () => void }) {
  return (
    <div className="starters" role="group" aria-label="Start here">
      <div className="starters-head"><span>Start here</span>
        <button type="button" className="icon-btn" aria-label="Dismiss the starter cards" title="Dismiss" onClick={onDismiss}>×</button></div>
      {STARTERS.map((s) => (
        <button key={s.id} type="button" className="starter" onClick={() => onRun(s.id)}>
          <span className="starter-title">{s.title}</span><span className="starter-sub">{s.sub}</span>
        </button>
      ))}
    </div>
  )
}
