import type { Meta } from '../types'

export function ScoreExplainer({ meta }: { meta: Meta }) {
  const w = meta.default_weights
  const L: Partial<Record<string, string>> = meta.pillar_labels ?? {}
  return (
    <div className="explainer">
      <p>
        The score answers one question: <strong>compared with the other UN member states, how vulnerable does this
        country look on these indicators?</strong> It measures vulnerability, not wealth.
      </p>
      <ol>
        <li>
          <strong>Four pillars; every indicator in exactly one.</strong> {L.economic ?? 'Economic'} (inflation, growth,
          unemployment), {L.fiscal ?? 'Fiscal & external'} (government debt, primary balance, interest
          / revenue, current account, reserves), {L.governance ?? 'Governance'} (the six World Bank WGI estimates) and{' '}
          {L.geopolitical ?? 'Geopolitical exposure'} (security &amp; sanctions, trade &amp; external dependency).
        </li>
        <li>
          <strong>Point everything the same way: higher = riskier.</strong> &quot;Higher is better&quot; indicators
          (growth, reserves, balances, WGI, the Human Development Index) are flipped. Inflation is scored as its distance from{' '}
          {meta.inflation_target}%, because deflation is a risk too.
        </li>
        <li>
          <strong>Percentile ranks, 0–100</strong> for each indicator: <code>(rank − 1) / (n − 1) × 100</code>. Ranks
          use only order, so one hyperinflation outlier can&apos;t squash everyone else. A pillar needs at least half of
          its core indicators; missing ones are skipped, never counted as zero. Economic = inflation, growth,
          unemployment, UNDP&apos;s Human Development Index and GDP growth volatility (10-year standard deviation).
          Fiscal also counts three external-debt indicators when a country reports them (low- and middle-income only),
          but never requires them.
        </li>
        <li>
          <strong>Geopolitical exposure = ½ security + ½ dependency.</strong> Security is the <em>highest</em> of:
          own conflict deaths (log scale, 0 deaths = 0), conflict in land neighbours (capped at {meta.spillover_cap ?? 50}),
          sanctions and arms-embargo severity. Highest, so a war can&apos;t be averaged away by a clean sanctions record.
          Dependency is the <em>average</em> of trade-openness, top-partner and energy-import percentiles: several
          moderate dependencies add up. No dependency data → the pillar is unavailable (security alone made small
          states with missing trade data look safe).
        </li>
        <li>
          <strong>Each pillar becomes a percentile among countries, then the weighted mean.</strong> A pillar's raw value is the
          average of its indicator scores; that average is then ranked against all countries, and because averages bunch up in the middle, a middling
          average can still rank high (Tunisia's economic indicators average 67.5, higher than 89% of countries, so its pillar score is 89). Averaging pulls a
          pillar toward the middle, more so with more indicators; turning pillars into percentiles first makes a 25%
          slider really mean 25%. Defaults: {meta.pillars.map((p) => `${L[p] ?? p} ${Math.round(w[p] * 100)}%`).join(', ')}.
          A country needs at least {meta.min_pillars ?? 3} of the 4 pillars and {Math.round((meta.coverage_threshold ?? 0.8) * 100)}% coverage,
          otherwise it has thin data ({meta.counts.insufficient} of {meta.counts.countries} countries): no official score or rank. Those with at least 2 pillars get a
          provisional score from the pillars they have (the Geopolitical pillar may use the security sub-score alone), placed against the official
          scores without changing any of them; it is hatched on the map and marked &quot;Thin data&quot; in the ranking.
        </li>
      </ol>
      <p>
        <strong>Coverage</strong> shows the share of data-limited indicators available; values more than{' '}
        {meta.stale_after_years} years old are flagged <em>stale</em>. Nothing is interpolated.
      </p>
      <p>
        <strong>Not in the score, on purpose:</strong> regime type, ideology, alliance membership and WTO disputes
        (context only).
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
