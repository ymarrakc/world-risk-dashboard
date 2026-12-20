import { shortName } from '../network'
import { useMemo, useState } from 'react'
import type { Scored } from '../score'
import { useSessionOpen } from '../ui'
import type { Country, PillarId } from '../types'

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

export default function RankTable({ countries, scored, selected, onSelect, highlight, embedded, riskiestFirst }: Props & { embedded?: boolean; riskiestFirst?: boolean }) {
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'rank', desc: !!riskiestFirst })
  const [q, setQ] = useState('')

  const rows = useMemo(() => {
    const val = (c: Country, k: SortKey): number | string | null => {
      if (k === 'name') return c.name
      if (k === 'rank') return scored.get(c.iso3)?.rank ?? null
      if (k === 'overall') return c.insufficient ? null : scored.get(c.iso3)?.overall ?? null
      if (k === 'coverage') return c.coverage
      return c.pillars[k]
    }
    const needle = q.trim().toLowerCase()
    const filtered = countries.filter(
      (c) => !needle || c.name.toLowerCase().includes(needle) || c.iso3.toLowerCase() === needle,
    )
    return filtered.sort((a, b) => {
      const va = val(a, sort.key), vb = val(b, sort.key)
      if (va === null && vb === null) return a.name.localeCompare(b.name)
      if (va === null) return 1 // missing always last
      if (vb === null) return -1
      const cmp = typeof va === 'string' ? va.localeCompare(vb as string) : (va as number) - (vb as number)
      return sort.desc ? -cmp : cmp
    })
  }, [countries, scored, sort, q])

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
                  <td className="num">{s?.rank ?? '–'}</td>
                  <td className="left name-cell" title={c.name}>
                    {shortName(c.name)}{c.insufficient && <span className="badge warn" title="Fewer than 3 of the 4 pillars: not ranked">insufficient</span>}
                  </td>
                  <td className="num strong">{c.insufficient ? '–' : fmt(s?.overall)}</td>
                  <td className="num">{fmt(c.pillars.economic)}</td>
                  <td className="num">{fmt(c.pillars.fiscal)}</td>
                  <td className="num">{fmt(c.pillars.governance)}</td>
                  <td className="num">{fmt(c.pillars.geopolitical)}</td>
                  <td className="num">{Math.round(c.coverage * 100)}%</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>}
    </section>
  )
}
