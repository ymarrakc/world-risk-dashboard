// Collapsed "Energy" section (final iteration, phase 5). Context only, never scored.
import type { Country, IndicatorDef, PeerGroup } from '../types-energy'
import Info from './Info'
import { IndicatorRow, Section } from './CountryPanel'
import { useState } from 'react'

const LABEL: Record<string, string> = {
  coal: 'Coal', oil: 'Oil', gas: 'Gas', nuclear: 'Nuclear', hydro: 'Hydro', wind: 'Wind', solar: 'Solar',
  biofuel: 'Biofuels', other_renewables: 'Other renewables',
}

function Mix({ title, mix }: { title: string; mix: { year: number; shares: Record<string, number> } | null }) {
  if (!mix) return <p className="muted">{title}: no data.</p>
  return (
    <div className="prof-block">
      <div className="prof-title">{title} <span className="muted">({mix.year}, % share)</span></div>
      {Object.entries(mix.shares).slice(0, 6).map(([k, v]) => (
        <div key={k} className="prof-row"><span className="prof-name">{LABEL[k] ?? k}</span><span className="prof-bar"><i style={{ width: `${Math.min(100, v)}%` }} /></span><span className="prof-val">{v.toFixed(0)}%</span></div>
      ))}
    </div>
  )
}

/** One-line preview: the largest primary-energy source, e.g. "Oil 45% of primary energy (2023)". */
export function energyPreview(c: Country): string {
  const p = c.energy?.primary
  const top = p ? Object.entries(p.shares).sort((a, b) => b[1] - a[1])[0] : null
  return top ? `${LABEL[top[0]] ?? top[0]} ${top[1].toFixed(0)}% of primary energy (${p!.year})` : 'mix, import dependence'
}

export default function EnergySection({ c, countries, peer, importsDef }: { c: Country; countries: Country[]; peer: PeerGroup | null; importsDef?: IndicatorDef }) {
  const [open, setOpen] = useState(false)
  const e = c.energy
  return (
    <Section title="Energy" persist="energy" summary={energyPreview(c)}>
      <Mix title="Primary energy" mix={e?.primary ?? null} />
      <Mix title="Electricity" mix={e?.electricity ?? null} />
      {e && <div className="hint">Energy mix: {e.source}, {e.license}, as of {e.as_of}{' '}
        <Info label="energy mix" sourceId="energy"><p>Shares of primary energy and of electricity generation by source, latest year available. Context only, not part of the score.</p>
          <p>Critical minerals (USGS top producers) are not shown: no machine-readable USGS country table could be verified.</p></Info></div>}
      {importsDef && <IndicatorRow def={importsDef} country={c} countries={countries} peer={peer} open={open} onToggle={() => setOpen(!open)} />}
    </Section>
  )
}
