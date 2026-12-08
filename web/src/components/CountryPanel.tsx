import { useMemo } from 'react'
import { RELATION_COLORS } from '../colors'
import { compact, fmtValue, pct } from '../format'
import type { Scored } from '../score'
import {
  groupMedian, indicatorRank, latestValues, median, medianHistory, peerGroup, rankInfo, scaleDomain,
  type PeerGroup,
} from '../stats'
import type {
  AlliancesFile, Country, IndicatorDef, Meta, Migration, MigrationLink, PillarId, Relation, RelationsFile,
} from '../types'
import Info from './Info'
import PositionBar from './PositionBar'
import TrendChart from './TrendChart'

export type Tab = 'overview' | 'economy' | 'governance' | 'conflict' | 'geopolitics' | 'alliances'

interface Props {
  country: Country
  countries: Country[]
  meta: Meta
  scored: Scored | undefined
  relations: RelationsFile | null
  alliances: AlliancesFile | null
  nameOf: (code: string) => string
  tab: Tab
  setTab: (t: Tab) => void
  onClose: () => void
}

const PILLAR_LABEL: Record<PillarId, string> = {
  economic: 'Economic', governance: 'Governance', conflict: 'Conflict & sanctions',
}
const SENDER_LABEL: Record<string, string> = {
  UN: 'UN Security Council', EU: 'European Union', USA: 'United States', GBR: 'United Kingdom',
}
const TYPE_LABEL: Record<string, string> = {
  sanction: 'Sanctions', embargo: 'Embargoes', trade_dispute: 'Trade disputes', armed_conflict: 'Armed conflict',
}
const BLOC_TYPE_LABEL: Record<string, string> = {
  military_alliance: 'Military alliance', economic_bloc: 'Economic / trade bloc',
  political_forum: 'Political / diplomatic forum', commodity_cartel: 'Commodity cartel',
}

function SourceLink({ url, source, asOf }: { url: string; source: string; asOf?: string | null }) {
  return (
    <a className="source" href={url} target="_blank" rel="noreferrer">
      {source}{asOf ? ` · as of ${asOf}` : ''}
    </a>
  )
}

function Bar({ value }: { value: number | null }) {
  return (
    <div className="bar-track" aria-hidden>
      {value !== null && <div className="bar-fill" style={{ width: `${Math.max(1.5, value)}%` }} />}
    </div>
  )
}

export function scaleLabel(def: IndicatorDef): string {
  return def.help?.scale ?? def.unit
}

export function rankText(r: { rank: number; n: number; betterThan: number; tied?: number }): string {
  const tie = r.tied ? ` · tied with ${r.tied} other${r.tied > 1 ? 's' : ''}` : ''
  return `Rank #${r.rank} of ${r.n}${tie} · better than ${r.betterThan}% of countries`
}

const DIRECTION_TEXT: Record<string, string> = {
  higher_worse: 'Higher = more risk.',
  higher_better: 'Higher = less risk.',
  distance_from_target: 'Risk = distance from 2.5%, in either direction.',
}

