// Country panel: "Network metrics" for the network currently shown (only while Networks is on). Informational only.
import { communityColor, fmtUsd, type NetDoc } from '../network'
import type { Country } from '../types'
import { Section } from './CountryPanel'
import Info from './Info'

function rankOf(values: number[], v: number, higherFirst: boolean): { rank: number; n: number } {
  return { rank: 1 + values.filter((x) => (higherFirst ? x > v : x < v)).length, n: values.length }
}

export default function NetworkMetricsSection({ c, doc, removed, onToggleRemove }: { c: Country; doc: NetDoc | null; removed?: boolean; onToggleRemove?: () => void }) {
  const m = doc?.metrics[c.iso3]
  const all = Object.values(doc?.metrics ?? {})
  const val = (v: number) => (doc?.unit === 'US$' ? fmtUsd(v) : `${+v.toFixed(2)} ${doc?.unit ?? ''}`)
  const summary = !doc ? 'loading…' : !m ? `not in the ${doc.label} network` : `${doc.label} · weighted degree ${val(m.deg)}`
  return (
    <Section title="Network metrics" persist="network-metrics" summary={summary}>
      {!doc ? <p className="muted">Loading…</p> : !m ? <p className="muted">no data: {c.name} has no edge in the {doc.label} network ({doc.year}).</p> : (
        <>
          <div className="hint">{doc.label} network, {doc.year} · {doc.source} · informational only, never scored.{' '}
            <Info label="network metrics" sourceId="networks">
              <p><b>Weighted degree</b> = sum of edge weights: total volume through the country (in = received / imported, out = sent / exported).</p>
              <p><b>Partner concentration (HHI)</b> = sum of squared partner shares (0–1): squaring makes one dominant partner count far more than many small ones, so it measures exposure to a single counterparty.</p>
              <p><b>Betweenness</b> = share of weighted shortest paths through the country, distance = 1 / weight (strong ties are short): hubs and brokers score high.</p>
              <p><b>Community</b> = Louvain modularity group (trade networks only).</p>
              <p className="muted">Computed on all {doc.edges_total.toLocaleString('en-US')} edges. Ranks: volume and betweenness, #1 = largest; concentration, #1 = least concentrated.</p></Info></div>
          <ul className="plain net-metrics">
            {doc.directed && <li><span className="muted">Weighted degree, out / in:</span> {val(m.deg_out)} / {val(m.deg_in)}</li>}
            <li><span className="muted">Weighted degree, total:</span> <b>{val(m.deg)}</b> <span className="muted">· #{rankOf(all.map((x) => x.deg), m.deg, true).rank} of {all.length}</span></li>
            <li><span className="muted">Partner concentration (HHI):</span> {m.hhi == null ? 'no data' : <><b>{m.hhi.toFixed(2)}</b> <span className="muted">· #{rankOf(all.filter((x) => x.hhi != null).map((x) => x.hhi!), m.hhi, false).rank} of {all.filter((x) => x.hhi != null).length} (lowest first)</span></>}</li>
            <li><span className="muted">Betweenness:</span> <b>{m.btw.toFixed(3)}</b> <span className="muted">· #{rankOf(all.map((x) => x.btw), m.btw, true).rank} of {all.length}</span></li>
            {m.community != null && <li><span className="muted">Community:</span> <i className="swatch" style={{ background: 'transparent', border: `2px solid ${communityColor(m.community)}` }} /> {m.community + 1}
              {' '}<span className="muted">of {new Set(all.map((x) => x.community)).size}</span></li>}
          </ul>
          {onToggleRemove && <button type="button" className="link-btn small" onClick={onToggleRemove}
            title="What if: remove this country from the trade network and see who loses (Disruption card)">{removed ? `Restore ${c.name} (what if)` : 'Remove from trade network (what if)'}</button>}
        </>
      )}
    </Section>
  )
}
