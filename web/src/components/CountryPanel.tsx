import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode, Fragment } from 'react'
import { useSessionOpen } from '../ui'
import { RELATION_COLORS } from '../colors'
import { compact, fmtValue, pct } from '../format'
import { findCountry } from '../names'
import type { Scored } from '../score'
import {
  groupMedian, indicatorRank, latestValues, median, medianHistory, peerGroup, rankInfo, rankSentence, scaleDomain,
  type RankInfo,
  type PeerGroup,
} from '../stats'
import type {
  AlliancesFile, Country, IndicatorDef, Meta, Migration, MigrationLink, Relation, RelationsFile, TradePartnersFile, TreatiesFile,
} from '../types'
import { alliesOf, topPartners } from '../trade'
import Info from './Info'
import { CurrencyLine, ProfileBody, profilePreview } from './ProfileSections'
import { pillarExplain } from '../pillarExplain'
import EnergySection from './EnergySection'
import CommoditiesSection from './CommoditiesSection'
import NetworkMetricsSection from './NetworkMetricsSection'
import type { NetDoc } from '../network'
import type { ProfilesFile } from '../commodities'
import PositionBar from './PositionBar'
import { Loading } from './Loading'
// recharts loads only when a chart is first shown
const TrendChartLazy = lazy(() => import('./TrendChart'))
function TrendChart(props: ComponentProps<typeof TrendChartLazy>) {
  return <Suspense fallback={<Loading what="chart" inline />}><TrendChartLazy {...props} /></Suspense>
}

export type Tab = 'overview' | 'economy' | 'governance' | 'conflict' | 'geopolitics' | 'alliances'

interface Props {
  country: Country
  countries: Country[]
  meta: Meta
  scored: Scored | undefined
  relations: RelationsFile | null
  alliances: AlliancesFile | null
  treaties?: TreatiesFile | null
  /** Stage 3.3: IMF IMTS trading partners */
  trade?: TradePartnersFile | null
  /** Commodities section (informational only). Omitted = no section (the panel is exactly as before). */
  commodities?: ProfilesFile | null
  /** Network metrics for the network shown (only while Networks is on). Omitted = no section. */
  network?: NetDoc | null
  /** Disruption mode: countries removed from the trade network, and the toggle */
  removedNodes?: string[]
  onToggleRemove?: (iso3: string) => void
  /** fly the globe to a country (rows in the Geopolitics tab) */
  onSelectCountry?: (iso3: string) => void
  nameOf: (code: string) => string
  tab: Tab
  setTab: (t: Tab) => void
  onClose: () => void
  /** Stage 4.1: open #/compare/THIS/OTHER */
  onCompare?: (iso3: string) => void
  /** false while the globe is moving: heavy content waits (skeleton shown) */
  ready?: boolean
}