function IndicatorRow({ def, country, countries, peer }: { def: IndicatorDef; country: Country; countries: Country[]; peer: PeerGroup | null }) {
  const v = country.indicators[def.id]
  const values = useMemo(() => latestValues(countries, def.id), [countries, def.id])
  const world = useMemo(() => median(values), [values])
  const group = useMemo(() => (peer ? groupMedian(countries, def.id, peer.members) : null), [countries, def.id, peer])
  const groupHist = useMemo(() => (peer ? medianHistory(countries, def.id, peer.members) : []), [countries, def.id, peer])
  const rank = useMemo(() => (def.pillar ? indicatorRank(countries, def.id, country.iso3) : null), [countries, def, country.iso3])
  const dom = scaleDomain(def, values)
  const h = def.help
  return (
    <div className="ind-row">
      <div className="ind-head">
        <span className="ind-label">
          {def.label}{' '}
          <Info label={def.label}>
            {h && <><p><b>What it measures.</b> {h.measures}</p><p><b>Scale.</b> {h.scale}.{def.direction ? ` ${DIRECTION_TEXT[def.direction]}` : ''}</p>
              <p><b>Why it matters.</b> {h.why}</p>{h.note && <p>{h.note}</p>}</>}
            <p className="muted">Source: {v?.source ?? def.source}{def.pillar ? '' : ' · context only, not scored'}</p>
          </Info>
        </span>
        <span className="ind-value">
          {v ? fmtValue(v.value, def.unit) : <em className="muted">no data</em>}
          {v?.se != null && <span className="muted se" title="WGI standard error: the estimate's margin of error"> ±{v.se.toFixed(2)}</span>}
        </span>
      </div>
      <div className="ind-scale">{scaleLabel(def)}</div>
      {v && (
        <>
          <PositionBar value={v.value} lo={dom.lo} hi={dom.hi} fixed={dom.fixed} unit={def.unit}
            worldMedian={world} groupMedian={group} groupLabel={peer?.label ?? null} countryName={country.name} />
          <div className="ind-meta">
            <span>{v.year}</span>
            {v.stale && <span className="badge warn" title="Latest value is more than 2 years old">stale</span>}
            {v.fallback && <span className="badge info" title="World Bank had no value; IMF WEO value used">IMF fallback</span>}
            {rank && typeof v.score === 'number' && (
              <span className="rank-line">
                {rankText(rank)}{' '}
                <Info label="rank and risk percentile">
                  <p>Rank 1 = highest risk on this indicator, the same convention as the ranking table. Ties share a rank.</p>
                  <p>Risk percentile: <b>{v.score.toFixed(0)}</b> / 100. This is the inverted 0–100 form used in the score
                    (100 = riskiest), computed from ranks so that outliers cannot distort it.</p>
                </Info>
              </span>
            )}
          </div>
          {v.detail && v.detail.length > 0 && def.id !== 'trade_disputes' && (
            <div className="ind-detail">{v.detail.map((d) => SENDER_LABEL[d] ?? d).join(' · ')}</div>
          )}
          {(country.history[def.id]?.length ?? 0) > 0 && (
            <TrendChart points={country.history[def.id]} unit={def.unit} benchmarks={def.benchmarks}
              medianPoints={groupHist} medianLabel={peer?.label} countryName={country.name} />
          )}
          <SourceLink url={v.source_url} source={v.source} asOf={v.as_of} />
        </>
      )}
    </div>
  )
}

const GRID_ORDER = ['population', 'area_km2', 'pop_density', 'gdp_usd', 'gdp_per_capita', 'life_expectancy',
  'urban_population', 'unemployment', 'trade_disputes']

function listText(xs: string[], max = 3): string {
  return xs.length <= max ? xs.join(', ') : `${xs.slice(0, max).join(', ')} +${xs.length - max} more`
}

/** Compact grid: short label, value, year. Explanations sit behind ⓘ; the source is in the tooltip. */
export function KeyFacts({ c, context }: { c: Country; context: IndicatorDef[] }) {
  const byId = new Map(context.map((d) => [d.id, d]))
  const defs = [...GRID_ORDER.map((id) => byId.get(id)).filter((d): d is IndicatorDef => !!d),
    ...context.filter((d) => !GRID_ORDER.includes(d.id))]
  const f = c.facts
  return (
    <>
      <div className="facts-grid">
        <div className="fact">
          <div className="fact-label">Capital</div>
          <div className="fact-value">{f?.capital.length ? f.capital.join(' · ') : <em className="muted">no data</em>}</div>
        </div>
        {defs.map((d) => {
          const v = c.indicators[d.id]
          return (
            <div key={d.id} className="fact">
              <div className="fact-label">{d.short ?? d.label}{d.help && <> <Info label={d.label}><p><b>{d.label}.</b> {d.help.measures}</p>
                <p><b>Scale.</b> {d.help.scale}.</p><p className="muted">Source: {v?.source ?? d.source}{v ? `, ${v.year}` : ''}</p></Info></>}</div>
              <div className="fact-value">{v ? fmtValue(v.value, d.unit) : <em className="muted">no data</em>}
                {v && <span className={`fact-year ${v.stale ? 'stale' : ''}`} title={v.stale ? 'More than 2 years old' : undefined}> {v.year}</span>}</div>
            </div>
          )
        })}
      </div>
      {f && (
        <div className="facts-line">
          <span><span className="muted">Official languages:</span> {f.languages.length ? listText(f.languages) : <em className="muted">not listed</em>}</span>
          <span><span className="muted">Currency:</span> {f.currency.length ? listText(f.currency, 2) : <em className="muted">not listed</em>}</span>
          <a className="source" href={f.source_url} target="_blank" rel="noreferrer">per Wikidata · as of {f.as_of}</a>
        </div>
      )}
    </>
  )
}

