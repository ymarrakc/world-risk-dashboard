// "Commodities" tab in the sidebar (collapsed by default). Informational only: never part of the score.
import { COMMODITY_NONE, COMMODITY_RAMP, commodityBinLabels, pctText, type CommodityDoc, type ProfilesFile, type Ranked } from '../commodities'
import { useSessionOpen } from '../ui'
import Info from './Info'

interface Props {
  profiles: ProfilesFile | null
  commodityId: string
  setCommodityId: (id: string) => void
  doc: CommodityDoc | null
  nameOf: (iso3: string) => string
  isCountry: (iso3: string) => boolean
  onSelect: (iso3: string) => void
  /** called the first time the tab is opened (lazy data load) */
  onOpen?: () => void
  /** shown inside a rail panel: always open, no own header */
  embedded?: boolean
  /** US commodities: the top states and their share of the US (value-based; loaded lazily) */
  usStates?: { label: string; year: number | string | null; rows: { id: string; name: string; share: number }[] } | null
}

function RankList({ title, rows, nameOf, isCountry, onSelect, note }: {
  title: string; rows: Ranked[]; nameOf: (c: string) => string; isCountry: (c: string) => boolean; onSelect: (c: string) => void; note?: string
}) {
  if (!rows.length) return null
  const max = Math.max(...rows.map((r) => r.share ?? 0), 1e-9)
  return (
    <div className="cm-list">
      <div className="cm-list-title">{title}{note && <span className="muted"> · {note}</span>}</div>
      <ol>
        {rows.map((r) => (
          <li key={r.iso3}>
            {isCountry(r.iso3)
              ? <button type="button" className="cm-row" onClick={() => onSelect(r.iso3)} title={`Focus ${nameOf(r.iso3)}`}>
                  <span className="cm-rank">{r.rank}</span><span className="cm-name">{nameOf(r.iso3)}</span>
                  <span className="cm-bar"><i style={{ width: `${(100 * (r.share ?? 0)) / max}%` }} /></span><span className="cm-val">{pctText(r.share)}</span>
                </button>
              : <span className="cm-row static" title="Not a UN member state: not on the scored map">
                  <span className="cm-rank">{r.rank}</span><span className="cm-name">{nameOf(r.iso3)}</span>
                  <span className="cm-bar"><i style={{ width: `${(100 * (r.share ?? 0)) / max}%` }} /></span><span className="cm-val">{pctText(r.share)}</span>
                </span>}
          </li>
        ))}
      </ol>
    </div>
  )
}

export function CommodityLegend({ doc, onBack }: { doc: CommodityDoc | null; onBack: () => void }) {
  const labels = commodityBinLabels()
  return (
    <div className="legend compact cm-legend" aria-label="Commodity legend">
      <div className="legend-line">
        <span className="legend-title">{doc ? `${doc.label}: share of world production (${doc.production.year})` : 'Loading commodity…'}</span>
      </div>
      <div className="legend-sub cm-ramp">
        {COMMODITY_RAMP.map((c, i) => <i key={c} className="swatch" title={labels[i]} style={{ background: c }} />)}
        <span className="muted">low → high</span> <i className="swatch" style={{ background: COMMODITY_NONE }} /> <span className="muted">no data</span>
        {doc && <Info label="commodity map" sourceId="commodities"><p>Countries colored by their share of world {doc.label.toLowerCase()} production in {doc.production.year},
          in seven bins: {labels.join(', ')}. Countries without a published value are grey (&quot;no data&quot;), never zero.</p>
          <p className="muted">Source: {doc.production.source}, {doc.production.license}. Informational only: not part of the risk score.</p></Info>}
      </div>
      <div className="legend-sub"><button type="button" className="link-btn small" onClick={onBack}>Back to risk score</button></div>
    </div>
  )
}

