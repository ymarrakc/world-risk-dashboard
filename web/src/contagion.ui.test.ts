// Contagion in the app: caption and pill (a sub-state of Networks), one mode at a time, clicks, Reset, stepper, colors, lazy.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CONTEXT_RAMP, NO_DATA, RISK_RAMP } from './colors'
import { CONTAGION_LABEL, CONTAGION_NETWORKS, contagionAvailable, contagionCaption, IMPACT_NO_DATA, IMPACT_NONE, IMPACT_NOT_EST, impactColor } from './contagionView'
import { deltaE } from './cvd'
import { activeMode, captionFor, pillFor, type CaptionInput } from './mode'

const app = readFileSync(join(__dirname, 'App.tsx'), 'utf8')
const panel = readFileSync(join(__dirname, 'components/ContagionPanel.tsx'), 'utf8')
const graph = readFileSync(join(__dirname, 'components/NetworkGraph.tsx'), 'utf8')
const base: CaptionInput = { networksOn: true, scenarioActive: false, commodityId: '', blocId: '', measureId: 'overall', measureLabel: 'Overall risk score', measureKind: 'score', measureRamp: 'risk', countries: 176, networkLabel: 'Wheat trade' }

describe('contagion: caption, pill and availability', () => {
  it('a sub-state of Networks: caption names network, origin and alpha; pill says Contagion', () => {
    const c = { ...base, contagion: { network: 'Wheat trade', origin: 'Russia', alpha: 0.5 } }
    expect(activeMode(c)).toBe('networks')
    expect(captionFor(c)).toBe('Contagion (stylized model, not a forecast): Wheat trade, origin Russia, alpha 0.5')
    expect(pillFor(c)).toBe('Contagion: Wheat trade')
    expect(captionFor(base)).toMatch(/^Networks: Wheat trade/) // off: the normal Networks caption
    expect(contagionCaption({ network: 'Trade (all goods)', origin: 'Suez Canal closed', alpha: 0.3 })).toContain('origin Suez Canal closed, alpha 0.3')
  })
  it('runs on Trade and the six commodity networks only', () => {
    expect(CONTAGION_NETWORKS.length).toBe(7)
    for (const n of ['trade', 'commodity_wheat', 'commodity_natural_gas']) expect(contagionAvailable(n)).toBe(true)
    for (const n of ['energy', 'sanctions', 'alliances', null]) expect(contagionAvailable(n)).toBe(false)
  })
  it('the "not a forecast" label is fixed at the top of the panel', () => {
    expect(CONTAGION_LABEL).toBe('Stylized exposure model, not a forecast. It uses 2024 trade shares and ignores prices, stocks, rerouting and substitution.')
    expect(panel).toMatch(/<p className="ctg-label" role="note">\{CONTAGION_LABEL\}<\/p>/)
  })
})

describe('contagion: colors (impact is not risk)', () => {
  it('impact uses the sequential context ramp, never the risk ramp; no data and not reached are distinct', () => {
    expect(impactColor(0.3, false)).toBe(CONTEXT_RAMP[5]); expect(impactColor(0.005, false)).toBe(CONTEXT_RAMP[0]); expect(impactColor(2, false)).toBe(CONTEXT_RAMP[6])
    expect(impactColor(0, false)).toBe(IMPACT_NONE); expect(impactColor(undefined, false)).toBe(IMPACT_NONE)
    expect(impactColor(0.3, true)).toBe(IMPACT_NO_DATA); expect(IMPACT_NO_DATA).toBe(NO_DATA)
    // a direct hit that is not estimated is never drawn as "not reached"; a positive model impact keeps its color
    expect(impactColor(0, false, true)).toBe(IMPACT_NOT_EST); expect([IMPACT_NONE, IMPACT_NO_DATA, ...CONTEXT_RAMP]).not.toContain(IMPACT_NOT_EST)
    expect(impactColor(0.3, false, true)).toBe(CONTEXT_RAMP[5])
    for (const c of CONTEXT_RAMP) expect(RISK_RAMP).not.toContain(c)
    expect(deltaE(IMPACT_NONE, IMPACT_NO_DATA)).toBeGreaterThan(5)
  })
})

