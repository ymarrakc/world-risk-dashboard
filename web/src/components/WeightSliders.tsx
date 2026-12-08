import { normalizeWeights, PILLARS } from '../score'
import { useSessionOpen } from '../ui'
import Info from './Info'
import type { PillarId, Weights } from '../types'

const LABEL: Record<PillarId, string> = {
  economic: 'Economic',
  governance: 'Governance',
  conflict: 'Conflict & sanctions',
}

interface Props {
  weights: Weights
  defaults: Weights
  onChange: (w: Weights) => void
  conflictAvailable: boolean
  onAbout: () => void
}

export default function WeightSliders({ weights, defaults, onChange, conflictAvailable, onAbout }: Props) {
  let norm: Weights | null = null
  try { norm = normalizeWeights(weights) } catch { norm = null }
  const [open, setOpen] = useSessionOpen('weights')
  return (
    <section className={`card collapsible ${open ? 'open' : ''}`} aria-label="Risk weights">
      <button type="button" className="coll-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="acc-caret">{open ? '▾' : '▸'}</span><h2>Pillar weights</h2>
      </button>
      {open && (
        <div className="coll-body">
          {PILLARS.map((p) => (
            <label key={p} className="slider-row">
              <span className="slider-label">{LABEL[p]}{p === 'conflict' && !conflictAvailable ? ' (no data yet)' : ''}</span>
              <input
                type="range" min={0} max={100} step={1}
                value={Math.round(weights[p] * 100)}
                onChange={(e) => onChange({ ...weights, [p]: Number(e.target.value) / 100 })}
                aria-label={`${LABEL[p]} weight`}
              />
              <span className="slider-value">{norm ? `${Math.round(norm[p] * 100)}%` : '—'}</span>
            </label>
          ))}
          <div className="row-gap coll-foot">
            <button className="link-btn" onClick={onAbout}>About the score</button>
            <button className="link-btn" onClick={() => onChange({ ...defaults })}>Reset</button>
            <Info label="weights" sourceId="score"><p>Weights are normalized to sum to 100%. Moving a slider recomputes every score and the ranking live.</p></Info>
            {!norm && <strong className="warn-text">All weights are zero: set at least one above zero.</strong>}
          </div>
        </div>
      )}
    </section>
  )
}