export default function CommoditiesCard(p: Props) {
  const embedded = p.embedded
  const [openRaw, setOpen] = useSessionOpen('commodities')
  // inside a rail panel the card is always open and its own header is hidden (the panel has the title)
  const open = !!embedded || openRaw
  const doc = p.doc
  return (
    <section className={`card collapsible ${open ? 'open' : ''}`} aria-label="Commodities">
      <button type="button" className="coll-head" aria-expanded={open} onClick={() => { if (!open) p.onOpen?.(); setOpen(!open) }}>
        <span className="acc-caret">{open ? '▾' : '▸'}</span><h2>Commodities</h2>
        {p.commodityId && doc && <span className="muted small">{doc.label}</span>}
      </button>
      {open && (
        <div className="coll-body cm-body">
          <label className="ctl cm-select">
            <span>Commodity</span>
            <select value={p.commodityId} onChange={(e) => p.setCommodityId(e.target.value)} aria-label="Commodity">
              <option value="">None (risk map)</option>
              {(p.profiles?.commodities ?? []).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </label>
          {!p.profiles && <p className="muted small">Loading commodity data…</p>}
          {p.commodityId && !doc && <p className="muted small">Loading…</p>}
          {doc && (
            <>
              <RankList title={`Top 10 producers, ${doc.production.year}`} rows={doc.production.rows.slice(0, 10)} nameOf={p.nameOf}
                isCountry={p.isCountry} onSelect={p.onSelect} note="share of world output" />
              <RankList title={`Top exporters, ${doc.trade.year}`} rows={doc.trade.exporters.slice(0, 5)} nameOf={p.nameOf}
                isCountry={p.isCountry} onSelect={p.onSelect} note="share of world export value" />
              <RankList title={`Top importers, ${doc.trade.year}`} rows={doc.trade.importers.slice(0, 5)} nameOf={p.nameOf}
                isCountry={p.isCountry} onSelect={p.onSelect} note="share of world import value" />
              {p.usStates && p.usStates.rows.length > 0 && (
                <div className="cm-list">
                  <div className="cm-list-title">Within the United States, by state, {p.usStates.year}{' '}
                    <Info label="US states" sourceId="us_states"><p>{p.usStates.label}: each state&apos;s share of the sum over the 50 states and DC.
                      Measured in dollars, not volumes (EIA and NASS volume data need an API key). Open the United States to see every state.</p></Info></div>
                  <ol>{p.usStates.rows.map((r, i) => (
                    <li key={r.id}><span className="cm-row static"><span className="cm-rank">{i + 1}</span><span className="cm-name">{r.name}</span>
                      <span className="cm-bar"><i style={{ width: `${(100 * r.share) / p.usStates!.rows[0].share}%` }} /></span><span className="cm-val">{(r.share * 100).toFixed(r.share < 0.1 ? 1 : 0)}%</span></span></li>))}</ol>
                </div>
              )}
              <div className="hint">
                Production: {doc.production.source} ({doc.production.year}, {doc.production.license}). Trade: {doc.trade.source} ({doc.trade.year}, HS {doc.trade.hs6.join(', ')}).{' '}
                <Info label="commodity data" sourceId="commodities"><p>Production in {doc.unit}{doc.production.note ? `; ${doc.production.note}` : ''}.
                  {doc.production.withheld.length > 0 && ` Withheld by the source ("W", shown as no data): ${doc.production.withheld.map((w) => p.nameOf(w.iso3)).join(', ')}.`}</p>
                  <p>Exporters and importers rank by trade value; a country is a net exporter when its exports of these HS codes exceed its imports.</p>
                  <p><b>Informational only.</b> Commodity metrics never enter the risk score, to avoid double-counting with the Fiscal &amp; external and Geopolitical exposure pillars.</p></Info>
              </div>
            </>
          )}
          {!p.commodityId && p.profiles && <p className="muted small">Pick a commodity to color the globe by share of world production. Informational only: not part of the risk score.</p>}
        </div>
      )}
    </section>
  )
}
