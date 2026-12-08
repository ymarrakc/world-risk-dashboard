// Phase 5: relations view (country coloring replaces arcs).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { RELATION_COLORS, RELATION_NONE, RELATION_SELF, relationShade } from './colors'
import { deltaE, lightness, type Vision } from './cvd'
import { dirLabel, RELATION_PRIORITY, relationView } from './relations'
import type { Relation, RelationsFile } from './types'

const DATA = join(__dirname, '..', 'public', 'data')
const rel = JSON.parse(readFileSync(join(DATA, 'relations.json'), 'utf8')) as RelationsFile
const R = (id: string, from: string, to: string, type: Relation['type']): Relation => ({
  id, from, to, type, subtype: 'x', status: 'active', start: null, end: null, title: id, source: 's', source_url: 'https://s', as_of: '2026-12-08',
})
const toy: RelationsFile = {
  generated_at: '2026-12-08',
  blocs: { EU: { name: 'EU', members: ['DEU', 'FRA'], source_url: 'https://x', as_of: 'x' }, UN: { name: 'UN', members: [], source_url: 'https://x', as_of: 'x' } },
  relations: [
    R('s1', 'USA', 'RUS', 'sanction'), R('s2', 'EU', 'RUS', 'sanction'), R('u1', 'UN', 'RUS', 'sanction'),
    R('w1', 'RUS', 'UKR', 'armed_conflict'), R('t1', 'USA', 'UKR', 'trade_dispute'), R('t2', 'CHN', 'USA', 'trade_dispute'),
    R('t3', 'USA', 'CHN', 'trade_dispute'), R('e1', 'EU', 'RUS', 'embargo'),
  ],
}

