// "Currencies" rail panel. Information only: never part of the risk score. ECB end-of-day reference rates (not live
// prices), BIS real effective exchange rates and IMF world reserve-currency shares, each with its source and date.
import { useMemo, useState } from 'react'
import {
  CHANGE_KEYS, NOT_AVAILABLE, changeText, changesInBase, coferBars, coferStale, naInBase, rateInBase, rateStale, rateText, reerLine, reerStale,
  rowsForBase, sortRows, sparkInBase, sparkPoints, toneColor, type Base, type FxFile, type FxRow, type SortDir, type SortKey,
} from '../fx'
import Info from './Info'

interface Props {
  doc: FxFile | null
  failed: boolean
  selected: string | null
  nameOf: (iso3: string) => string
  isCountry: (iso3: string) => boolean
  /** fly to a country and open its panel; `wide` keeps a wider view (the euro: Europe, not one country) */
  onPick: (iso3: string, wide?: boolean) => void
}

function Spark({ row, base }: { row: FxRow; base: Base }) {
  const pts = sparkPoints(sparkInBase(row, base), 48, 18)
  return pts
    ? <svg className="fx-spark" viewBox="0 0 48 18" width="48" height="18" role="img" aria-label={`${row.code} weekly rate, last year`}><polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" strokeLinecap="round" /></svg>
    : <span className="muted">{NOT_AVAILABLE}</span>
}

