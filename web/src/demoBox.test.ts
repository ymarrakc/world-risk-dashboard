// Live demo box and welcome card (rendered to HTML), plus the legend test kept from fix B4.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DemoBox, WelcomeCard } from './components/Demo'
import { DEMO_STEPS } from './demo'

const noop = () => {}
const render = (step: number) => renderToStaticMarkup(createElement(DemoBox, { step, onBack: noop, onNext: noop, onExit: noop, onStay: noop }))

describe('demo box', () => {
  it('the primary button is in the same place on every step: Next, then Done on the last; Back stays; Skip hidden only on the last', () => {
    for (let i = 0; i < DEMO_STEPS.length; i++) {
      const html = render(i)
      const nav = html.slice(html.indexOf('<span class="demo-nav">'))
      const buttons = [...nav.matchAll(/<button[^>]*class="([^"]*)"[^>]*>([^<]*)<\/button>/g)].map((m) => [m[1], m[2]])
      expect(buttons.map((b) => b[1]), `step ${i}`).toEqual(['Back', i === DEMO_STEPS.length - 1 ? 'Done' : 'Next'])
      expect(buttons[1][0]).toBe('demo-primary')
      expect(/demo-skip"[^>]*style="visibility:hidden"/.test(html), `step ${i}`).toBe(i === DEMO_STEPS.length - 1)
      expect(/demo-back"[^>]*style="visibility:hidden"/.test(html), `step ${i}`).toBe(i === 0)
    }
  })
  it('shows "3 of 13", the progress bar, the title and text, Stay on this view, and announces the step', () => {
    const html = render(2)
    expect(html).toContain('>3 of 13</div>')
    expect(html).toMatch(/class="demo-progress"[^>]*><i style="width:23\.\d+%"/)
    expect(html).toContain(`>${DEMO_STEPS[2].title}</h2>`) // h2 since the ship pass (heading order after the page h1)
    expect(html).toContain('Stay on this view')
    expect(html).toContain('aria-live="polite"')
    expect(html).toContain('role="dialog" aria-modal="false"') // non-modal: the app stays usable
  })
  it('welcome card: the agreed title and text, Start demo and Skip of the same height (same button classes), and a ×', () => {
    const html = renderToStaticMarkup(createElement(WelcomeCard, { onStart: noop, onClose: noop }))
    expect(html).toContain('New here? See what this site can do.')
    expect(html).toContain('A short live demo. You can stop at any time.')
    expect(html).toMatch(/class="demo-primary"[^>]*>Start demo</)
    expect(html).toMatch(/class="demo-secondary"[^>]*>Skip</)
    expect(html).toContain('aria-label="Close"')
    const css = readFileSync(join(__dirname, 'styles.css'), 'utf8')
    expect(css).toMatch(/\.demo-primary, \.demo-secondary \{ height: 30px;/) // one rule: same height
  })
  it('App: Demo button in the top bar next to Search, the footer Tour link is gone, Start here stays and hides while the demo or card is open', () => {
    const app = readFileSync(join(__dirname, 'App.tsx'), 'utf8')
    const top = app.slice(app.indexOf('<header className="topbar">'), app.indexOf('</header>'))
    expect(top.indexOf('className="ctl search"')).toBeLessThan(top.indexOf('demo-btn'))
    expect(top).toContain("{demoOn ? 'Exit demo' : 'Demo'}")
    const foot = app.slice(app.indexOf('<footer className="footer">'), app.indexOf('</footer>'))
    expect(foot).not.toContain('>Tour<'); expect(foot).toContain('Start here')
    expect(app).toContain('!welcomeOpen && !demoOn && <StarterCards')
  })
})

describe('legend and tour box (B4)', () => {
  it('one color key and one title: the row under the legend only appears for extra layers, with no second color bar; the demo box keeps clear of the legend', () => {
    const app = readFileSync(join(__dirname, 'App.tsx'), 'utf8')
    const head = app.slice(app.indexOf('<div className="chip-head"'), app.indexOf('</div>', app.indexOf('<div className="chip-head"')))
    expect(head).toContain('chip-tag'); expect(head).not.toContain('chip-ramp'); expect(head).not.toContain('{title}')
    expect(app).toMatch(/\{extras\.length > 0 && \(\s*<div className="chip-head"/)
    const box = readFileSync(join(__dirname, 'components', 'Demo.tsx'), 'utf8')
    expect(box).toMatch(/\['\.legend-chip', 'aside\.panel', '\.rail-panel'/) // measured and avoided (placeBox, tested in demo.test.ts)
  })
})
