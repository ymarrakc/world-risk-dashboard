import type { Dataset } from '../types'
import { ScoreExplainer } from './AboutScore'

const REPO = 'https://github.com/ymarrakc/world-risk-dashboard'

export default function HowItWorks({ ds, onBack }: { ds: Dataset; onBack: () => void }) {
  const { meta } = ds
  const nRelations = ds.relations?.relations.length ?? 0
  const nBlocs = ds.alliances?.blocs.length ?? 0
  return (
    <main className="how">
      <button className="link-btn back" onClick={onBack}>← Back to the globe</button>
      <h1>How it works</h1>
      <p className="lede">
        Country risk is scattered across dozens of datasets: the World Bank for macro data, the IMF for debt,
        WGI for governance, UCDP for conflict, official lists for sanctions and blocs. This dashboard pulls them
        into one place, puts them on a common scale, and shows the source and date of every number.
      </p>

      <h2>1. The pipeline</h2>
      <div className="flow">
        {[
          ['Fetch', 'Python modules call each source API (or download the bulk file) with retries and a disk cache. Blocked sources fail loudly instead of being worked around.'],
          ['Join', 'Everything is keyed on ISO 3166-1 alpha-3 codes. Edge cases are handled explicitly: Natural Earth "-99" codes, Kosovo, Taiwan.'],
          ['Score', 'Orient → percentile → 4 pillars (security = highest component) → pillar percentiles → weighted overall. Pure functions with unit tests.'],
          ['Publish', 'Static JSON in web/public/data. No backend: this page is a static site on GitHub Pages.'],
        ].map(([t, d], i) => (
          <div key={t} className="flow-step"><div className="flow-num">{i + 1}</div><h3>{t}</h3><p>{d}</p></div>
        ))}
      </div>

      <h2>2. The score</h2>
      <ScoreExplainer meta={meta} />

      <h2>3. What's on the map</h2>
      <ul>
        <li><strong>{meta.counts.countries} UN member states</strong> are covered: {meta.counts.scored} have an official score and rank, {meta.counts.insufficient} have thin data (a provisional, hatched score and no official rank). Polygons from Natural Earth; {meta.join_report.un_members_as_points ? (meta.join_report.un_members_as_points as string[]).length : 0} small states (e.g. Singapore, Malta, Pacific islands) are drawn as points so every member is clickable.</li>
        <li>Territories that aren't UN members (Kosovo, Taiwan, Palestine, Western Sahara, N. Cyprus, Somaliland, dependencies) are drawn dark grey and not scored. This follows one external convention, UN membership, and is not a judgment on any territory's status.</li>
        {ds.conflict && <li><strong>Conflict layer:</strong> UCDP georeferenced events from {ds.conflict.year}, aggregated to 1° cells, sized by fatalities.</li>}
        {nRelations > 0 && <li><strong>Relations:</strong> {nRelations} sanctions regimes, arms embargoes and WTO trade disputes, fetched from the EU Sanctions Map (EU and UN regimes), OFAC, the UK government and the WTO, each with its source link. Select a country and zoom out (or press World view): related countries get stripes. &quot;/&quot; marks hostile ties (orange = sanctions or arms embargo, red = interstate armed conflict per UCDP); &quot;\&quot; marks shared alliances (one color per bloc the selected country belongs to) or a defence treaty. WTO disputes are listed on the Geopolitics tab, never on the map.</li>}
        {nBlocs > 0 && <li><strong>Blocs:</strong> {nBlocs} organizations; pick one in the Alliance menu (left rail, Map and layers) to highlight its members.</li>}
        <li><strong>Compare mode:</strong> &quot;Compare to…&quot; in a country&apos;s panel opens <code>#/compare/AAA/BBB</code>: two true-scale maps (equal-area projection, one shared km-per-pixel), the scores, the nine key numbers and the ties between the two countries.</li>
        <li><strong>Commodities</strong> (left rail, cube icon): pick one of ten commodities to color the globe by share of world production (Our World in Data / Energy Institute, USGS, FAOSTAT) and list top producers, exporters and importers (CEPII BACI). Informational, never scored.</li>
        <li><strong>Networks</strong> (left rail): trade, commodity, energy, sanctions and alliance links as a 2D graph that replaces the globe, with weighted degree, partner concentration, betweenness and Louvain communities. Edges are annual flows or recorded relationships, not vessel movements.</li>
        <li><strong>Maritime chokepoints &amp; trade routes</strong> (left rail, Map and layers): eleven chokepoints from IMF PortWatch sized by shipping capacity, with the bordering countries&apos; average risk as an outer ring and the countries estimated to depend on each; ten main routes drawn as stylized, hand-drawn lines (not vessel tracks).</li>
        <li><strong>Disruption (what if)</strong> (left rail, lightning icon): close or reduce chokepoints, or cut trade in the network, and see each country&apos;s share of 2024 trade exposed or lost. Countries whose route can&apos;t be assigned are hatched as &quot;not estimated&quot;, never shown as 0%. An exposure estimate, not a forecast; static trade shares, no price effects, no rerouting, no stockpiles.</li>
        <li><strong>US states</strong> (open the United States): State data in the region legend colors the 50 states and DC (Census, BEA, BLS, USDA ERS); click a state for its panel. Information only.</li>
        <li><strong>Contagion</strong> (Networks view, Contagion button, 2D): if a country or a chokepoint is hit, who is hit next, through which links, and how much? A <em>stylized exposure model, not a forecast</em>: each country passes a share α of its hit on to the countries that buy from it, weighted by how much they depend on it (2024 trade shares, BACI). For a chokepoint the first round is exactly the What if exposure; countries without an estimate there are marked &quot;direct hit not estimated&quot;, and their impact is understated (for the UAE at Hormuz it may be overstated). It ignores prices, stocks, rerouting and substitution, and never enters the score.</li>
        <li><strong>Starting views</strong> (&ldquo;View as&rdquo;, bottom right, always visible): three one-click presets; the button of the view on screen is highlighted. <em>Trader</em> colors the globe by crude oil production, opens Commodities and turns on the maritime layer; <em>Macro</em> colors by the Fiscal &amp; external pillar and opens Currencies; <em>Geopolitics</em> opens the Sanctions network and turns on conflict events for the globe. They only use settings that already exist, the address holds the view (a normal shareable link), and they never change the score, the weights or the data.</li>
        <li><strong>Replays</strong> (What if panel, Replays tab): four real past disruptions (Ever Given in the Suez Canal, attacks on shipping in the Red Sea, the Panama Canal drought, EU gas imports from Russia). The map shows the matching What if estimate; a chart shows what was observed (IMF PortWatch daily transits, Eurostat gas imports) with the event period shaded and a 90-day baseline. Side by side, not a check on each other. Shareable with <code>?replay=</code>. Never scored.</li>
        <li><strong>Currencies</strong> (left rail, coin icon): about 30 currencies from the ECB&apos;s end-of-day reference rates (not live prices) with 1-day, 1-month, year-to-date and 1-year changes, a USD / EUR base toggle and a one-year sparkline; two context cards show BIS real effective exchange rates and IMF world reserve-currency shares. Click a row to open the issuing country. Informational, never scored.</li>
        <li><strong>Layout:</strong> the left rail holds every panel (Map and layers with the alliance picker, Networks, What if, Commodities, Currencies, Ranking, Pillar weights); one opens at a time and the open one is remembered; click its icon again to collapse it. The full legend is always shown at the bottom left, with the extra layers that are on listed under it. Controls fade while you drag the globe.</li>
        <li><strong>Links and navigation:</strong> the address keeps the view (Color by, layers, alliance, Networks tab, commodity, disruption scenario, country and tab), so a link or a refresh restores it. Back and Forward step through the countries you opened. Esc closes the innermost thing first: an info popup, a chokepoint panel, a route highlight, the zoomed country view, then the country panel. The <strong>Demo</strong> button in the top bar runs a live demo of 13 steps that changes the real map (Egypt and the Suez Canal as the story); when it ends you get back exactly the view you had.</li>
        <li><strong>Disputed areas</strong> (Natural Earth) are always drawn with light-grey dotted hatching; UN-member borders are unchanged.</li>
      </ul>

      <h2>4. Validation</h2>
      <p>The data and the math are tested, not just the code. Highlights:</p>
      <ul>
        <li><strong>Source fidelity:</strong> for 5 countries, every scored value in the shipped data must exactly equal a fresh, uncached call to the source API.</li>
        <li><strong>Join integrity:</strong> every map polygon must match a country record or appear on an explicit, reviewed list of unscored territories, and every record must have a shape. The test catches the Natural Earth <code>-99</code> codes for France and Norway.</li>
        <li><strong>Score math:</strong> percentiles stay in [0, 100]; raising reserves lowers risk; inflation is symmetric around the target; weights sum to 1; changing weights reorders the ranking as expected; missing values are skipped, not zeroed.</li>
        <li><strong>Browser = pipeline:</strong> a front-end test recomputes every overall score and rank from the pillars and checks them against the pipeline's numbers.</li>
        <li><strong>Staleness and provenance:</strong> every value carries a source and an as-of date; values more than {meta.stale_after_years} years old are flagged ({meta.counts.stale_values} currently).</li>
      </ul>
      <p>Details and results: <a href={`${REPO}/blob/main/VALIDATION.md`} target="_blank" rel="noreferrer">VALIDATION.md</a>.</p>

      <h2>5. Neutrality</h2>
      <ul>
        <li>All political, conflict and sanctions labels come from named external datasets, with source and date shown.</li>
        <li>Conflict parties are named as in UCDP. Sanctions are shown as facts (who, what, when, source), never as justified or unjustified.</li>
        <li>Colors carry no party or national colors: risk measures use one yellow → dark-red scale; relation stripes use a color-blind-checked palette.</li>
      </ul>

      <h2>6. Sources</h2>
      <table className="src-table">
        <thead><tr><th>Used for</th><th>Source</th><th>As of</th><th>License</th></tr></thead>
        <tbody>
          {meta.sources.map((s, i) => (
            <tr key={i}>
              <td>{s.indicator}{s.code ? <span className="muted"> · {s.code}</span> : null}{s.role === 'fallback' ? <span className="muted"> (fallback)</span> : null}</td>
              <td><a href={s.source_url} target="_blank" rel="noreferrer">{s.source}</a></td>
              <td>{s.as_of}</td>
              <td className="muted">{s.license}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="hint">Full list with caveats: <a href={`${REPO}/blob/main/DATA_SOURCES.md`} target="_blank" rel="noreferrer">DATA_SOURCES.md</a> · Code: <a href={REPO} target="_blank" rel="noreferrer">GitHub</a></p>

      <h2>7. Limitations</h2>
      <ul>
        <li>Percentiles are relative: if every country gets worse, scores don't move.</li>
        <li>Latest years differ across countries; stale values are flagged but still used.</li>
        <li>Small and conflict-affected states have the most gaps, which is where risk is often highest.</li>
        <li>Sanctions are scored by severity points per sending authority (UN 2; EU, US, UK 1 each), not by the scope of each regime; US and UK arms embargoes are not captured.</li>
        <li>BRICS, ASEAN, the Arab League and OPEC come from Wikipedia membership tables cross-checked with Wikidata (their official pages refused automated reading); OPEC+ and BRICS partner countries are not shown.</li>
        <li>The Fiscal pillar does not capture reserve-currency status: the United States scores 99 on it.</li>
        <li>Trade disputes are shown for context but not scored: WTO case counts measure how litigious big trading economies are, not risk.</li>
      </ul>
    </main>
  )
}
