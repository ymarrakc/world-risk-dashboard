import { shortName } from '../network'
import { useMemo, useState } from 'react'
import type { Scored } from '../score'
import { useSessionOpen } from '../ui'
import type { Country, PillarId } from '../types'
import { matchCountries, noMatchMessage } from '../names'

type SortKey = 'rank' | 'name' | 'overall' | PillarId | 'coverage'

interface Props {
  countries: Country[]
  scored: Map<string, Scored>
  selected: string | null
  onSelect: (iso3: string) => void
  highlight: Set<string> | null
}

const COLS: { key: SortKey; label: string; title: string }[] = [
  { key: 'rank', label: '#', title: 'Rank (1 = lowest risk)' },
  { key: 'name', label: 'Country', title: 'Country' },
  { key: 'overall', label: 'Score', title: 'Overall risk score (0–100)' },
  { key: 'economic', label: 'Econ', title: 'Economic pillar (percentile 0–100)' },
  { key: 'fiscal', label: 'Fisc', title: 'Fiscal & external pillar (percentile 0–100)' },
  { key: 'governance', label: 'Gov', title: 'Governance pillar (percentile 0–100)' },
  { key: 'geopolitical', label: 'Geo', title: 'Geopolitical exposure pillar (percentile 0–100)' },
  { key: 'coverage', label: 'Cov', title: 'Share of indicators available' },
]

/** Which countries the ranking lists: everyone with an official or provisional score; thin-data ones unless hidden.
 *  Countries with neither (fewer than 2 pillars) are listed below the table instead. */
/** Sort key of the Rank column. A thin-data country sorts just after the official country whose rank number it is placed
 *  at (≈N follows #N): an official rank leads a provisional one. */
export function rankKey(s: Scored | undefined): number | null {
  return s?.rank ?? (s?.thin && s.placedRank != null ? s.placedRank + 0.5 : null)
}

export function listed(countries: Country[], scored: Map<string, Scored>, hideThin: boolean): Country[] {
  return countries.filter((c) => !(c.insufficient && !scored.get(c.iso3)?.thin) && !(hideThin && scored.get(c.iso3)?.thin))
}

