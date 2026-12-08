import type { Meta } from '../types'

export function ScoreExplainer({ meta }: { meta: Meta }) {
  const w = meta.default_weights
  return (
    <div className="explainer">
      <p>
        The score answers one question: <strong>compared with the other UN member states, how risky does this
        country look on these indicators?</strong> It is built in five steps.
      </p>
      <ol>
        <li>
          <strong>Indicators in three pillars.</strong> Economic (inflation, GDP growth, government debt, current
          account, reserves), Governance (four World Bank WGI estimates), and Conflict &amp; sanctions. Each uses its
          latest available year, which is always shown.
        </li>
        <li>
          <strong>Point everything the same way: higher = riskier.</strong> Debt is kept as is. For "higher is
          better" indicators (growth, reserves, current account, WGI) we rank the negative. Inflation is scored as
          its distance from {meta.inflation_target}%, because deflation is a risk too: −3% counts like +8%.
        </li>
        <li>
          <strong>Percentile ranks, 0–100.</strong> <code>(rank − 1) / (n − 1) × 100</code>. The indicators are
          in different units (%, months, index points), so they can't be averaged raw. A percentile reads as
          "riskier than X% of countries." We use ranks instead of z-scores because ranks only use order: one
          hyperinflation or war outlier can't squash everyone else toward the middle. The cost is that the size
          of the gaps is lost.
        </li>
        <li>
          <strong>Pillar = mean of the available indicator scores.</strong> Missing indicators are skipped, never
          counted as zero (that would mean "missing = safest").
        </li>
        <li>
          <strong>Overall = weighted mean of the pillars.</strong> Default weights: Economic {Math.round(w.economic * 100)}%,
          Governance {Math.round(w.governance * 100)}%, Conflict &amp; sanctions {Math.round(w.conflict * 100)}%. A
          pillar a country has no data for is dropped, and its weight is spread over the others. The weights are a
          judgment call, so they are sliders: move one and every score and the ranking update live.
        </li>
      </ol>
      <p>
        <strong>Coverage.</strong> Countries with fewer than {Math.round(meta.coverage_threshold * 100)}% of the
        indicators get an "insufficient data" style and no rank. Nothing is interpolated or filled in. Values more
        than {meta.stale_after_years} years old are flagged <em>stale</em>.
      </p>
      <p>
        <strong>Not in the score, on purpose:</strong> regime type, government ideology and alliance membership.
        They are shown for context only. Scoring them would turn an analysis into a political judgment.
      </p>
    </div>
  )
}

export default function AboutScore({ meta, onClose }: { meta: Meta; onClose: () => void }) {
  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div className="modal" role="dialog" aria-modal="true" aria-label="About the score" onClick={(e) => e.stopPropagation()}>
        <header className="panel-head">
          <h2>About the score</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">×</button>
        </header>
        <ScoreExplainer meta={meta} />
        <p className="hint">Full write-up: <a href="https://github.com/ymarrakc/world-risk-dashboard/blob/main/METHODOLOGY.md" target="_blank" rel="noreferrer">METHODOLOGY.md</a></p>
      </div>
    </div>
  )
}
