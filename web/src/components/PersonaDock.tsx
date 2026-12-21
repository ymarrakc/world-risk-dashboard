// "View as" (bottom right, always visible): the three persona presets. One click sets an existing starting view;
// the address holds it (a normal shareable link). Never changes the score, the weights or the data.
import { useState } from 'react'
import { PERSONAS, type PersonaId } from '../personas'

export default function PersonaDock({ active, onPick }: { active: PersonaId | null; onPick: (id: PersonaId) => void }) {
  const [hint, setHint] = useState<PersonaId | null>(null) // the "who" line shows while a button is hovered or focused
  const shown = PERSONAS.find((p) => p.id === hint)
  return (
    <div className="persona-dock" role="group" aria-label="View as" onMouseLeave={() => setHint(null)}>
      {shown && <p className="persona-who" aria-hidden="true"><b>{shown.title}:</b> {shown.who}</p>}
      <div className="personas-row">
        <span className="personas-label">View as</span>
        {PERSONAS.map((p) => (
          <button key={p.id} type="button" className={`persona ${active === p.id ? 'persona-on' : ''}`} data-persona={p.id} aria-pressed={active === p.id}
            title={p.who} aria-describedby={`persona-who-${p.id}`}
            onMouseEnter={() => setHint(p.id)} onFocus={() => setHint(p.id)} onBlur={() => setHint(null)} onClick={() => onPick(p.id)}>{p.title}</button>
        ))}
      </div>
      {PERSONAS.map((p) => <span key={p.id} id={`persona-who-${p.id}`} className="sr-only">{p.who}</span>)}
    </div>
  )
}