export default function CurrenciesCard({ doc, failed, selected, nameOf, isCountry, onPick }: Props) {
  const [base, setBase] = useState<Base>('USD')
  const [key, setKey] = useState<SortKey>('code')
  const [dir, setDir] = useState<SortDir>('asc')
  const now = useMemo(() => new Date(), [])
  const rows = useMemo(() => (doc ? sortRows(rowsForBase(doc, base), key, dir, base, doc.eur_usd) : []), [doc, base, key, dir])
  if (failed) return <p className="muted">The currency data could not be loaded (fx.json). Nothing is shown rather than a guess.</p>
  if (!doc) return <p className="muted">Loading currencies…</p>

  const sortBy = (k: SortKey) => { if (k === key) setDir(dir === 'asc' ? 'desc' : 'asc'); else { setKey(k); setDir(k === 'code' || k === 'name' ? 'asc' : 'desc') } }
  const th = (k: SortKey, label: string, cls = '') => (
    <th className={cls} scope="col" aria-sort={key === k ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className="fx-th" onClick={() => sortBy(k)} title={`Sort by ${label}`}>{label}{key === k ? (dir === 'asc' ? ' ↑' : ' ↓') : ''}</button>
    </th>
  )
  const stale = rateStale(doc.as_of, now)
  const sel = selected ? reerLine(doc, selected) : null
  const bars = coferBars(doc)
  const maxBar = Math.max(...bars.map((b) => b.value), 1e-9)

  return (
    <div className="fx-panel">
      <p className="fx-head">
        ECB reference rates, end of day, as of <b>{doc.as_of}</b>. Not live prices.{' '}
        <a href={doc.source_url} target="_blank" rel="noreferrer">ECB source ↗</a>
        {stale && <span className="fx-stale" title="The newest ECB rate is more than 7 days old">stale</span>}
        <Info label="exchange rates" sourceId="fx_ecb">
          <p>Euro foreign exchange reference rates published by the ECB once a working day (about 16:00 CET), read through the Frankfurter API.
            They are reference rates, not live or tradable prices.</p>
          <p>The ECB quotes everything against the euro, so a dollar rate is derived: USD/XXX = EUR/XXX divided by EUR/USD. This project computes every change.
            A positive change means the currency gained against the base (one unit of the base buys fewer units of it).</p>
          <p>Not part of the risk score.</p>
        </Info>
      </p>
      <div className="fx-controls">
        <div className="seg" role="group" aria-label="Base currency">
          {(['USD', 'EUR'] as Base[]).map((b) => <button key={b} type="button" className={`seg-btn ${base === b ? 'on' : ''}`} aria-pressed={base === b} onClick={() => setBase(b)}>{b}</button>)}
        </div>
        <span className="muted fx-unit">units of currency per 1 {base}</span>
      </div>
      <div className="fx-scroll">
        <table className="rank-table fx-table">
          <thead><tr>
            {th('code', 'Currency', 'left')}{th('rate', 'Rate')}
            {CHANGE_KEYS.map((c) => <Th key={c.key} k={c.key} label={c.label} title={`Change ${c.long}`} cur={key} dir={dir} sortBy={sortBy} />)}
            <th scope="col"><span className="fx-th plain">1Y trend</span></th>
          </tr></thead>
          <tbody>
            {rows.map((r) => {
              const ch = changesInBase(r, base), na = naInBase(r, base)
              const target = r.main && isCountry(r.main) ? r.main : null
              return (
                <tr key={r.code} className={target ? 'fx-row' : 'fx-row static'} onClick={target ? () => onPick(target, r.code === 'EUR') : undefined}
                  title={target ? `${r.name}: open ${nameOf(target)}${r.code === 'EUR' ? ' (used by the euro area)' : ''}` : `${r.name}: no UN-member country uses it, so there is no country panel`}>
                  <td className="left">
                    {target ? <button type="button" className="fx-code" onClick={(e) => { e.stopPropagation(); onPick(target, r.code === 'EUR') }}>{r.code}</button> : <span className="fx-code">{r.code}</span>}
                    <span className="fx-name">{r.name}</span>
                  </td>
                  <td className="strong">{rateText(rateInBase(r, doc.eur_usd, base))}</td>
                  {CHANGE_KEYS.map((c) => {
                    const t = changeText(ch[c.key], na[c.key])
                    return <td key={c.key} className={`fxp-chg tone-${t.tone}`} style={{ color: toneColor(t.tone) }} title={t.label}>
                      {t.tone === 'na' ? <span className="muted fx-na">{t.text}</span> : <><span aria-hidden="true" className="fx-tri">{t.tri}</span>{t.text}</>}
                    </td>
                  })}
                  <td className="fx-sp"><Spark row={r} base={base} /></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="muted fx-foot">
        {base === 'USD' ? 'The US dollar is the base, so it has no row.' : 'The euro is the base, so it has no row.'} Rates and changes: ECB reference rates via Frankfurter, {doc.as_of}; changes computed by this project.
        Click a row to open the country that issues the currency (the euro opens Germany at a wide view).
        Hong Kong dollar: Hong Kong is not a UN member, so it has no country panel.
      </p>

      <section className="fx-card" aria-label="Real effective exchange rate">
        <h3>Real effective exchange rate (BIS)
          <Info label="real effective exchange rate" sourceId="fx_bis">
            <p>{doc.bis_reer.meaning} A rising REER means the currency became more expensive against its trading partners.</p>
            <p>Monthly, 64 economies, broad basket (2020 = 100). Not part of the risk score.</p>
          </Info>
        </h3>
        <p className="muted fx-small">A REER is the currency&apos;s value against a basket of trading partners&apos; currencies, adjusted for prices.</p>
        {selected && sel
          ? <p className={`fx-reer ${sel.covered ? '' : 'muted'}`}><b>{nameOf(selected)}:</b> {sel.text}{sel.covered && reerStale(doc.bis_reer.as_of, now) && <span className="fx-stale">stale</span>}</p>
          : <p className="muted fx-small">Open a country to see its REER change.</p>}
        <p className="muted fx-small">Source: <a href={doc.bis_reer.source_url} target="_blank" rel="noreferrer">BIS effective exchange rates</a>, latest month {doc.bis_reer.as_of}.</p>
      </section>

      <section className="fx-card" aria-label="World reserve currency shares">
        <h3>World reserve shares (IMF COFER)
          <Info label="reserve currency shares" sourceId="fx_cofer">
            <p>{doc.cofer.meaning}</p>
            <p>These are context only: they say nothing about any one country and do not enter any score. Unallocated reserves are reported separately
              ({doc.cofer.unallocated ? `${doc.cofer.unallocated.value}%` : NOT_AVAILABLE} in {doc.cofer.unallocated?.quarter ?? doc.cofer.quarter}).</p>
          </Info>
        </h3>
        <ul className="fx-bars">
          {bars.map((b) => (
            <li key={b.label} title={b.note}>
              <span className="fx-bl">{b.label}</span>
              <span className="cm-bar"><i style={{ width: `${(100 * b.value) / maxBar}%` }} /></span>
              <span className="fx-bv">{b.value.toFixed(1)}%</span>
            </li>
          ))}
        </ul>
        <p className="muted fx-small">Share of allocated world official reserves, {doc.cofer.quarter}.{coferStale(doc.cofer.quarter, now) && <span className="fx-stale">stale</span>}{' '}
          Source: <a href={doc.cofer.source_url} target="_blank" rel="noreferrer">IMF COFER</a>.</p>
      </section>
    </div>
  )
}

function Th({ k, label, title, cur, dir, sortBy }: { k: SortKey; label: string; title: string; cur: SortKey; dir: SortDir; sortBy: (k: SortKey) => void }) {
  return (
    <th scope="col" aria-sort={cur === k ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className="fx-th" onClick={() => sortBy(k)} title={`${title}. Click to sort`}>{label}{cur === k ? (dir === 'asc' ? ' ↑' : ' ↓') : ''}</button>
    </th>
  )
}
