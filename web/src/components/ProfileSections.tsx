// Step 3/4: compact economic profile for the Overview (all context, never scored).
import { fmtValue } from '../format'
import { currencyKind, fxChange, fxRank, significantRents } from '../profile'
import { rankSentence } from '../stats'
import type { Country, IndicatorDef } from '../types'
import Info from './Info'

export const SECTOR_IDS = ['agri_share', 'industry_share', 'services_share']
export const RENT_IDS = ['rent_oil', 'rent_gas', 'rent_coal', 'rent_minerals', 'rent_forest']
export const MILITARY_IDS = ['mil_gdp', 'mil_usd']

function Src({ v }: { v?: { source: string; as_of: string } | null }) {
  return v ? <p className="muted">Source: {v.source}, as of {v.as_of}.</p> : null
}

const pctTxt = (x: number) => `${x > 0 ? '+' : ''}${x.toFixed(0)}%`

/** "1 USD = X" and change vs USD over 1, 5, 10 years; notes for euro and US-dollar users. */
export function CurrencyLine({ c, fx, countries }: { c: Country; fx: IndicatorDef | undefined; countries?: Country[] }) {
  const kind = currencyKind(c)
  const v = c.indicators.fx_rate
  const name = c.facts?.currency.join(', ') ?? ''
  if (kind === 'usd') return <div className="facts-line"><span className="muted">Currency:</span> {name} <span className="muted">· uses the US dollar, so there is no exchange rate to track</span></div>
  if (!v) return <div className="facts-line"><span className="muted">Currency:</span> {name || <em className="muted">not listed</em>} <span className="muted">· no official exchange rate published</span></div>
  const h = c.history.fx_rate
  const ch = [1, 5, 10].map((y) => ({ y, c: fxChange(h, y) }))
  const rk = countries ? fxRank(countries, c.iso3) : null
  return (
    <div className="facts-line">
      <span><span className="muted">Currency:</span> {name}</span>
      <span>1 USD = <b>{v.value >= 100 ? Math.round(v.value).toLocaleString('en-US') : v.value.toFixed(v.value < 10 ? 3 : 2)}</b> <span className="muted">({v.year})</span></span>
      {kind === 'euro'
        ? <span className="muted">shared currency (euro): the rate and its changes are the euro&apos;s, not this country&apos;s own</span>
        : <span className="fx-ch">{ch.map(({ y, c: x }) => <span key={y} className={x ? (x.pct < 0 ? 'neg' : 'pos') : 'muted'}>{y}y {x ? pctTxt(x.pct) : '—'}</span>)}</span>}
      {kind === 'own' && rk && <span className="fx-rank">Currency strength (12-month change {pctTxt(rk.pct)}): {rankSentence({ rank: rk.rank, n: rk.n, tied: rk.tied }, rk.year)}</span>}
      <Info label="currency" sourceId="fx_rate">
        <p>{fx?.label ?? 'Official exchange rate'}: local currency units per US dollar, period average. Change vs USD = how much one
          unit of the currency gained or lost in US-dollar terms over 1, 5 and 10 years (negative = it lost value).</p>
        <p>This measures <b>stability</b>, not value per unit: a currency worth little per unit is not weak for that reason.
          The currency-strength rank orders countries with their own currency by the 12-month change (annual averages); rank 1 = largest gain.
          Shared and dollarized currencies get a note instead of a trend.</p>
        <Src v={v} />
      </Info>
    </div>
  )
}

/** Collapsed sections: main exports, key sectors, natural resources, military spending. */
export function ProfileBody({ c, defs }: { c: Country; defs: IndicatorDef[] }) {
  const byId = new Map(defs.map((d) => [d.id, d]))
  const sectors = SECTOR_IDS.map((id) => ({ d: byId.get(id), v: c.indicators[id] })).filter((x) => x.d)
  const rents = significantRents(c, RENT_IDS.filter((id) => byId.has(id)).map((id) => ({ id, label: byId.get(id)!.short ?? byId.get(id)!.label })))
  const milG = c.indicators.mil_gdp, milU = c.indicators.mil_usd
  const ex = c.exports
  return (
    <>
      <div className="prof-block">
        <div className="prof-title">Main exports {ex && <span className="muted">({ex.year}, % of goods exports)</span>}
          <Info label="main exports" sourceId="exports"><p>Top 5 HS chapters by value of goods exports to the world, as a share of all goods exports. Services are not included.</p>
            {ex && <p className="muted">Source: {ex.source}, as of {ex.as_of}.</p>}</Info></div>
        {ex ? ex.items.map((x) => (
          <div key={x.hs} className="prof-row"><span className="prof-name" title={`HS ${x.hs}: ${x.name}`}>{x.name}</span><span className="prof-bar"><i style={{ width: `${Math.min(100, x.share)}%` }} /></span><span className="prof-val">{x.share.toFixed(0)}%</span></div>
        )) : <p className="muted">No UN Comtrade export data available.</p>}
      </div>
      <div className="prof-block">
        <div className="prof-title">Key sectors <span className="muted">(% of GDP, value added)</span>
          <Info label="key sectors" sourceId="agri_share"><p>Agriculture, industry (incl. construction) and services value added as % of GDP. They need not sum to 100 (taxes and subsidies on products are excluded).</p><Src v={sectors[0]?.v} /></Info></div>
        <div className="prof-inline">{sectors.map(({ d, v }) => <span key={d!.id}><span className="muted">{d!.short}</span> {v ? `${v.value.toFixed(0)}%` : '—'}</span>)}
          {sectors[0]?.v && <span className="muted">({sectors[0].v.year})</span>}</div>
      </div>
      <div className="prof-block">
        <div className="prof-title">Natural resources <span className="muted">(rents, % of GDP)</span>
          <Info label="natural resources" sourceId="rent_oil"><p>Natural resource rents: the value of extraction minus its cost, as % of GDP (World Bank). Only items of at least 1% of GDP are shown, largest first, at most four. The World Bank series ends in 2021, so these are flagged stale.</p>
            <Src v={rents[0]?.v} /></Info></div>
        {rents.length ? <div className="prof-inline">{rents.map((r) => <span key={r.id}><span className="muted">{r.label}</span> {r.v!.value.toFixed(1)}%</span>)}
          <span className="muted">({rents[0].v!.year})</span></div> : <p className="muted">No resource rent of 1% of GDP or more.</p>}
      </div>
      <div className="prof-block">
        <div className="prof-title">Military spending <span className="muted">(context, not scored)</span>
          <Info label="military spending" sourceId="mil_gdp"><p>Military expenditure as % of GDP and in current US$. <b>Context only, not part of the score.</b> Only the latest year is shown.</p>
            <p>Information from the Stockholm International Peace Research Institute (SIPRI), https://www.sipri.org/databases/milex (via the World Bank).</p><Src v={milG} /></Info></div>
        {milG || milU ? <div className="prof-inline">{milG && <span>{milG.value.toFixed(1)}% of GDP</span>}{milU && <span>{fmtValue(milU.value, 'US$')}</span>}
          <span className="muted">({(milG ?? milU)!.year})</span></div> : <p className="muted">Not reported.</p>}
      </div>
    </>
  )
}
