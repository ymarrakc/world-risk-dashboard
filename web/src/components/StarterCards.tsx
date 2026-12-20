// First-load starter cards: one click runs an existing preset or view. Light, not boxy; dismissible; reopened with "Start here".
import { useState } from 'react'
import { PERSONAS, type PersonaId } from '../personas'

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
  try { if (v) storage?.setItem(STARTER_KEY, 'dismissed'); else storage?.removeItem(STARTER_KEY) } catch { /* private mode */ }
}

export default function StarterCards({ onRun, onDismiss, onPersona }: { onRun: (id: StarterId) => void; onDismiss: () => void; onPersona?: (id: PersonaId) => void }) {
  const [hint, setHint] = useState<PersonaId>('trader') // the "who" line under the row: the hovered or focused button, Trader by default
  return (
    <div className="starters" role="group" aria-label="Start here">
      <div className="starters-head"><span>Start here</span>
        <button type="button" className="icon-btn" aria-label="Dismiss the starter cards" title="Dismiss" onClick={onDismiss}>×</button></div>
      {onPersona && (
        <div className="personas" role="group" aria-label="Start as">
          <div className="personas-row"><span className="personas-label">Start as</span>
            {PERSONAS.map((p) => (
              <button key={p.id} type="button" className={`persona ${hint === p.id ? 'persona-on' : ''}`} data-persona={p.id} title={p.who} aria-describedby={`persona-who-${p.id}`}
                onMouseEnter={() => setHint(p.id)} onFocus={() => setHint(p.id)} onClick={() => onPersona(p.id)}>{p.title}</button>
            ))}
          </div>
          <p className="persona-who" aria-hidden="true">{PERSONAS.find((p) => p.id === hint)?.who}</p>
          {PERSONAS.map((p) => <span key={p.id} id={`persona-who-${p.id}`} className="sr-only">{p.who}</span>)}
        </div>
      )}
      {STARTERS.map((s) => (
        <button key={s.id} type="button" className="starter" onClick={() => onRun(s.id)}>
          <span className="starter-title">{s.title}</span><span className="starter-sub">{s.sub}</span>
        </button>
      ))}
    </div>
  )
}