const PILLAR_FALLBACK: Record<string, string> = {
  economic: 'Economic', fiscal: 'Fiscal & external', governance: 'Governance', geopolitical: 'Geopolitical exposure',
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

/** Collapsible section: a single clear header line, collapsed by default. With `persist`, its open/closed
 *  state is remembered for the session (also when switching countries); several can be open at once. */
export function Section({ title, summary, children, defaultOpen = false, persist }: { title: string; summary?: ReactNode; children: ReactNode; defaultOpen?: boolean; persist?: string }) {
  if (persist) return <PersistentSection id={persist} title={title} summary={summary} defaultOpen={defaultOpen}>{children}</PersistentSection>
  return (
    <details className="more" open={defaultOpen || undefined}>
      <summary>{title}{summary != null && <span className="muted"> · {summary}</span>}</summary>
      <div className="more-body">{children}</div>
    </details>
  )
}

function PersistentSection({ id, title, summary, children, defaultOpen }: { id: string; title: string; summary?: ReactNode; children: ReactNode; defaultOpen: boolean }) {
  const [open, setOpen] = useSessionOpen(`section:${id}`, defaultOpen)
  return (
    <details className="more persist" open={open || undefined}
      onToggle={(e) => { const o = (e.currentTarget as HTMLDetailsElement).open; if (o !== open) setOpen(o) }}>
      <summary><span className="sum-title">{title}</span>{summary != null && <span className="muted sum-preview">· {summary}</span>}</summary>
      <div className="more-body">{children}</div>
    </details>
  )
}

function SrcNote({ source, asOf }: { source: string; asOf?: string | null }) {
  return <p className="muted">Source: {source}{asOf ? `, as of ${asOf}` : ''}.</p>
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

/** Kept for callers/tests: the rank sentence without a year. */
export function rankText(r: RankInfo): string {
  return rankSentence(r)
}

const DIRECTION_TEXT: Record<string, string> = {
  higher_worse: 'Higher = more risk.',
  higher_better: 'Higher = less risk.',
  distance_from_target: 'Risk = distance from 2.5%, in either direction.',
}

export function IndicatorRow({ def, country, countries, peer, open, onToggle }: {
  def: IndicatorDef; country: Country; countries: Country[]; peer: PeerGroup | null; open: boolean; onToggle: () => void
}) {
  const v = country.indicators[def.id]
  const values = useMemo(() => latestValues(countries, def.id), [countries, def.id])
  const rank = useMemo(() => (def.pillar ? indicatorRank(countries, def.id, country.iso3) : null), [countries, def, country.iso3])
  const h = def.help
  return (
    <div className={`ind-row acc ${open ? 'open' : ''}`}>
      <button type="button" className="acc-head" aria-expanded={open} onClick={onToggle} title={scaleLabel(def)}>
        <span className="acc-caret">{open ? '▾' : '▸'}</span>
        <span className="ind-label">{def.label}</span>
        <span className="ind-value">
          {v ? fmtValue(v.value, def.unit) : <em className="muted">no data</em>}
          {v?.se != null && <span className="muted se"> ±{v.se.toFixed(2)}</span>}
        </span>
        <span className="acc-rank">{rank && typeof v?.score === 'number' ? `#${rank.rank} of ${rank.n}` : ''}</span>
      </button>
      {open && (
        <div className="acc-body">
          <div className="ind-scale">{scaleLabel(def)}{' '}
            <Info label={def.label} sourceId={def.id}>
              {h && <><p><b>What it measures.</b> {h.measures}</p><p><b>Scale.</b> {h.scale}.{def.direction ? ` ${DIRECTION_TEXT[def.direction]}` : ''}</p>
                <p><b>Why it matters.</b> {h.why}</p>{h.note && <p>{h.note}</p>}</>}
              <SrcNote source={`${v?.source ?? def.source}${def.pillar ? '' : ' (context only, not scored)'}`} asOf={v?.as_of} />
            </Info>
          </div>
          {v && <IndicatorDetail def={def} v={v} country={country} countries={countries} peer={peer} values={values} rank={rank} />}
        </div>
      )}
    </div>
  )
}

function IndicatorDetail({ def, v, country, countries, peer, values, rank }: {
  def: IndicatorDef; v: NonNullable<Country['indicators'][string]>; country: Country; countries: Country[]; peer: PeerGroup | null
  values: number[]; rank: ReturnType<typeof indicatorRank>
}) {
  const world = useMemo(() => median(values), [values])
  const group = useMemo(() => (peer ? groupMedian(countries, def.id, peer.members) : null), [countries, def.id, peer])
  const groupHist = useMemo(() => (peer ? medianHistory(countries, def.id, peer.members) : []), [countries, def.id, peer])
  const dom = scaleDomain(def, values)
  return (
    <>
      <PositionBar value={v.value} lo={dom.lo} hi={dom.hi} fixed={dom.fixed} unit={def.unit}
        worldMedian={world} groupMedian={group} groupLabel={peer?.label ?? null} countryName={country.name} />
      <div className="ind-meta">
        {!(rank && typeof v.score === 'number') && <span>{v.year}</span>}
        {rank && typeof v.score === 'number' && (
          <span className="rank-line">
            {rankSentence(rank, v.year)}{' '}
            <Info label="rank and risk percentile" sourceId={def.id}>
              <p>Rank 1 = lowest risk (the best end of this indicator), the same convention as the ranking table. Ties share a rank.</p>
              {def.subscore === 'security'
                ? <p>Security component score: <b>{v.score.toFixed(0)}</b> / 100 on an absolute scale (0 = none; deaths on a log
                    scale relative to the worst case; neighbour spillover capped at 50; sanctions/embargo severity points).
                    The security sub-score is the highest of these components.</p>
                : <p>Risk percentile: <b>{v.score.toFixed(0)}</b> / 100. This is the inverted 0–100 form used in the score
                    (100 = riskiest), computed from ranks so that outliers cannot distort it.</p>}
            </Info>
          </span>
        )}
        {v.stale && <span className="badge warn" title="Latest value is more than 2 years old">stale</span>}
        {v.fallback && <span className="badge info" title="World Bank had no value; IMF WEO value used">IMF fallback</span>}
      </div>
      {v.detail && v.detail.length > 0 && def.id !== 'trade_disputes' && (
        <div className="ind-detail">{v.detail.map((d) => SENDER_LABEL[d] ?? d).join(' · ')}</div>
      )}
      {(country.history[def.id]?.length ?? 0) > 0 && (
        <TrendChart points={country.history[def.id]} unit={def.unit} benchmarks={def.benchmarks}
          medianPoints={groupHist} medianLabel={peer?.label} countryName={country.name} />
      )}
    </>
  )
}

/** One indicator open at a time; all collapsed by default. */
function Accordion({ defs, country, countries, peer }: { defs: IndicatorDef[]; country: Country; countries: Country[]; peer: PeerGroup | null }) {
  const [openId, setOpenId] = useState<string | null>(null)
  useEffect(() => setOpenId(null), [country.iso3])
  return <>{defs.map((d) => (
    <IndicatorRow key={d.id} def={d} country={country} countries={countries} peer={peer}
      open={openId === d.id} onToggle={() => setOpenId(openId === d.id ? null : d.id)} />
  ))}</>
}

/** Stage 1.3: the always-visible 3x3 grid (rows: people and land / output and debt / living conditions). */
export const GRID_FACTS = ['population', 'area_km2', 'pop_density', 'gdp_usd', 'gdp_per_capita', 'gov_debt',
  'life_expectancy', 'unemployment', 'urban_population']
/** The six facts shown first (calmer panel); the other three, languages and currency sit under "Show more". */
export const KEY_FACTS = ['population', 'gdp_usd', 'gdp_per_capita', 'gov_debt', 'unemployment', 'life_expectancy']
/** short labels for scored indicators shown in the grid */
export const GRID_SHORT: Record<string, string> = { gov_debt: 'Gov. debt, % GDP' }

function listText(xs: string[], max = 3): string {
  return xs.length <= max ? xs.join(', ') : `${xs.slice(0, max).join(', ')} +${xs.length - max} more`
}

function Fact({ d, c }: { d: IndicatorDef; c: Country }) {
  const v = c.indicators[d.id]
  return (
    <div className="fact">
      <div className="fact-label" title={d.label}>{GRID_SHORT[d.id] ?? d.short ?? d.label} <Info label={d.label} sourceId={d.id}><p><b>{d.label}.</b> {d.help?.measures}</p>
        {d.help && <p><b>Scale.</b> {d.help.scale}.</p>}<SrcNote source={v?.source ?? d.source} asOf={v?.as_of} /></Info></div>
      <div className="fact-value">{v ? fmtValue(v.value, d.unit) : <em className="muted">no data</em>}
        {v && <span className={`fact-year ${v.stale ? 'stale' : ''}`} title={v.stale ? 'More than 2 years old' : undefined}> {v.year}</span>}</div>
    </div>
  )
}

/** Stage 1.3: nine key numbers (each with year and ⓘ), then official languages and a one-line currency summary. */
export function KeyFacts({ c, context, countries, part = 'all' }: { c: Country; context: IndicatorDef[]; countries?: Country[]; part?: 'all' | 'key' | 'rest' }) {
  const byId = new Map(context.map((d) => [d.id, d]))
  const ids = part === 'key' ? KEY_FACTS : part === 'rest' ? GRID_FACTS.filter((id) => !KEY_FACTS.includes(id)) : GRID_FACTS
  const grid = ids.map((id) => byId.get(id)).filter((d): d is IndicatorDef => !!d)
  const f = c.facts
  if (part === 'key') return <div className="facts-grid">{grid.map((d) => <Fact key={d.id} d={d} c={c} />)}</div>
  return (
    <>
      <div className="facts-grid">{grid.map((d) => <Fact key={d.id} d={d} c={c} />)}</div>
      {f && (
        <div className="facts-line one-line">
          <span><span className="muted">Official languages:</span> {f.languages.length ? listText(f.languages)
            : <em className="muted">not listed at national level</em>}</span>
          <Info label="official languages" sourceId="facts">
            <p>Per Wikidata, as of {f.as_of}. Official languages are national-level statements only: languages official
              only in a region or territory (e.g. Hawaiian in the US) are left out. When none is recorded at national level,
              none is shown.</p>
          </Info>
        </div>
      )}
      <CurrencyLine c={c} fx={byId.get('fx_rate')} countries={countries} />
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

/** Collapsed: emigrant destinations and immigrant origins (UN DESA, mid-2024). */
export function MigrationSection({ m, name }: { m: Migration; name: string }) {
  return (
    <Section title="Migration & diaspora" persist="migration" summary={`${m.emigrants_total != null ? `${compact(m.emigrants_total)} abroad` : ''}${m.immigrants_total != null ? ` · ${compact(m.immigrants_total)} foreign-born residents` : ''} (${m.year})`}>
      <div className="mig">
        <MigrationList title={`Where people born in ${name} live`} items={m.top_destinations} total={m.emigrants_total} />
        <MigrationList title="Where residents born abroad come from" items={m.top_origins} total={m.immigrants_total} />
      </div>
      <div className="hint">
        <Info label="migration data" sourceId="migration"><p>International migrant stock at mid-{m.year}: people living in a country other than the one they were born in
          (or, for some countries, other than their citizenship). Top 5 countries only; regional totals are not listed.</p>
          <p>Ethnic composition is not shown: no open source with cited population shares covers all countries.</p>
          <SrcNote source={`${m.source} (${m.license})`} asOf={m.as_of} /></Info>
      </div>
    </Section>
  )
}

export function relationsFor(iso3: string, rel: RelationsFile | null) {
  if (!rel) return { received: [] as Relation[], imposed: [] as Relation[] }
  const inBloc = (bloc: string) => rel.blocs[bloc]?.members.includes(iso3) ?? false
  const received = rel.relations.filter((r) => r.to === iso3)
  const imposed = rel.relations.filter((r) => r.from === iso3 || (r.from in rel.blocs && inBloc(r.from)))
  return { received, imposed }
}

/** Rank among the countries that report a context indicator (1 = lowest value = least risky). */
export function reportingRank(countries: Country[], id: string, iso3: string): { rank: number; n: number } | null {
  const vals = countries.map((c) => ({ iso: c.iso3, v: c.indicators[id]?.value })).filter((x): x is { iso: string; v: number } => typeof x.v === 'number')
  const me = vals.find((x) => x.iso === iso3)
  if (!me) return null
  return { rank: 1 + vals.filter((x) => x.v < me.v).length, n: vals.length }
}

/** Unscored external-debt context (World Bank IDS covers low- and middle-income countries only). */
export function SolvencySection({ c, countries, defs }: { c: Country; countries: Country[]; defs: IndicatorDef[] }) {
  const rows = defs.map((d) => ({ d, v: c.indicators[d.id], r: reportingRank(countries, d.id, c.iso3) }))
  const any = rows.some((x) => x.v)
  return (
    <Section title="Solvency (external debt)" summary={any ? 'context, not scored' : 'not reported (high-income or no data)'}>
      <div className="line-row muted small">Ranked among reporting countries only{' '}
        <Info label="solvency basis" sourceId="external_debt_gni"><p>World Bank International Debt Statistics covers low- and middle-income
          countries only, so these figures are ranked only among the countries that report them, and are not part of the score.</p></Info></div>
      {rows.map(({ d, v, r }) => (
        <div key={d.id} className="line-row solv-row">
          <span>{d.short ?? d.label} <Info label={d.label} sourceId={d.id}><p>{d.help?.measures}</p><p><b>Scale.</b> {d.help?.scale}.</p>
            <SrcNote source={v?.source ?? d.source} asOf={v?.as_of} /></Info></span>
          <b>{v ? fmtValue(v.value, d.unit) : <em className="muted">not reported</em>}</b>
          <span className="muted">{v ? `${v.year}${r ? ` · #${r.rank} of ${r.n} reporting` : ''}` : ''}</span>
        </div>
      ))}
    </Section>
  )
}

const fmtShare = (x: number | null) => (x == null ? '–' : `${x >= 10 ? x.toFixed(0) : x.toFixed(1)}%`)

/** Stage 3.3: top 5 trading partners (IMF IMTS) and allies / treaty partners; rows fly the globe to the country. */
export function TradeAndAllies({ c, p }: { c: Country; p: Pick<Props, 'trade' | 'alliances' | 'treaties' | 'nameOf' | 'onSelectCountry' | 'countries'> }) {
  const un = new Set(p.countries.map((x) => x.iso3))
  const name = (iso: string) => p.trade?.partner_names[iso] && !un.has(iso) ? p.trade.partner_names[iso] : p.nameOf(iso)
  const go = (iso: string, label: string) => un.has(iso) && p.onSelectCountry
    ? <button type="button" className="link-btn row-link" onClick={() => p.onSelectCountry!(iso)} title={`Fly to ${label}`}>{label}</button>
    : <span title={un.has(iso) ? undefined : 'Not a UN member state: not on the scored map'}>{label}</span>
  const top = topPartners(p.trade, c.iso3, 5)
  const tc = p.trade?.countries[c.iso3]
  const allies = alliesOf(c.iso3, p.alliances?.blocs ?? [], p.treaties?.treaties ?? [])
  const nAllies = new Set(allies.blocs.flatMap((b) => b.members)).size
  return (
    <>
      {p.trade && (
        <Section title="Top 5 trading partners" summary={top.length ? top.map((r) => name(r.iso3)).slice(0, 3).join(', ') + (tc ? ` (${tc.year})` : '') : 'no data'}>
          {top.length ? (
            <table className="trade-table">
              <thead><tr><th>Partner</th><th title="share of goods exports">Exports</th><th title="share of goods imports">Imports</th></tr></thead>
              <tbody>
                {top.map((r) => (
                  <tr key={r.iso3}>
                    <td>{go(r.iso3, name(r.iso3))}</td>
                    <td>{fmtShare(r.exp_share)}{r.exp_rank ? <span className="muted"> #{r.exp_rank}</span> : null}{r.exp_basis === 'mirror' && <span className="badge info" title="The partner's reported figure (the reporter's own is missing)">mirror</span>}</td>
                    <td>{fmtShare(r.imp_share)}{r.imp_rank ? <span className="muted"> #{r.imp_rank}</span> : null}{r.imp_basis === 'mirror' && <span className="badge info" title="The partner's reported figure (the reporter's own is missing)">mirror</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="muted">No partner data in IMTS for {c.name}.</p>}
          {tc && <div className="hint">Share of {c.name}&apos;s goods exports / imports, {tc.year}; ranked by total goods trade.{' '}
            <Info label="trading partners" sourceId="trade_partners"><p>{p.trade.note}</p>
              <p>Partner figures add up to {tc.partner_sum_exp_pct}% of reported exports and {tc.partner_sum_imp_pct}% of imports for {c.name}.</p>
              <SrcNote source={`${p.trade.source} (${p.trade.dataset}), ${p.trade.license}`} asOf={p.trade.as_of} /></Info></div>}
        </Section>
      )}
      <Section title="Allies and treaty partners" summary={`${allies.blocs.map((b) => b.bloc.id).join(', ') || 'no shared bloc'}${allies.treaty.length ? ` · ${allies.treaty.length} treaty partner${allies.treaty.length > 1 ? 's' : ''}` : ''}`}>
        {allies.treaty.length > 0 && (
          <div className="prof-block">
            <div className="prof-title">Defence treaty partners <Info label="treaties" sourceId="treaties"><p>Tracked treaties only: added where the text was read from a primary source.</p></Info></div>
            {allies.treaty.map(({ partner, treaty }) => (
              <div key={treaty.id + partner} className="line-row">{go(partner, name(partner))} <span className="muted">· {treaty.article}, signed {treaty.signed.slice(0, 4)}</span></div>
            ))}
          </div>
        )}
        {allies.blocs.map(({ bloc, members }) => (
          <div key={bloc.id} className="prof-block">
            <div className="prof-title">{bloc.name} <span className="muted">({members.length} other full members)</span></div>
            <div className="ally-chips">{members.map((m) => <span key={m} className="ally-chip">{go(m, name(m))}</span>)}</div>
          </div>
        ))}
        {!allies.blocs.length && !allies.treaty.length && <p className="muted">No shared full membership of a tracked bloc (G7 and G20 not counted) and no tracked treaty.</p>}
        <div className="hint">Full members of the same bloc ({nAllies} countries); G7 and G20 not counted. Context only, never scored.</div>
      </Section>
    </>
  )
}

/** Stage 4.1: "Compare to…" search; the same country can't be chosen twice. */
export function CompareTo({ self, countries, onPick }: { self: Country; countries: Country[]; onPick: (iso3: string) => void }) {
  const [q, setQ] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!q.trim()) return
    const hit = findCountry(countries, q)
    if (!hit) { setErr('No such country'); return }
    if (hit.iso3 === self.iso3) { setErr('Pick a different country'); return }
    setErr(null); setQ(''); onPick(hit.iso3)
  }
  return (
    <form className="compare-to" onSubmit={submit}>
      <input list="country-list" value={q} onChange={(e) => { setQ(e.target.value); setErr(null) }} placeholder="Compare to…" aria-label={`Compare ${self.name} to another country`} />
      {err && <span className="compare-err" role="alert">{err}</span>}
    </form>
  )
}

/** Placeholder blocks with fixed heights, so the layout doesn't jump while the globe is moving. */
function Skeleton({ rows = 4 }: { rows?: number }) {
  return <div className="skeleton" aria-hidden>{Array.from({ length: rows }, (_, i) => <div key={i} className="sk-line" />)}</div>
}

export default function CountryPanel(p: Props) {
  const { country: c, meta, scored } = p
  const ready = p.ready ?? true
  const byPillar = (pl: string) => meta.scored_indicators.filter((d) => d.pillar === pl)
  const bySub = (k: string) => meta.scored_indicators.filter((d) => d.subscore === k)
  const label = (pl: string) => meta.pillar_labels?.[pl as keyof typeof meta.pillar_labels] ?? PILLAR_FALLBACK[pl] ?? pl
  const factDefs = [...meta.context_indicators, ...meta.scored_indicators]
  const solvency = meta.context_indicators.filter((d) => d.group === 'solvency')
  const treaties = (p.treaties?.treaties ?? []).filter((t) => t.parties.includes(c.iso3))
  const rels = useMemo(() => relationsFor(c.iso3, p.relations), [c.iso3, p.relations])
  const wars = useMemo(() => (p.relations?.relations ?? []).filter((r) => r.type === 'armed_conflict' && r.status === 'active'
    && (r.from === c.iso3 || r.to === c.iso3)), [c.iso3, p.relations])
  const euMembers = useMemo(() => {
    const eu = p.alliances?.blocs.find((b) => b.id === 'EU')
    return eu ? new Set(eu.members.map((m) => m.iso3)) : null
  }, [p.alliances])
  const peer = useMemo(() => peerGroup(c, p.countries, euMembers), [c, p.countries, euMembers])
  const acc = (defs: IndicatorDef[]) => <Accordion defs={defs} country={c} countries={p.countries} peer={peer} />
  const blocs = useMemo(
    () => (p.alliances?.blocs ?? []).flatMap((b) => {
      const m = b.members.find((x) => x.iso3 === c.iso3)
      return m ? [{ bloc: b, status: m.status }] : []
    }),
    [c.iso3, p.alliances],
  )
  // a new country always starts at the top of the panel
  const bodyRef = useRef<HTMLDivElement>(null)
  useEffect(() => { if (bodyRef.current) bodyRef.current.scrollTop = 0 }, [c.iso3, p.tab])

  const tabs: { id: Tab; label: string }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'economy', label: 'Economy' },
    { id: 'governance', label: 'Governance' },
    { id: 'conflict', label: 'Exposure' },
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
                {' '}<Info label={r.title} sourceId="relations"><p>{r.title}</p><SrcNote source={r.source} asOf={r.as_of} /></Info>
              </div>
              <div className="rel-sub">{r.title}</div>
              <div className="rel-meta">
                <span className="badge">{r.subtype.replace(/_/g, ' ')}</span>
                <span className={`badge ${r.status === 'active' ? '' : 'muted'}`}>{r.status}</span>
                {r.start && <span className="muted">since {r.start}</span>}
              </div>
            </li>
          ))}
        </ul>
      </div>
    ))
  }

  const received = rels.received.filter((r) => r.type !== 'armed_conflict')
  const disputes = c.indicators.trade_disputes?.value ?? 0
  const imposed = rels.imposed.filter((r) => r.type !== 'armed_conflict')

  return (
    <aside className="panel" aria-label={`${c.name} details`}>
      <header className="panel-head">
        <div>
          <h2>{c.name}</h2>
          <div className="panel-sub">
            {c.iso3}
            {c.former_name && <> · <span title="Former name, shown for recognition (source: UN M49 list and the UN member-states page)">formerly {c.former_name}</span></>}
            {c.facts?.capital.length ? <> · {c.facts.capital.join(' / ')}</> : null}
            {c.regime && <> · <span title={`Regimes of the World, ${c.regime.source}`}>{c.regime.regime}</span> <span className="muted">(V-Dem {c.regime.year})</span></>}
          </div>
        </div>
        <div className="panel-actions">
          {p.onCompare && <CompareTo self={c} countries={p.countries} onPick={p.onCompare} />}
          <button className="icon-btn" onClick={p.onClose} aria-label="Close panel">×</button>
        </div>
      </header>
      <nav className="tabs" role="tablist">
        {tabs.map((t) => (
          <button key={t.id} role="tab" aria-selected={p.tab === t.id}
            className={p.tab === t.id ? 'active' : ''} onClick={() => p.setTab(t.id)}>{t.label}</button>
        ))}
      </nav>

      <div className="panel-body" ref={bodyRef}>
        {p.tab === 'overview' && (
          <>
            <div className="hero">
              <div>
                <div className="hero-label">Overall risk score <Info label="the score" sourceId="score"><p>0 = least risky, 100 = most risky among UN member states (percentile-based). Rank 1 = highest risk; ranks update live with the weight sliders.</p>
                  <p><b>Vulnerability, not wealth.</b> A rich country can score mid-table: the US has high public debt and interest costs,
                    which the fiscal pillar counts, even though as issuer of the main reserve currency it borrows in its own currency,
                    a buffer these indicators do not capture.</p>
                  <p>&quot;Better than&quot; = share of the other ranked countries with a higher risk score.</p></Info></div>
                <div className={scored?.thin ? 'hero-value provisional' : 'hero-value'}>{scored?.thin ? scored.overall!.toFixed(1) : c.insufficient || scored?.overall == null ? '—' : scored.overall.toFixed(1)}</div>
                <div className="muted">
                  {scored?.thin ? <><span className="badge warn">Thin data</span> Provisional score, placed at #{scored.placedRank} (not an official rank)</> : c.insufficient ? 'Not enough data to rank' : scored?.rank ? rankText(rankInfo(scored.rank, meta.counts.countries - meta.counts.insufficient)) : ''}
                </div>
              </div>
              <div className="coverage">
                <div className="hero-label">Coverage <Info label="data coverage" sourceId="score"><p>Share of the data-limited scored indicators available for this country. Below {pct(meta.coverage_threshold)} no overall score is shown; pillar values use only what exists.</p></Info></div>
                <div className="cov-value">{pct(c.coverage)}</div>
              </div>
            </div>
            {c.insufficient && (
              <p className="callout">Limited coverage: {pct(c.coverage)} of the scored indicators{(c.n_pillars ?? 4) < (meta.min_pillars ?? 3) ? ` and ${c.n_pillars} of 4 pillars` : ''} are available
                (at least {pct(meta.coverage_threshold)} needed), so it has no official score or rank.{c.provisional?.score != null ? ` The provisional score uses the ${c.provisional.n_pillars} pillars it has${c.provisional.geopolitical_security_only ? ' (Geopolitical: the security sub-score alone, because dependency data is missing)' : ''}; it is hatched on the map.` : ' It has fewer than 2 pillars: not enough data to rank.'}</p>
            )}
            <div className="pillars">
              {meta.pillars.map((pl) => {
                const row = (
                  <div className="pillar-row">
                    <span className="pillar-label">{label(pl)}</span>
                    <Bar value={c.pillars[pl]} />
                    {c.pillars[pl] == null && pl === 'geopolitical' && c.provisional?.geopolitical_security_only && c.provisional.pillars.geopolitical != null
                      ? <span className="pillar-value provisional" title="Provisional: the security sub-score alone (no dependency data), placed against the official pillar; used only for the provisional score">{c.provisional.pillars.geopolitical.toFixed(0)}*</span>
                      : <span className="pillar-value">{c.pillars[pl] == null ? 'no data' : c.pillars[pl]!.toFixed(0)}</span>}
                  </div>
                )
                const explain = pillarExplain(c, pl, meta)
                const line = explain && <p className="pillar-explain">{explain}</p>
                if (pl !== 'geopolitical' || !c.subscores) return <div key={pl}>{row}{line}</div>
                return (
                  <Fragment key={pl}><details className="pillar-sub">
                    <summary>{row}</summary>
                    <div className="sub-bars">
                      {Object.entries(meta.subscores ?? {}).map(([k, name]) => {
                        const v = (c.subscores as Record<string, number | null>)[k]
                        return (
                          <div key={k} className="pillar-row">
                            <span className="pillar-label">{name}</span>
                            <Bar value={v} />
                            <span className="pillar-value">{v == null ? 'no data' : v.toFixed(0)}</span>
                          </div>
                        )
                      })}
                      <Info label="geopolitical sub-scores" sourceId="score"><p>Sub-scores are 0–100 before the pillar becomes a percentile.
                        Security = the highest of conflict deaths, neighbour conflict, sanctions and embargoes (so a war is never averaged away).
                        Dependency = the average of the energy-import, trade-openness and top-partner percentiles (at least 2 of the 3 needed).
                        The pillar is their 50/50 mean; without dependency data the pillar is unavailable (security alone made small states with missing trade data look safe).</p></Info>
                    </div>
                  </details>{line}</Fragment>
                )
              })}
            </div>
            {ready ? (
              <>
                <KeyFacts c={c} context={factDefs} countries={p.countries} part="key" />
                {p.network !== undefined && <NetworkMetricsSection c={c} doc={p.network} removed={p.removedNodes?.includes(c.iso3)} onToggleRemove={p.onToggleRemove ? () => p.onToggleRemove!(c.iso3) : undefined} />}
                {/* everything else sits behind one "Show more" (closed by default, remembered for the session) */}
                <Section title="Show more" persist="overview-more" summary="area, density, urban population, languages, currency, economy, energy, commodities, migration">
                  <KeyFacts c={c} context={factDefs} countries={p.countries} part="rest" />
                  <Section title="Economic profile" persist="profile" summary={profilePreview(c)}>
                    <ProfileBody c={c} defs={factDefs} />
                  </Section>
                  <EnergySection c={c} countries={p.countries} peer={peer} importsDef={meta.scored_indicators.find((d) => d.id === 'energy_imports')} />
                  {p.commodities !== undefined && <CommoditiesSection c={c} profiles={p.commodities} />}
                  {c.migration && <MigrationSection m={c.migration} name={c.name} />}
                </Section>
              </>
            ) : <Skeleton rows={4} />}
          </>
        )}

        {p.tab !== 'overview' && !ready && <Skeleton rows={6} />}

        {ready && p.tab === 'economy' && (
          <>
            <h3 className="grp">{label('economic')} <span className="muted">· {c.pillars.economic == null ? 'no data' : c.pillars.economic.toFixed(0)}</span></h3>
            {acc(byPillar('economic'))}
            <h3 className="grp">{label('fiscal')} <span className="muted">· {c.pillars.fiscal == null ? 'no data' : c.pillars.fiscal.toFixed(0)}</span></h3>
            {acc(byPillar('fiscal'))}
            {solvency.length > 0 && <SolvencySection c={c} countries={p.countries} defs={solvency} />}
          </>
        )}

        {ready && p.tab === 'governance' && (
          <>
            <div className="line-row">
              <span className="muted">Regime type</span> <b>{c.regime ? c.regime.regime : 'no data'}</b>
              {c.regime && <> <span className="muted">({c.regime.year})</span> <Info label="regime type" sourceId="regime"><p>Context only, not scored.</p><SrcNote source={c.regime.source} asOf={c.regime.as_of} /></Info></>}
            </div>
            {c.leaders && c.leaders.length > 0 && (
              <Section title="Leaders" summary={c.leaders[0].name}>
                <ul className="plain">
                  {c.leaders.map((l) => (
                    <li key={l.role + l.name}><span className="muted">{l.role}:</span> {l.name}{l.since ? <span className="muted"> (since {l.since})</span> : null}</li>
                  ))}
                </ul>
                <Info label="leaders" sourceId="leaders"><p>Per Wikidata (head of state P35, head of government P6); may lag recent events.</p><SrcNote source="Wikidata" asOf={c.leaders[0].as_of} /></Info>
              </Section>
            )}
            {acc(byPillar('governance'))}
          </>
        )}

        {ready && p.tab === 'conflict' && (
          <>
            {c.conflict && (
              <Section title={`UCDP organized violence, ${c.conflict.year}`} summary={`${fmtValue(c.conflict.fatalities, 'fatalities')} deaths`}>
                <div className="ind-meta"><span>{c.conflict.events.toLocaleString('en-US')} events</span><span className="muted">UCDP best estimate</span>
                  <Info label="UCDP" sourceId="conflict_fatalities"><p>Conflicts named exactly as UCDP names them.</p><SrcNote source={c.conflict.source} asOf={c.conflict.as_of} /></Info></div>
                {c.conflict.conflicts.length > 0 ? (
                  <ul className="plain conflicts">
                    {c.conflict.conflicts.map((k) => (
                      <li key={k.name}><strong>{k.name}</strong> <span className="muted">· {k.type} · {fmtValue(k.fatalities, 'fatalities')} deaths</span></li>
                    ))}
                  </ul>
                ) : <p className="muted">No UCDP-recorded organized violence in {c.conflict.year}.</p>}
              </Section>
            )}
            <h3 className="grp">{meta.subscores?.security ?? 'Security & sanctions'} <span className="muted">· {c.subscores?.security == null ? 'no data' : c.subscores.security.toFixed(0)}</span></h3>
            {acc(bySub('security'))}
            <h3 className="grp">{meta.subscores?.dependency ?? 'Trade & external dependency'} <span className="muted">· {c.subscores?.dependency == null ? 'no data' : c.subscores.dependency.toFixed(0)}</span></h3>
            {acc(bySub('dependency'))}
          </>
        )}

        {ready && p.tab === 'geopolitics' && (
          p.relations ? (
            <>
              <div className="line-row muted">Facts as published by each source <Info label="relations" sourceId="relations"><p>Who imposed what, and when, as published by the cited source; never a judgment.
                On the globe, zoom out (or press &quot;World view&quot;) to color every country by its relation to {c.name}.</p></Info></div>
              <TradeAndAllies c={c} p={p} />
              {wars.length > 0 && (
                <Section title="Interstate armed conflict" summary={wars.map((r) => p.nameOf(r.from === c.iso3 ? r.to : r.from)).join(', ')}>
                  <ul className="rel-list">
                    {wars.map((r) => (
                      <li key={r.id}>
                        <div className="rel-title"><i className="dot" style={{ background: RELATION_COLORS.armed_conflict }} />with <strong>{p.nameOf(r.from === c.iso3 ? r.to : r.from)}</strong>
                          {' '}<Info label="UCDP dyad" sourceId="relations"><SrcNote source={r.source} asOf={r.as_of} /></Info></div>
                        <div className="rel-sub">{r.title}</div>
                      </li>
                    ))}
                  </ul>
                </Section>
              )}
              {disputes > 0 && <div className="line-row muted">WTO trade disputes (since 2018): {disputes} active <Info label="WTO disputes" sourceId="relations"><p>Neutral information: disputes are routine trade litigation, including between allies, and are not shown as hostility on the map. Listed below with the other records.</p></Info></div>}
              <Section title={`Concerning ${c.name}`} summary={`${received.length} record${received.length === 1 ? '' : 's'}`}>
                {relList(received, 'received')}
              </Section>
              <Section title={`By ${c.name}`} summary={`${imposed.length} record${imposed.length === 1 ? '' : 's'}`}>
                {relList(imposed, 'imposed')}
              </Section>
            </>
          ) : <p className="muted">Relations data not loaded.</p>
        )}

        {ready && p.tab === 'alliances' && treaties.length > 0 && (
          <div className="treaties">
            <div className="prof-title">Treaty partners <Info label="treaties" sourceId="treaties"><p>Bilateral and plurilateral defence treaties, added only where the treaty text could be read from a primary source.
              The clause type and article are quoted from the text; status is what the text and source state. Context only.</p>
              {(p.treaties?.not_added.length ?? 0) > 0 && <p className="muted">Not added (text not verifiable): {p.treaties!.not_added.map((n) => n.pair).join(', ')}.</p>}</Info></div>
            {treaties.map((t) => (
              <div key={t.id} className="treaty-line">
                <b>{t.parties.filter((x) => x !== c.iso3).map((x) => p.nameOf(x)).join(', ')}</b>
                <span className="muted"> · {t.clause_type} ({t.article}) · signed {t.signed.slice(0, 4)}{t.in_force ? `, in force ${t.in_force.slice(0, 4)}` : ''}</span>{' '}
                <Info label={t.title} sourceId="treaties"><p><b>{t.title}</b></p><p>{t.article}: &ldquo;{t.quote}&rdquo;</p><p>{t.status}</p><SrcNote source={t.source} asOf={t.as_of} /></Info>
              </div>
            ))}
          </div>
        )}
        {ready && p.tab === 'alliances' && (
          p.alliances ? (
            blocs.length ? (
              <>
                <div className="chips">
                  {blocs.map(({ bloc, status }) => (
                    <a key={bloc.id} className={`chip ${status !== 'member' ? 'chip-partner' : ''}`} href={bloc.official_source_url ?? bloc.source_url} target="_blank" rel="noreferrer"
                      title={`${BLOC_TYPE_LABEL[bloc.type]} · ${status} · source: ${bloc.source} (${bloc.as_of})`}>
                      {bloc.name}{status !== 'member' && <span className="chip-status"> {status}</span>}
                    </a>
                  ))}
                  <Info label="alliances" sourceId="alliances"><p>Membership is context only and never enters the risk score. Each bloc is checked against the organization&apos;s own member list.</p></Info>
                </div>
                <Section title="Bloc details">
                  <ul className="plain bloc-list">
                    {blocs.map(({ bloc, status }) => (
                      <li key={bloc.id}><strong>{bloc.name}</strong> <span className="muted">· {BLOC_TYPE_LABEL[bloc.type]} · {status} · {bloc.source}, as of {bloc.as_of}</span></li>
                    ))}
                  </ul>
                </Section>
              </>
            ) : <p className="muted">Not a member of any of the tracked blocs.</p>
          ) : <p className="muted">Alliance data not loaded.</p>
        )}
      </div>
    </aside>
  )
}