function MigrationList({ title, items, total }: { title: string; items: MigrationLink[]; total: number | null }) {
  const max = Math.max(1, ...items.map((x) => x.value))
  return (
    <div className="mig-col">
      <div className="mig-title">{title}{total != null && <span className="muted"> · {compact(total)} total</span>}</div>
      {items.length ? items.map((x) => (
        <div key={x.name} className="mig-row" title={`${x.name}: ${x.value.toLocaleString('en-US')} people`}>
          <span className="mig-name">{x.name}</span>
          <span className="mig-bar"><i style={{ width: `${(100 * x.value) / max}%` }} /></span>
          <span className="mig-val">{compact(x.value)}</span>
        </div>
      )) : <div className="muted">none recorded</div>}
    </div>
  )
}

/** Expandable: emigrant destinations and immigrant origins (UN DESA, mid-2024). */
export function MigrationSection({ m, name }: { m: Migration; name: string }) {
  return (
    <details className="more">
      <summary>
        Migration &amp; diaspora <span className="muted">· {m.emigrants_total != null ? `${compact(m.emigrants_total)} born here live abroad` : ''}
          {m.immigrants_total != null ? ` · ${compact(m.immigrants_total)} residents born abroad` : ''} ({m.year})</span>
      </summary>
      <div className="mig">
        <MigrationList title={`Where people born in ${name} live`} items={m.top_destinations} total={m.emigrants_total} />
        <MigrationList title={`Where residents born abroad come from`} items={m.top_origins} total={m.immigrants_total} />
      </div>
      <div className="hint">
        <a className="source" href={m.source_url} target="_blank" rel="noreferrer">{m.source} ({m.license})</a>{' '}
        <Info label="migration data"><p>International migrant stock at mid-{m.year}: people living in a country other than the one they were born in
          (or, for some countries, other than their citizenship). Top 5 countries only; regional totals are not listed.</p>
          <p>Ethnic composition is not shown: no open source with cited population shares covers all countries.</p></Info>
      </div>
    </details>
  )
}

export function relationsFor(iso3: string, rel: RelationsFile | null) {
  if (!rel) return { received: [] as Relation[], imposed: [] as Relation[] }
  const inBloc = (bloc: string) => rel.blocs[bloc]?.members.includes(iso3) ?? false
  const received = rel.relations.filter((r) => r.to === iso3)
  const imposed = rel.relations.filter((r) => r.from === iso3 || (r.from in rel.blocs && inBloc(r.from)))
  return { received, imposed }
}