export default function RankTable({ countries, scored, selected, onSelect, highlight, embedded, riskiestFirst }: Props & { embedded?: boolean; riskiestFirst?: boolean }) {
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'rank', desc: !!riskiestFirst })
  const [q, setQ] = useState('')
  const [hideThin, setHideThin] = useState(false) // thin-data countries are shown by default (with a badge)

  // matched against all countries, so a match that isn't listed is explained instead of falling through to a weaker one
  const matches = useMemo(() => (q.trim() ? new Set(matchCountries(countries, q)) : null), [countries, q])
  const rows = useMemo(() => {
    const val = (c: Country, k: SortKey): number | string | null => {
      if (k === 'name') return c.name
      const s = scored.get(c.iso3)
      if (k === 'rank') return rankKey(s) // ≈N follows the official #N (see rankKey)
      if (k === 'overall') return c.insufficient && !s?.thin ? null : s?.overall ?? null
      if (k === 'coverage') return c.coverage
      return c.pillars[k]
    }
    const filtered = listed(countries, scored, hideThin).filter((c) => !matches || matches.has(c))
    return filtered.sort((a, b) => {
      const va = val(a, sort.key), vb = val(b, sort.key)
      if (va === null && vb === null) return a.name.localeCompare(b.name)
      if (va === null) return 1 // missing always last
      if (vb === null) return -1
      const cmp = typeof va === 'string' ? va.localeCompare(vb as string) : (va as number) - (vb as number)
      return sort.desc ? -cmp : cmp
    })
  }, [countries, scored, sort, matches, hideThin])
  const emptyNote = rows.length || !matches ? '' : !matches.size ? noMatchMessage(q)
    : `Not in this list: ${[...matches].map((c) => `${shortName(c.name)} (${scored.get(c.iso3)?.thin ? 'thin data, hidden' : 'not enough data to rank'})`).join(', ')}.`
  const nRanked = countries.filter((c) => scored.get(c.iso3)?.rank != null).length
  const nThin = countries.filter((c) => scored.get(c.iso3)?.thin).length
  const unranked = countries.filter((c) => c.insufficient && !scored.get(c.iso3)?.thin)
  const thinTip = (c: Country) => `Thin data: provisional score, not official. ${(c.provisional?.reasons ?? []).join('; ')}.${c.provisional?.geopolitical_security_only ? ' Geopolitical uses the security sub-score alone (no dependency data).' : ''} Missing: ${(c.provisional?.missing ?? []).slice(0, 8).join(', ')}${(c.provisional?.missing.length ?? 0) > 8 ? ', …' : ''}. Coverage ${Math.round(c.coverage * 100)}%.`

  const click = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: key !== 'rank' && key !== 'name' }))

  const fmt = (v: number | null | undefined) => (v === null || v === undefined ? '–' : v.toFixed(0))
  const [openRaw, setOpen] = useSessionOpen('ranking')
  // inside a rail panel the card is always open and its own header is hidden (the panel has the title)
  const open = !!embedded || openRaw

  return (
    <section className={`card collapsible ${open ? 'open table-card' : ''}`} aria-label="Country ranking">
      <div className="card-head">
        <button type="button" className="coll-head" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className="acc-caret">{open ? '▾' : '▸'}</span><h2>Ranking</h2>
          <span className="muted rank-note">Rank 1 = lowest risk</span>
        </button>
        {open && <button type="button" className="link-btn small" aria-label="Flip rank order"
          title={sort.key === 'rank' && sort.desc ? 'Show rank 1 (lowest risk) first' : 'Show the riskiest first'}
          onClick={() => setSort((s) => ({ key: 'rank', desc: !(s.key === 'rank' && s.desc) }))}>⇅ flip</button>}
        {open && <input className="table-search" placeholder="Filter countries…" value={q}
          onChange={(e) => setQ(e.target.value)} aria-label="Filter ranking" />}
      </div>
      {open && (
        <div className="rank-meta">
          <span className="muted">{nRanked} countries ranked, {nThin} with thin data</span>
          <label className="rank-thin-toggle"><input type="checkbox" checked={hideThin} onChange={(e) => setHideThin(e.target.checked)} /> Hide thin-data countries</label>
        </div>
      )}
      {open && <p className="rank-empty" role="status">{emptyNote}</p>}
      {open && <div className="table-scroll">
        <table className="rank-table">
          <thead>
            <tr>
              {COLS.map((c) => (
                <th key={c.key} title={c.title} onClick={() => click(c.key)}
                  aria-sort={sort.key === c.key ? (sort.desc ? 'descending' : 'ascending') : 'none'}
                  className={c.key === 'name' ? 'left' : ''}>
                  {c.label}{sort.key === c.key ? (sort.desc ? ' ▾' : ' ▴') : ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => {
              const s = scored.get(c.iso3)
              const dim = highlight && !highlight.has(c.iso3)
              return (
                <tr key={c.iso3} onClick={() => onSelect(c.iso3)} tabIndex={0} aria-label={`${c.name}: open the country panel`}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(c.iso3) } }}
                  aria-current={selected === c.iso3 ? 'true' : undefined}
                  className={`${selected === c.iso3 ? 'selected' : ''} ${dim ? 'dim' : ''}`}>
                  <td className={`num ${s?.thin ? 'thin' : ''}`} title={s?.thin ? 'Placed against the official ranks; not an official rank' : undefined}>{s?.rank ?? (s?.thin ? `≈${s.placedRank}` : '–')}</td>
                  <td className="left name-cell" title={c.name}>
                    {shortName(c.name)}{s?.thin && <span className="badge warn" title={thinTip(c)}>Thin data</span>}
                  </td>
                  <td className={`num strong ${s?.thin ? 'thin' : ''}`}>{c.insufficient && !s?.thin ? '–' : fmt(s?.overall)}</td>
                  <td className="num">{fmt(c.pillars.economic)}</td>
                  <td className="num">{fmt(c.pillars.fiscal)}</td>
                  <td className="num">{fmt(c.pillars.governance)}</td>
                  <td className={`num ${s?.thin && c.pillars.geopolitical == null ? 'thin' : ''}`} title={s?.thin && c.pillars.geopolitical == null && c.provisional?.geopolitical_security_only ? 'Provisional: security sub-score alone' : undefined}>{fmt(c.pillars.geopolitical ?? (s?.thin ? c.provisional?.pillars.geopolitical : null))}</td>
                  <td className="num">{Math.round(c.coverage * 100)}%</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {unranked.length > 0 && (
          <div className="rank-unranked">
            <h3>Not enough data to rank</h3>
            <p className="muted">{unranked.map((c) => shortName(c.name)).join(', ')} (fewer than 2 pillars).</p>
          </div>
        )}
      </div>}
    </section>
  )
}
