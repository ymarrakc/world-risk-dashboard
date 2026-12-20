import { normalizeWeights, PILLARS } from '../score'
import { useSessionOpen } from '../ui'
import type { PillarId, Weights } from '../types'
import Info from './Info'

interface Props {
  weights: Weights
  defaults: Weights
  labels: Record<PillarId, string>
  onChange: (w: Weights) => void
  onAbout: () => void
}

/** Weights for every pillar except `p`, which gets all of it (others set to 0). */
export function soloWeights(p: PillarId): Weights {
  return Object.fromEntries(PILLARS.map((q) => [q, q === p ? 1 : 0])) as Weights
}

export default function WeightSliders({ weights, defaults, labels, onChange, onAbout, embedded }: Props & { embedded?: boolean }) {
  let norm: Weights | null = null
  try { norm = normalizeWeights(weights) } catch { norm = null }
  const [openRaw, setOpen] = useSessionOpen('weights')
  // inside a rail panel the card is always open and its own header is hidden (the panel has the title)
  const open = !!embedded || openRaw
  return (
    <section className={`card collapsible ${open ? 'open' : ''}`} aria-label="Risk weights">
      <button type="button" className="coll-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="acc-caret">{open ? '▾' : '▸'}</span><h2>Pillar weights</h2>
      </button>
      {open && (
        <div className="coll-body">
          {PILLARS.map((p) => (
            <div key={p} className="slider-row four">
              <span className="slider-label" title={labels[p]}>{labels[p]}</span>
              <input
                type="range" min={0} max={100} step={1}
                value={Math.round(weights[p] * 100)}
                onChange={(e) => onChange({ ...weights, [p]: Number(e.target.value) / 100 })}
                aria-label={`${labels[p]} weight`}
              />
              <span className="slider-value">{norm ? `${Math.round(norm[p] * 100)}%` : '—'}</span>
              <button type="button" className="solo-btn" title={`Score on ${labels[p]} only (others set to 0)`}
                aria-label={`Solo ${labels[p]}`} onClick={() => onChange(soloWeights(p))}>Solo</button>
            </div>
          ))}
          <div className="row-gap coll-foot">
            <button className="link-btn" onClick={onAbout}>About the score</button>
            <button className="link-btn" onClick={() => onChange({ ...defaults })}>Reset</button>
            <Info label="weights" sourceId="score"><p>Each % is the slider&apos;s share after normalizing to 100%. Pillars are percentiles among countries, so a weight means what it says. Moving a slider re-scores and re-ranks every country live.</p></Info>
            {!norm && <strong className="warn-text">All weights are zero: set at least one above zero.</strong>}
          </div>
        </div>
      )}
    </section>
  )
}