export default function CountryPanel(p: Props) {
  const { country: c, meta, scored } = p
  const econ = meta.scored_indicators.filter((d) => d.pillar === 'economic')
  const gov = meta.scored_indicators.filter((d) => d.pillar === 'governance')
  const conf = meta.scored_indicators.filter((d) => d.pillar === 'conflict')
  const context = meta.context_indicators
  const rels = useMemo(() => relationsFor(c.iso3, p.relations), [c.iso3, p.relations])
  const wars = useMemo(() => (p.relations?.relations ?? []).filter((r) => r.type === 'armed_conflict' && r.status === 'active'
    && (r.from === c.iso3 || r.to === c.iso3)), [c.iso3, p.relations])
  const euMembers = useMemo(() => {
    const eu = p.alliances?.blocs.find((b) => b.id === 'EU')
    return eu ? new Set(eu.members.map((m) => m.iso3)) : null
  }, [p.alliances])
  const peer = useMemo(() => peerGroup(c, p.countries, euMembers), [c, p.countries, euMembers])
  const row = (d: IndicatorDef) => <IndicatorRow key={d.id} def={d} country={c} countries={p.countries} peer={peer} />
  const blocs = useMemo(
    () => (p.alliances?.blocs ?? []).flatMap((b) => {
      const m = b.members.find((x) => x.iso3 === c.iso3)
      return m ? [{ bloc: b, status: m.status }] : []
    }),
    [c.iso3, p.alliances],
  )

  const tabs: { id: Tab; label: string }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'economy', label: 'Economy' },
    { id: 'governance', label: 'Governance' },
    { id: 'conflict', label: 'Conflict' },
    { id: 'geopolitics', label: 'Geopolitics' },
    { id: 'alliances', label: 'Alliances' },
  ]

  const relList = (list: Relation[], dir: 'received' | 'imposed') => {
    if (list.length === 0) return <p className="muted">None in the dataset.</p>
    const byType = new Map<string, Relation[]>()
    list.forEach((r) => byType.set(r.type, [...(byType.get(r.type) ?? []), r]))
    return [...byType.entries()].map(([type, rs]) => (
      <div key={type} className="rel-group">
        <h4><i className="dot" style={{ background: RELATION_COLORS[type] ?? '#888' }} />{TYPE_LABEL[type] ?? type} ({rs.length})</h4>
        <ul className="rel-list">
          {rs.map((r) => (
            <li key={r.id + dir}>
              <div className="rel-title">
                {dir === 'received' ? <>by <strong>{p.nameOf(r.from)}</strong></> : <>on <strong>{p.nameOf(r.to)}</strong>{r.from !== c.iso3 && <span className="muted"> (as {p.nameOf(r.from)} member)</span>}</>}
              </div>
              <div className="rel-sub">{r.title}</div>
              <div className="rel-meta">
                <span className="badge">{r.subtype.replace(/_/g, ' ')}</span>
                <span className={`badge ${r.status === 'active' ? '' : 'muted'}`}>{r.status}</span>
                {r.start && <span className="muted">since {r.start}</span>}
              </div>
              <SourceLink url={r.source_url} source={r.source} asOf={r.as_of} />
            </li>
          ))}
        </ul>
      </div>
    ))
  }

  return (
    <aside className="panel" aria-label={`${c.name} details`}>
      <header className="panel-head">
        <div>
          <h2>{c.name}</h2>
          <div className="panel-sub">
            {c.iso3}
            {c.regime && <> · {c.regime.regime} <span className="muted">(V-Dem {c.regime.year})</span></>}
          </div>
        </div>
        <button className="icon-btn" onClick={p.onClose} aria-label="Close panel">×</button>
      </header>
      <nav className="tabs" role="tablist">
        {tabs.map((t) => (
          <button key={t.id} role="tab" aria-selected={p.tab === t.id}
            className={p.tab === t.id ? 'active' : ''} onClick={() => p.setTab(t.id)}>{t.label}</button>
        ))}
      </nav>

      <div className="panel-body">
        {p.tab === 'overview' && (
          <>
            <div className="hero">
              <div>
                <div className="hero-label">Overall risk score</div>
                <div className="hero-value">{c.insufficient || scored?.overall == null ? '—' : scored.overall.toFixed(1)}</div>
                <div className="muted">
                  {c.insufficient ? 'Insufficient data: not ranked' : scored?.rank ? <>{rankText(rankInfo(scored.rank, meta.counts.countries - meta.counts.insufficient))}{' '}
                    <Info label="overall rank"><p>Rank 1 = highest overall risk. Ranks update live when you move the weight sliders.
                      &quot;Better than&quot; = share of the other ranked countries with a higher risk score.</p></Info></> : ''}
                </div>
              </div>
              <div className="coverage">
                <div className="hero-label">Data coverage</div>
                <div className="cov-value">{pct(c.coverage)}</div>
                <div className="muted">of scored indicators</div>
              </div>
            </div>
            {c.insufficient && (
              <p className="callout">Fewer than {pct(meta.coverage_threshold)} of the scored indicators are available, so no overall score is shown. Pillar values below use only what exists.</p>
            )}
            <h3>Pillars</h3>
            {meta.pillars.map((pl) => (
              <div key={pl} className="pillar-row">
                <span className="pillar-label">{PILLAR_LABEL[pl]}</span>
                <Bar value={c.pillars[pl]} />
                <span className="pillar-value">{c.pillars[pl] === null ? 'no data' : c.pillars[pl]!.toFixed(0)}</span>
              </div>
            ))}
            <p className="hint">0 = least risky, 100 = most risky among UN members (percentile-based). See "About the score".</p>
            <h3>Key facts</h3>
            <KeyFacts c={c} context={context} />
            {c.migration && <MigrationSection m={c.migration} name={c.name} />}
            {c.wikipedia ? (
              <div className="wiki">
                <p>{c.wikipedia.extract}</p>
                <SourceLink url={c.wikipedia.url} source="Wikipedia (CC BY-SA 4.0)" asOf={c.wikipedia.as_of} />
              </div>
            ) : <p className="muted">No Wikipedia summary available.</p>}
          </>
        )}

        {p.tab === 'economy' && econ.map(row)}

        {p.tab === 'governance' && (
          <>
            <div className="ind-row">
              <div className="ind-head"><span className="ind-label">Regime type</span>
                <span className="ind-value">{c.regime ? c.regime.regime : <em className="muted">no data</em>}</span></div>
              {c.regime && <>
                <div className="ind-meta"><span>{c.regime.year}</span><span className="muted">context only, not scored</span></div>
                <SourceLink url={c.regime.source_url} source={c.regime.source} asOf={c.regime.as_of} />
              </>}
            </div>
            {c.leaders && c.leaders.length > 0 && (
              <div className="ind-row">
                <div className="ind-label">Leaders</div>
                <ul className="plain">
                  {c.leaders.map((l) => (
                    <li key={l.role + l.name}><span className="muted">{l.role}:</span> {l.name}{l.since ? <span className="muted"> (since {l.since})</span> : null}</li>
                  ))}
                </ul>
                <SourceLink url={c.leaders[0].source_url} source="per Wikidata (head of state P35 / head of government P6)" asOf={c.leaders[0].as_of} />
              </div>
            )}
            {gov.map(row)}
          </>
        )}

        {p.tab === 'conflict' && (
          <>
            {c.conflict ? (
              <div className="ind-row">
                <div className="ind-head"><span className="ind-label">Organized-violence fatalities ({c.conflict.year})</span>
                  <span className="ind-value">{fmtValue(c.conflict.fatalities, 'fatalities')}</span></div>
                <div className="ind-meta"><span>{c.conflict.events.toLocaleString('en-US')} events</span><span className="muted">UCDP best estimate</span></div>
                {c.conflict.conflicts.length > 0 ? (
                  <ul className="plain conflicts">
                    {c.conflict.conflicts.map((k) => (
                      <li key={k.name}><strong>{k.name}</strong> <span className="muted">· {k.type} · {fmtValue(k.fatalities, 'fatalities')} deaths</span></li>
                    ))}
                  </ul>
                ) : <p className="muted">No UCDP-recorded organized violence in {c.conflict.year}.</p>}
                <SourceLink url={c.conflict.source_url} source={c.conflict.source} asOf={c.conflict.as_of} />
              </div>
            ) : <p className="muted">Conflict data not loaded.</p>}
            {conf.map(row)}
          </>
        )}

        {p.tab === 'geopolitics' && (
          p.relations ? (
            <>
              <p className="hint">Facts as published by the cited source: who imposed what, and when. On the globe, zoom out (or press &quot;World view&quot;) to color every country by its relation to {c.name}.</p>
              {wars.length > 0 && (
                <>
                  <h3>Interstate armed conflict</h3>
                  <ul className="rel-list">
                    {wars.map((r) => (
                      <li key={r.id}>
                        <div className="rel-title"><i className="dot" style={{ background: RELATION_COLORS.armed_conflict }} />with <strong>{p.nameOf(r.from === c.iso3 ? r.to : r.from)}</strong></div>
                        <div className="rel-sub">{r.title}</div>
                        <SourceLink url={r.source_url} source={r.source} asOf={r.as_of} />
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <h3>Concerning {c.name}</h3>
              <p className="hint">Sanctions regimes and embargoes concerning this country, and WTO disputes where it is the respondent.</p>
              {relList(rels.received.filter((r) => r.type !== 'armed_conflict'), 'received')}
              <h3>By {c.name}</h3>
              <p className="hint">Measures it imposes (directly or as a member of a sender bloc) and WTO disputes it brought as complainant.</p>
              {relList(rels.imposed.filter((r) => r.type !== 'armed_conflict'), 'imposed')}
            </>
          ) : <p className="muted">Relations data not loaded.</p>
        )}

        {p.tab === 'alliances' && (
          p.alliances ? (
            blocs.length ? (
              <>
                <p className="hint">Membership is shown for context only and never enters the risk score.</p>
                <div className="chips">
                  {blocs.map(({ bloc, status }) => (
                    <a key={bloc.id} className={`chip ${status !== 'member' ? 'chip-partner' : ''}`} href={bloc.official_source_url ?? bloc.source_url} target="_blank" rel="noreferrer"
                      title={`${BLOC_TYPE_LABEL[bloc.type]} · ${status} · source: ${bloc.source} (${bloc.as_of})`}>
                      {bloc.name}{status !== 'member' && <span className="chip-status"> {status}</span>}
                    </a>
                  ))}
                </div>
                <ul className="plain bloc-list">
                  {blocs.map(({ bloc, status }) => (
                    <li key={bloc.id}><strong>{bloc.name}</strong> <span className="muted">· {BLOC_TYPE_LABEL[bloc.type]} · {status}</span><br />
                      <SourceLink url={bloc.source_url} source={bloc.source} asOf={bloc.as_of} /></li>
                  ))}
                </ul>
              </>
            ) : <p className="muted">Not a member of any of the tracked blocs.</p>
          ) : <p className="muted">Alliance data not loaded.</p>
        )}
      </div>
    </aside>
  )
}
