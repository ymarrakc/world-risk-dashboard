// B1 + B2: closing a country zooms out; an open country sits in the middle of the visible globe area, not under the panel.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { countryPanelWidth, globeOffsetX, railPanelRight, visibleCentreX } from './globeFrame'

describe('globe frame', () => {
  it('the camera-centred country lands in the middle of the visible area (window centre + offset), at 1440 and 1024 px', () => {
    for (const vw of [1440, 1280, 1024]) for (const rp of [null, 'map', 'fx']) {
      const centre = vw / 2 + globeOffsetX(vw, true, rp)
      expect(Math.abs(centre - visibleCentreX(vw, rp, true)), `${vw} ${rp}`).toBeLessThanOrEqual(0.5)
      expect(centre, `${vw} ${rp}: right of the left obstacle`).toBeGreaterThan(railPanelRight(vw, rp))
      expect(centre, `${vw} ${rp}: left of the country panel`).toBeLessThan(vw - countryPanelWidth(vw) - 12)
    }
  })
  it('1440 px, no rail panel: the globe shifts left by about half the panel width', () => {
    expect(globeOffsetX(1440, true, null)).toBe(Math.round((58 - 412) / 2))
  })
  it('phones stack the panel below the globe: no offset; nothing selected keeps the old offset', () => {
    expect(globeOffsetX(390, true, null)).toBe(0); expect(globeOffsetX(1440, false, null)).toBe(190)
  })
  it('App: closing a country flies to altitude 2.4 at the current lat/lng, then rotation resumes after the flight', () => {
    const app = readFileSync(join(__dirname, 'App.tsx'), 'utf8')
    expect(app).toMatch(/if \(!was \|\| selected \|\| networksOn\) return[\s\S]{0,260}setFocus\(\{ lat: p\.lat, lng: p\.lng, altitude: 2\.4, key \}\)/)
    expect(app).toContain('if (key === rotateAfterFly.current) { rotateAfterFly.current = null; setAutoRotate(!reducedMotion()) }')
    expect(app).toContain('offsetX={globeOffsetX(vw, !!selectedCountryountry, railPanel)}')
    const gv = readFileSync(join(__dirname, 'components/GlobeView.tsx'), 'utf8')
    expect(gv).toContain('const fly = reducedMotion() ? 0 : FLY_MS') // reduced motion: jump, no flight
  })
})