describe('relation view logic', () => {
  it('direction: sanctions by the US on Russia; EU members counted via the bloc', () => {
    const rus = relationView('RUS', toy)
    expect(rus.byCountry.get('USA')).toMatchObject({ kind: 'sanction', dir: 'on' })
    expect(rus.byCountry.get('DEU')).toMatchObject({ kind: 'sanction', dir: 'on' }) // sanction outranks embargo
    expect(rus.byCountry.get('UKR')).toMatchObject({ kind: 'armed_conflict', dir: 'mutual' })
    expect(rus.unRegimes.map((r) => r.id)).toEqual(['u1'])       // the UN is noted, not drawn
    const usa = relationView('USA', toy)
    expect(usa.byCountry.get('RUS')).toMatchObject({ kind: 'sanction', dir: 'by' })
    expect(usa.byCountry.has('CHN')).toBe(false)               // a WTO dispute is not hostility
    const deu = relationView('DEU', toy)
    expect(deu.byCountry.get('RUS')!.items[0].via).toBe('EU')
    expect(deu.byCountry.has('DEU')).toBe(false)               // never colors itself
  })

  it('the most severe relation wins: armed conflict > sanction > embargo > trade dispute', () => {
    expect(RELATION_PRIORITY).toEqual(['armed_conflict', 'sanction', 'embargo'])
    const ukr = relationView('UKR', toy)
    expect(ukr.byCountry.get('RUS')!.kind).toBe('armed_conflict')
    expect(ukr.byCountry.has('USA')).toBe(false)             // trade disputes never color the map
  })

  it('real data: Russia–Ukraine shows as armed conflict per UCDP, and Russia is under US/UK/EU sanctions', () => {
    const v = relationView('UKR', rel)
    expect(v.byCountry.get('RUS')!.kind).toBe('armed_conflict')
    expect(v.byCountry.get('RUS')!.items.some((i) => i.r.source.startsWith('UCDP'))).toBe(true)
    const r = relationView('RUS', rel)
    for (const s of ['USA', 'GBR', 'FRA']) expect(['sanction', 'armed_conflict']).toContain(r.byCountry.get(s)!.kind)
    // no sanction is ever shown as imposed on Ukraine (neutrality rule from METHODOLOGY §7)
    for (const c of relationView('UKR', rel).byCountry.values()) {
      expect(c.items.some((i) => i.r.type === 'sanction' && i.dir === 'on')).toBe(false)
    }
  })

  it('every colored country carries at least one cited source', () => {
    for (const iso of ['RUS', 'IRN', 'USA', 'CHN', 'ISR', 'PAK']) {
      for (const c of relationView(iso, rel).byCountry.values()) {
        for (const i of c.items) expect(i.r.source_url).toMatch(/^https:\/\//)
      }
    }
  })

  it('legend wording', () => {
    expect(dirLabel('sanction', 'on', 'Iran')).toBe('imposed on Iran')
    expect(dirLabel('trade_dispute', 'by', 'Japan')).toBe('dispute brought by Japan')
  })
})

describe('relations palette', () => {
  const VISIONS: Vision[] = ['normal', 'protan', 'deutan', 'tritan']
  const base = [...Object.values(RELATION_COLORS), RELATION_NONE, RELATION_SELF]

  it('the four types, "none" and the selected country are distinct for every color vision (all pairs ≥ 12)', () => {
    for (const v of VISIONS) for (let i = 0; i < base.length; i++) for (let j = i + 1; j < base.length; j++) {
      expect(deltaE(base[i], base[j], v), `${v} ${base[i]} ${base[j]}`).toBeGreaterThanOrEqual(12)
    }
  })

  it('direction is a clear lightness step within each type, and the darker shade is still distinct from "none"', () => {
    for (const k of Object.keys(RELATION_COLORS)) {
      expect(lightness(relationShade(k, 'by')) - lightness(relationShade(k, 'on'))).toBeGreaterThan(0.15)
      expect(deltaE(relationShade(k, 'on'), RELATION_NONE)).toBeGreaterThan(8)
    }
  })
})

describe('relations legend counts', () => {
  it('count every tie, not only the one that sets the color', async () => {
    const { relationCounts } = await import('./components/RelationsLegend')
    const c = relationCounts(relationView('RUS', toy))
    expect(c.get('sanction:on')).toBe(3)        // USA, DEU, FRA
    expect(c.get('embargo:on')).toBe(2)         // DEU, FRA, although sanction sets their color
    expect(c.get('armed_conflict:mutual')).toBe(1)
  })
})

describe('relations legend names the parties (Step 0)', () => {
  it('names countries, groups bloc members under the bloc, and carries source + date', async () => {
    const { relationParties } = await import('./components/RelationsLegend')
    const v = relationView('RUS', toy)
    const on = relationParties(v, 'sanction', 'on', (c) => ({ EU: 'European Union', USA: 'United States' } as Record<string, string>)[c] ?? c, () => 2)
    expect(on.names).toEqual(['European Union (2)', 'United States'])
    expect(on.sources).toEqual(['s']); expect(on.asOf).toBe('2026-12-08')
    expect(relationParties(v, 'armed_conflict', 'mutual', (c) => c, () => 0).names).toEqual(['UKR'])
  })

  it('real data: Ukraine’s legend names Russia behind the armed-conflict tie, from UCDP', async () => {
    const { relationParties } = await import('./components/RelationsLegend')
    const p = relationParties(relationView('UKR', rel), 'armed_conflict', 'mutual', (c) => c, () => 0)
    expect(p.names).toContain('RUS')
    expect(p.sources[0]).toMatch(/^UCDP/)
    expect(p.asOf).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})

describe('WTO disputes are neutral (final iteration)', () => {
  it('France and the UK are not shown as in conflict; no trade dispute colors any country', () => {
    expect(relationView('FRA', rel).byCountry.has('GBR')).toBe(false)
    for (const iso of ['USA', 'CHN', 'FRA', 'GBR', 'IND', 'BRA']) {
      for (const c of relationView(iso, rel).byCountry.values()) expect(c.items.some((i) => i.r.type === 'trade_dispute'), iso).toBe(false)
    }
  })
})
