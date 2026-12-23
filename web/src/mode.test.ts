// One mode at a time; caption and pill always describe the same mode.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { activeMode, captionFor, clearsFor, directionText, pillFor, type CaptionInput } from './mode'

const base: CaptionInput = { networksOn: false, scenarioActive: false, commodityId: '', blocId: '', measureId: 'overall',
  measureLabel: 'Overall risk score', measureKind: 'score', measureRamp: 'risk', countries: 176 }

describe('mode', () => {
  it('default: no mode, the overall risk heatmap', () => {
    expect(activeMode(base)).toBeNull()
    expect(captionFor(base)).toBe('Overall risk score, 176 countries, higher = riskier')
    expect(pillFor(base)).toBeNull()
  })
  it('a scenario without any country estimate (Panama alone) does not claim to show exposure', () => {
    const c = { ...base, scenarioActive: true, scenarioLabel: 'Panama drought (50%)', scenarioKind: 'maritime' as const }
    expect(captionFor({ ...c, scenarioEstimated: false })).toBe('Scenario: Panama drought (50%). No country estimate for this chokepoint; the map shows the risk score.')
    expect(captionFor({ ...c, scenarioEstimated: true })).toContain("share of each country's trade exposed")
  })
  it('precedence matches the map: networks > scenario > commodity > alliance > Color by', () => {
    const all = { ...base, networksOn: true, scenarioActive: true, commodityId: 'crude_oil', blocId: 'NATO', measureId: 'inflation' }
    expect(activeMode(all)).toBe('networks')
    expect(activeMode({ ...all, networksOn: false })).toBe('scenario')
    expect(activeMode({ ...all, networksOn: false, scenarioActive: false })).toBe('commodity')
    expect(activeMode({ ...all, networksOn: false, scenarioActive: false, commodityId: '' })).toBe('alliance')
    expect(activeMode({ ...base, measureId: 'inflation' })).toBe('measure')
  })
  it('turning a coloring mode on clears every other one; Networks clears nothing', () => {
    expect(clearsFor('commodity')).toEqual({ scenario: true, commodity: false, alliance: true, measure: true })
    expect(clearsFor('scenario')).toEqual({ scenario: false, commodity: true, alliance: true, measure: true })
    expect(clearsFor('measure')).toEqual({ scenario: true, commodity: true, alliance: true, measure: false })
    expect(clearsFor('alliance')).toEqual({ scenario: true, commodity: true, alliance: false, measure: true })
    expect(clearsFor('networks')).toEqual({ scenario: false, commodity: false, alliance: false, measure: false })
  })
  it('captions name what is shown', () => {
    expect(captionFor({ ...base, scenarioActive: true, scenarioLabel: 'Strait of Hormuz closed', scenarioKind: 'maritime' }))
      .toBe("Scenario: Strait of Hormuz closed, share of each country's trade exposed")
    expect(captionFor({ ...base, scenarioActive: true, scenarioLabel: 'Russia sanctioned', scenarioKind: 'network' })).toMatch(/trade lost$/)
    expect(captionFor({ ...base, commodityId: 'crude_oil', commodityLabel: 'Crude oil' })).toBe('Crude oil: share of world production by country')
    expect(captionFor({ ...base, measureId: 'gov_effectiveness', measureLabel: 'Government effectiveness', measureRamp: 'risk_reversed' }))
      .toBe('Government effectiveness, 176 countries, higher = less risk')
    expect(captionFor({ ...base, relationsOf: 'France' })).toMatch(/^Relations of France/)
  })
  it('pills', () => {
    expect(pillFor({ ...base, scenarioActive: true, scenarioLabel: 'Strait of Hormuz closed' })).toBe('What if: Strait of Hormuz closed')
    expect(pillFor({ ...base, networksOn: true, networkLabel: 'Sanctions' })).toBe('Networks: Sanctions')
    expect(pillFor({ ...base, commodityId: 'x', commodityLabel: 'Wheat' })).toBe('Commodity: Wheat')
  })
  it('direction words', () => {
    expect(directionText('risk')).toBe('higher = riskier'); expect(directionText('context')).toMatch(/not scored/)
  })
  it('App shows the caption from the same mode input', () => {
    const app = readFileSync(join(__dirname, 'App.tsx'), 'utf8')
    expect(app).toContain('const caption = captionFor(modeInput)')
    expect(app).toMatch(/<p className="caption" role="status"[^>]*>\{caption\}<\/p>/)
  })
  it('App routes every mode switch through one exclusive() and the pill clears the active mode', () => {
    const app = readFileSync(join(__dirname, 'App.tsx'), 'utf8')
    expect(app).toContain("const setCommodityId = useCallback((id: string) => { if (id) exclusive('commodity'); setCommodityIdRaw(id) }, [exclusive])")
    expect(app).toMatch(/if \(!isEmpty\(sc\)\) \{? ?exclusive\('scenario'\)/)
    expect(app).toContain("if (id) exclusive('alliance')")
    expect(app).toContain("onChange={(e) => { exclusive('measure'); setMeasureId(e.target.value) }}")
    expect(app).toMatch(/const clearMode = \(\) => \{[\s\S]{0,500}m === 'networks'\) leaveNetworks\(\)[\s\S]{0,300}m === 'scenario'\) \{? ?setScenario[\s\S]{0,200}m === 'commodity'\) setCommodityIdRaw\(''\)/)
    expect(app).toMatch(/<button type="button" aria-label=\{`Clear: \$\{pill\}`\}[^>]*onClick=\{clearMode\}/)
  })
})
