import { describe, expect, it } from 'vitest'
import { TOUR_STEPS } from './components/Tour'

describe('tour buttons (B3)', () => {
  it('the primary button is in the same slot on every step; the last step says Done there, Back stays, Skip is hidden', async () => {
    const { renderToStaticMarkup } = await import('react-dom/server')
    const { createElement } = await import('react')
    const { default: Tour } = await import('./components/Tour')
    for (let i = 0; i < TOUR_STEPS.length; i++) {
      const html = renderToStaticMarkup(createElement(Tour, { open: true, onClose: () => {}, start: i }))
      const nav = html.slice(html.indexOf('<span class="tour-nav">'))
      const buttons = [...nav.matchAll(/<button[^>]*class="([^"]*)"[^>]*>([^<]*)<\/button>/g)].map((m) => [m[1], m[2]])
      expect(buttons.map((b) => b[1]), `step ${i}`).toEqual(['Back', i === TOUR_STEPS.length - 1 ? 'Done' : 'Next']) // Back first, primary last: same slot
      expect(buttons[1][0]).toContain('primary')
      const skipHidden = /tour-skip"[^>]*style="visibility:hidden"/.test(html)
      expect(skipHidden, `step ${i}`).toBe(i === TOUR_STEPS.length - 1)
      expect(/tour-back"[^>]*style="visibility:hidden"/.test(html), `step ${i}`).toBe(i === 0)
    }
  })
})

describe('legend and tour box (B4)', () => {
  it('one color key and one title: the row under the legend only appears for extra layers, with no second color bar', async () => {
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const app = readFileSync(join(__dirname, 'App.tsx'), 'utf8')
    const head = app.slice(app.indexOf('<div className="chip-head"'), app.indexOf('</div>', app.indexOf('<div className="chip-head"')))
    expect(head).toContain('chip-tag'); expect(head).not.toContain('chip-ramp'); expect(head).not.toContain('{title}')
    expect(app).toMatch(/\{extras\.length > 0 && \(\s*<div className="chip-head"/)
    const css = readFileSync(join(__dirname, 'styles.css'), 'utf8')
    expect(css).toMatch(/\.tour \{ left: auto; right: 12px; bottom: 84px; transform: none; \}/) // bottom right, above View as: never over the legend
  })
})
