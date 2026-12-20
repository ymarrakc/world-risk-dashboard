// Country panel: collapsed "Commodities" section (same style as Energy). Informational only: never scored.
import { useMemo } from 'react'
import { hhiLabelText, pctText, rankLowest, type ProfilesFile } from '../commodities'
import { hsShort } from '../hsShort'
import { median, rankSentence } from '../stats'
import type { Country } from '../types'
import { Section } from './CountryPanel'
import Info from './Info'
import PositionBar from './PositionBar'

const RENT_LABEL: Record<string, string> = { oil: 'Oil', gas: 'Gas', coal: 'Coal', minerals: 'Minerals', forest: 'Forest' }

function Metric({ label, value, unit, all, lo, hi, year, name, children }: {
  label: string; value: number | null | undefined; unit: string; all: (number | null | undefined)[]; lo: number; hi: number; year?: number
  name: string; children: React.ReactNode
}) {
  const vals = all.filter((x): x is number => x != null)
  const med = vals.length ? median(vals) : null
  return (
    <div className="prof-block cm-metric">
      <div className="prof-title">{label} {children}</div>
      {value == null ? <p className="muted">no data</p> : (
        <>
          <div className="cm-metric-val">{unit === 'hhi' ? value.toFixed(2) : unit === 'share' ? pctText(value) : `${value.toFixed(1)}% of GDP`}</div>
          <PositionBar value={unit === 'pct' ? value : value * (unit === 'share' ? 100 : 1)} lo={lo} hi={hi} fixed unit={unit === 'hhi' ? 'index (0-1)' : '%'}
            worldMedian={med == null ? null : unit === 'share' ? med * 100 : med} groupMedian={null} groupLabel={null} countryName={name} />
          <div className="ind-meta"><span className="rank-line">{rankSentence(rankLowest(all, value), year)}</span></div>
        </>
      )}
    </div>
  )
}

export default function CommoditiesSection({ c, profiles }: { c: Country; profiles: ProfilesFile | null }) {
  const p = profiles?.countries[c.iso3] ?? null
  const all = useMemo(() => Object.values(profiles?.countries ?? {}), [profiles])
  const ex = p?.exports ?? null
  const src = profiles?.sources
  const summary = !profiles ? 'loading…' : ex
    ? `commodities ${pctText(ex.commodity_share)} of exports · ${ex.hhi_label}${ex.dependent ? ' · commodity-dependent' : ''}`
    : 'no data'
  return (
    <Section title="Commodities" persist="commodities" summary={summary}>
      {!profiles ? <p className="muted">Loading commodity data…</p> : (
        <>
          <div className="hint">Informational only: not part of the risk score.{' '}
            <Info label="commodities and the score" sourceId="commodities"><p>{profiles.note}</p></Info></div>
          <div className="prof-block">
            <div className="prof-title">Top export groups <span className="muted">({ex?.year ?? '—'}, % of merchandise exports)</span>
              <Info label="export groups" sourceId="commodities"><p>The five largest HS chapters (2-digit product groups) in the country&apos;s merchandise exports, with their broad class
                (Energy, Metals and minerals, Agriculture, Manufactures, Other).</p>
                {src && <p className="muted">Source: {src.exports.source}, {src.exports.year}, {src.exports.license}.</p>}</Info></div>
            {ex ? ex.top5.map((x) => (
              <div key={x.hs} className="prof-row">
                <span className="prof-name">{hsShort(x.hs, `HS ${x.hs}`)} <span className="cm-class">{x.class}</span></span>
                <span className="prof-bar"><i style={{ width: `${Math.min(100, x.share * 100)}%` }} /></span><span className="prof-val">{pctText(x.share)}</span>
              </div>
            )) : <p className="muted">no data</p>}
          </div>
          <Metric label="Commodity share of exports" value={ex?.commodity_share} unit="share" all={all.map((q) => q.exports?.commodity_share)} lo={0} hi={100} year={ex?.year} name={c.name}>
            {ex?.dependent && <span className="badge" title="Commodities above 60% of merchandise exports (UNCTAD convention)">commodity-dependent</span>}
            <Info label="commodity share" sourceId="commodities"><p>Energy + metals and minerals + agriculture, as a share of merchandise exports. Above 60% a country is
              &quot;commodity-dependent&quot; by the UNCTAD convention. Classes are an HS-chapter approximation of UNCTAD&apos;s commodity groups.
              Rank 1 = the lowest share (least exposed).</p>{src && <p className="muted">Source: {src.exports.source}, {src.exports.year}.</p>}</Info>
          </Metric>
          <Metric label="Export concentration (HHI)" value={ex?.hhi} unit="hhi" all={all.map((q) => q.exports?.hhi)} lo={0} hi={1} year={ex?.year} name={c.name}>
            {ex && <span className="muted"> · {hhiLabelText(ex.hhi_label)}</span>}
            <Info label="export concentration" sourceId="commodities"><p>Herfindahl-Hirschman Index: the sum of the squared shares of every HS chapter in
              merchandise exports, from 0 (spread over many products) to 1 (a single product). Squaring makes one dominant product count far more than many small
              ones, so it measures exposure to a single product. Rank 1 = the least concentrated.</p>{src && <p className="muted">Source: {src.exports.source}, {src.exports.year}.</p>}</Info>
          </Metric>
          <Metric label="Natural resource rents" value={p?.rents?.total?.value} unit="pct" all={all.map((q) => q.rents?.total?.value)} lo={0} hi={30} year={p?.rents?.total?.year} name={c.name}>
            <Info label="resource rents" sourceId="commodities"><p>Total natural resource rents (oil, gas, coal, minerals, forest): the value of extraction minus its cost, as % of GDP.
              Rank 1 = the lowest rents. The World Bank series ends in 2021, so these values are flagged stale.</p>
              {src && <p className="muted">Source: {src.rents.source} ({src.rents.codes.total?.code}), {src.rents.license}.</p>}</Info>
          </Metric>
          {p?.rents && (
            <div className="prof-inline cm-rents">
              {(Object.keys(RENT_LABEL) as (keyof typeof RENT_LABEL)[]).map((k) => {
                const r = p.rents![k as 'oil']
                return <span key={k}><span className="muted">{RENT_LABEL[k]}</span> {r ? `${r.value.toFixed(1)}%` : 'no data'}</span>
              })}
              {p.rents.total && <span className={`muted ${p.rents.total.stale ? 'stale' : ''}`}>({p.rents.total.year}{p.rents.total.stale ? ', stale' : ''})</span>}
            </div>
          )}
          <div className="prof-block">
            <div className="prof-title">Top-10 world producer of
              <Info label="top producer" sourceId="commodities"><p>Commodities among the ten selected (crude oil, natural gas, coal, copper, lithium, cobalt, rare earths,
                wheat, soybeans, maize) where this country ranks in the world top 10 by production.</p></Info></div>
            {p?.top10_producer.length ? (
              <ul className="plain cm-top10">
                {p.top10_producer.map((t) => <li key={t.commodity}>{t.label} <span className="muted">#{t.rank} · {pctText(t.share)} of world output ({t.year}) · {t.source.split(' (')[0].split(',')[0]}</span></li>)}
              </ul>
            ) : <p className="muted">None of the ten tracked commodities.</p>}
          </div>
        </>
      )}
    </Section>
  )
}
