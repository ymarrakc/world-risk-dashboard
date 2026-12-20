// Step 3/4: compact economic profile for the Overview (all context, never scored).
import { useContext } from 'react'
import { changeText, ecbRowFor, FxContext, rateStale, rateText as fxRateText, type FxFile } from '../fx'
import { fmtValue } from '../format'
import { hsShort } from '../hsShort'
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

const rateTxt = (x: number) => (x >= 100 ? Math.round(x).toLocaleString('en-US') : x.toFixed(x < 10 ? 3 : 2))

/** Stage 1.3: one-line currency summary, e.g. "Algerian dinar · 1 USD = 132 · 1y +2%"; the 5- and 10-year
 *  changes and the currency-strength rank sit behind the ⓘ. Notes for euro and US-dollar users. */
/** "ECB: 1 USD = 161.50 JPY · 1y ▼3.55% (2026-12-18)": the latest ECB reference rate and its one-year change, only when the
 *  currency is covered (about 30 currencies); the date is on every number and nothing is filled in. */
function EcbRate({ doc, iso3 }: { doc: FxFile | null; iso3: string }) {
  const row = ecbRowFor(doc, iso3)
  if (!doc || !row) return null
  const y1 = changeText(row.changes_usd.y1, row.na_usd.y1)
  const stale = rateStale(row.as_of, new Date())
  return (
    <span className="ecb-rate"> · <span className="muted">ECB:</span> 1 USD = <b>{fxRateText(row.rate_usd)}</b> {row.code}{' '}
      <span className="muted">· 1y</span> {y1.tone === 'na' ? <span className="muted">{y1.text}</span> : <span title={y1.label}><span aria-hidden="true">{y1.tri}</span> {y1.text}</span>}{' '}
      <span className="muted">({row.as_of}, end of day{stale ? ', stale' : ''})</span></span>
  )
}

export function CurrencyLine({ c, fx, countries }: { c: Country; fx: IndicatorDef | undefined; countries?: Country[] }) {
  const doc = useContext(FxContext)
  const kind = currencyKind(c)
  const v = c.indicators.fx_rate
  const name = c.facts?.currency.join(', ') ?? ''
  if (kind === 'usd') return <div className="facts-line one-line"><span><span className="muted">Currency:</span> {name} <span className="muted">· uses the US dollar, so there is no exchange rate to track</span></span></div>
  if (!v) return <div className="facts-line one-line"><span><span className="muted">Currency:</span> {name || <em className="muted">not listed</em>} <span className="muted">· no official exchange rate published</span><EcbRate doc={doc} iso3={c.iso3} /></span></div>
  const h = c.history.fx_rate
  const ch = [1, 5, 10].map((y) => ({ y, c: fxChange(h, y) }))
  const rk = countries ? fxRank(countries, c.iso3) : null
  const y1 = ch[0].c
  return (
    <div className="facts-line one-line currency-line">
      <span><span className="muted">Currency:</span> {name} · 1 USD = <b>{rateTxt(v.value)}</b> <span className="muted">({v.year})</span>
        {kind === 'euro' ? <span className="muted"> · shared currency (euro)</span>
          : <> · <span className={y1 ? (y1.pct < 0 ? 'neg' : 'pos') : 'muted'}>1y {y1 ? pctTxt(y1.pct) : '—'}</span></>}
        <EcbRate doc={doc} iso3={c.iso3} /></span>
      <Info label="currency" sourceId="fx_rate">
        <p>{fx?.label ?? 'Official exchange rate'}: local currency units per US dollar, period average. Change vs USD = how much one
          unit of the currency gained or lost in US-dollar terms (negative = it lost value).</p>
        {kind === 'euro'
          ? <p>Shared currency (euro): the rate and its changes are the euro&apos;s, not this country&apos;s own.</p>
          : <p>Change vs USD: {ch.map(({ y, c: x }) => `${y}y ${x ? pctTxt(x.pct) : '—'}`).join(' · ')}.</p>}
        {kind === 'own' && rk && <p><b>Currency strength</b> (12-month change {pctTxt(rk.pct)}): {rankSentence({ rank: rk.rank, n: rk.n, tied: rk.tied }, rk.year)}.
          Rank 1 = largest gain among countries with their own currency (annual averages).</p>}
        {ecbRowFor(doc, c.iso3) && <p>ECB line: the latest end-of-day ECB reference rate (derived against the US dollar) and its change over one year. It is not a live price.
          Source and date are on the Currencies panel and the Sources page.</p>}
        <p>This measures <b>stability</b>, not value per unit: a currency worth little per unit is not weak for that reason.
          Shared and dollarized currencies get a note instead of a trend.</p>
        <Src v={v} />
      </Info>
    </div>
  )
}

/** One-line preview for the collapsed Economic profile section. */
export function profilePreview(c: Country): string {
  const top = c.exports?.items[0]
  return top ? `top export: ${hsShort(top.hs, top.name)} (${top.share.toFixed(0)}%)` : 'sectors, resources, military spending'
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
      {ex && ex.items.length > 0 && (
        <div className="prof-block">
          <div className="prof-title">Main exports <span className="muted">({ex.year}, % of goods exports)</span>
            <Info label="main exports" sourceId="exports"><p>Top 5 HS chapters by value of goods exports to the world, as a share of all goods exports. Services are not included.</p>
              <p className="muted">Source: {ex.source}, as of {ex.as_of}.</p></Info></div>
          {ex.items.map((x) => (
            <div key={x.hs} className="prof-row">
              <span className="prof-name">{hsShort(x.hs, x.name)} <Info label={`HS ${x.hs}`} sourceId="exports" placement="up"><p>HS chapter {x.hs}: {x.name}</p></Info></span>
              <span className="prof-bar"><i style={{ width: `${Math.min(100, x.share)}%` }} /></span><span className="prof-val">{x.share.toFixed(0)}%</span></div>
          ))}
        </div>
      )}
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
