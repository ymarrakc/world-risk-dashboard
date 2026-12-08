import { normalizeWeights, PILLARS } from '../score'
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
  return (
    <section className="card" aria-label="Risk weights">
      <div className="card-head">
        <h2>Pillar weights</h2>
        <div className="row-gap">
          <button className="link-btn" onClick={onAbout}>About the score</button>
          <button className="link-btn" onClick={() => onChange({ ...defaults })}>Reset</button>
        </div>
      </div>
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
      <p className="hint">
        Weights are normalized to sum to 100%. Moving a slider recomputes every score and the ranking live.
        {!norm && <strong> All weights are zero: set at least one above zero.</strong>}
      </p>
    </section>
  )
}