describe('contagion: one mode at a time and interaction (App wiring)', () => {
  it('turning Contagion on ends a scenario or replay; a scenario, a replay, a preset or leaving Networks turns it off', () => {
    expect(app).toMatch(/const toggleContagion = useCallback\(\(\) => \{[\s\S]{0,140}clearScenarioRef\.current\(\)/)
    expect(app).toMatch(/if \(!isEmpty\(sc\)\) \{ exclusive\('scenario'\); setCtgOn\(false\) \}/)
    expect(app).toContain("setWhatifTab('replays'); setCtgOn(false)")
    expect(app).toMatch(/const leaveNetworks = useCallback\(\(\) => \{\s*setNetworksOn\(false\); setCtgOn\(false\)/)
    expect(app).toMatch(/const runPersona = [\s\S]{0,200}setCtgOn\(false\)/)
    expect(app).toContain("if (ctgOn && (netDim === '3d' || (netId != null && !contagionAvailable(netId)))) setCtgOn(false)") // 2D only in v1
  })
  it('while on, node color = model impact only, a click sets the origin and Shift-click adds or removes', () => {
    expect(app).toMatch(/if \(ctgOn && ctgView\) return impactColor\(ctgView\.impact\[id\], ctgNoData\.has\(id\), id in ctgView\.notEstimated\)/)
    expect(app).toContain('onNodeClick={ctgOn ? ctgClick : focusNode}')
    expect(app).toMatch(/if \(shift\) return cur\.some\(\(o\) => o\.iso3 === id\) \? cur\.filter\(\(o\) => o\.iso3 !== id\) : \[\.\.\.cur, \{ iso3: id, severity: 1 \}\]/)
    expect(app).toMatch(/return \[\{ iso3: id, severity: cur\.find/)
    expect(graph).toContain('if (n) p.onNodeClick(n.id, ev.shiftKey)')
  })
  it('transmitting edges are always drawn, like ghosted edges; origins get a white ring', () => {
    expect(app).toMatch(/if \(ctgHot\?\.size\) \{ \/\/ Contagion: edges passing on impact this round are always drawn/)
    expect(graph).toMatch(/const ring = !!p\.rings\?\.has\(n\.id\)/)
  })
  it('panel: Reset clears the origins and the result; the stepper stays within 0..rounds; Play respects reduced motion', () => {
    expect(panel).toMatch(/const reset = \(\) => \{ setResult\(null\); setRound\(0\); setPlaying\(false\); p\.setOrigins\(\[\]\)/)
    expect(panel).toMatch(/aria-label="Previous round" disabled=\{round <= 0\}/)
    expect(panel).toMatch(/aria-label="Next round" disabled=\{round >= result\.res\.rounds\}/)
    expect(panel).toMatch(/if \(reducedMotion\(\)\) \{ setRound\(result\.res\.rounds\); setPlaying\(false\); return \}/)
  })
  it('lazy: the panel and the model load only when Contagion is on (no static import in App)', () => {
    expect(app).toContain("const ContagionPanel = lazy(() => import('./components/ContagionPanel'))")
    expect(app).not.toMatch(/^import \{[^}]*\} from '\.\/contagion'$/m) // no value import of the model
    expect(app).toMatch(/^import type \{ Origin \} from '\.\/contagion'$/m) // types only (erased at build time)
    expect(readFileSync(join(__dirname, '../scripts/check-bundle.mjs'), 'utf8')).toContain("'ContagionPanel-'")
  })
})

describe('contagion: ?ctg= share link', async () => {
  const { decodeCtg, encodeCtg } = await import('./contagionView')
  it('encodes, decodes and round-trips', () => {
    const s = { network: 'commodity_wheat', type: 'countries' as const, origins: [{ iso3: 'RUS', severity: 1 }, { iso3: 'UKR', severity: 0.5 }], cp: { id: 'suez', r: 1 }, alpha: 0.5 }
    expect(encodeCtg(s)).toBe('net.commodity_wheat~o.RUS.1~o.UKR.0.5~a.0.5')
    expect(decodeCtg(encodeCtg(s))).toEqual(s)
    const c = { network: 'trade', type: 'chokepoint' as const, origins: [], cp: { id: 'suez', r: 0.5 }, alpha: 0.3 }
    expect(encodeCtg(c)).toBe('net.trade~cp.suez.50~a.0.3'); expect(decodeCtg(encodeCtg(c))).toEqual(c)
  })
  it('drops malformed tokens; no or unsupported network gives null', () => {
    expect(decodeCtg('net.commodity_wheat~o.rus.1~o.RUS.2~o.UKR.x~a.5~bogus~o.EGY.0.25')).toEqual({ network: 'commodity_wheat', type: 'countries', origins: [{ iso3: 'EGY', severity: 0.25 }], cp: { id: 'suez', r: 1 }, alpha: 0.5 })
    expect(decodeCtg('o.RUS.1~a.0.5')).toBeNull(); expect(decodeCtg('net.sanctions~o.RUS.1')).toBeNull(); expect(decodeCtg('')).toBeNull()
    expect(decodeCtg('net.commodity_wheat~cp.suez.100')?.type).toBe('countries') // chokepoints only on Trade
    expect(decodeCtg('net.trade~cp.suez.70')?.type).toBe('countries') // only 25, 50, 100
  })
  it('App: the link is written while Contagion is on, read at start and on Back/Forward, and runs once restored', () => {
    expect(app).toMatch(/decodeCtg\(new URLSearchParams\(window\.location\.search\)\.get\('ctg'\)\)/)
    expect(app).toContain("u.searchParams.set('ctg', encodeCtg(")
    expect(app).toMatch(/addEventListener\('popstate', onCtg\)/)
    expect(panel).toMatch(/if \(p\.autoRun && W/)
  })
})

describe('contagion: cascade in the UI', async () => {
  const { contagionCaption, decodeCtg, encodeCtg } = await import('./contagionView')
  it('the caption names the cascade model instead of alpha; the link keeps the model', () => {
    expect(contagionCaption({ network: 'Wheat trade', origin: 'Russia', alpha: 0.5, model: 'cascade' })).toBe('Contagion (stylized model, not a forecast): Wheat trade, origin Russia, cascade (each country passes it on once)')
    const s = { network: 'commodity_wheat', type: 'countries' as const, origins: [{ iso3: 'RUS', severity: 1 }], cp: { id: 'suez', r: 1 }, alpha: 0.5, model: 'cascade' as const }
    expect(encodeCtg(s)).toBe('net.commodity_wheat~o.RUS.1~a.0.5~m.cascade'); expect(decodeCtg(encodeCtg(s))).toEqual(s)
    expect(decodeCtg('net.trade~o.CHN.1~m.bogus')?.model).toBeUndefined()
  })
  it('the panel offers Linear and Cascade; alpha is disabled for cascade; spreader/fragility stay linear-only', () => {
    expect(panel).toMatch(/aria-label="Model"/); expect(panel).toContain("disabled={p.model === 'cascade'}")
    expect(panel).toContain("p.model === 'cascade' ? runCascade(W.dense, s) : runLinear(W.dense, s, p.alpha, W.rho)")
    expect(panel).toContain('Spreader and fragility scores are defined for the linear model.')
  })
})
