// Starter cards: run an existing preset or view, then step aside; reopened from "Start here".
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { setStarterDismissed, STARTER_KEY, starterDismissed, STARTERS } from './components/StarterCards'
import { PRESETS } from './disruption'

describe('starter cards', () => {
  it('four cards, each mapped to an existing preset or view', () => {
    expect(STARTERS.map((s) => s.id)).toEqual(['hormuz', 'russia', 'crude_oil', 'riskiest'])
    for (const id of ['hormuz', 'russia']) expect(PRESETS.some((p) => p.id === id), id).toBe(true)
  })
  it('dismissal is remembered and can be undone', () => {
    const m = new Map<string, string>()
    const s = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) }, removeItem: (k: string) => { m.delete(k) } }
    expect(starterDismissed(s)).toBe(false)
    setStarterDismissed(true, s); expect(m.get(STARTER_KEY)).toBe('dismissed'); expect(starterDismissed(s)).toBe(true)
    setStarterDismissed(false, s); expect(starterDismissed(s)).toBe(false)
  })
  it('App: cards only when nothing is selected, no mode is on and no panel is open; a click hides them', () => {
    const app = readFileSync(join(__dirname, 'App.tsx'), 'utf8')
    expect(app).toContain('{!starterHidden && !selected && !pill && !railPanel && !welcomeOpen && !demoOn && <StarterCards') // live demo: also hidden while the welcome card or the demo is open
    expect(app).toContain('<StarterCards onDismiss={hideStarters} onRun={runStarter} />')
    expect(app).toMatch(/const runPersona = \(id: PersonaId\) => \{[\s\S]{0,200}hideStarters\(\)[\s\S]{0,60}clearMode\(\)/)
    expect(app).toMatch(/const runStarter = \(id: StarterId\) => \{\s*hideStarters\(\)/)
    expect(app).toContain('>Start here</button>')
  })
  it('View as (bottom right): the dock is always rendered, outside the starter cards, and runs runPersona', () => {
    const app = readFileSync(join(__dirname, 'App.tsx'), 'utf8')
    expect(app).toMatch(/\{<PersonaDock onPick=\{runPersona\} active=\{matchPersona\(/)
    const dock = app.slice(app.indexOf('<PersonaDock'), app.indexOf('<PersonaDock') + 20)
    expect(app.slice(app.lastIndexOf('{', app.indexOf('<PersonaDock')) - 80, app.indexOf('<PersonaDock'))).not.toMatch(/starterHidden|railPanel &&|selected &&/) // not hidden by a panel or the cards
    expect(dock).toContain('PersonaDock')
    const css = readFileSync(join(__dirname, 'styles.css'), 'utf8')
    expect(css).toMatch(/\.persona-dock \{ position: absolute; z-index: 6; right: 12px; bottom: 40px;/)
  })
  it('the dock: three buttons with the right titles, each with its "who" line as title and description; the active one is pressed', async () => {
    const { renderToStaticMarkup } = await import('react-dom/server')
    const { createElement } = await import('react')
    const { default: PersonaDock } = await import('./components/PersonaDock')
    const { PERSONAS } = await import('./personas')
    const html = renderToStaticMarkup(createElement(PersonaDock, { active: 'macro', onPick: () => {} }))
    const buttons = [...html.matchAll(/<button[^>]*data-persona="(\w+)"[^>]*aria-pressed="(\w+)"[^>]*>([^<]+)<\/button>/g)]
    expect(buttons.map((m) => m[3])).toEqual(['Trader', 'Macro', 'Geopolitics'])
    expect(buttons.map((m) => m[2])).toEqual(['false', 'true', 'false'])
    for (const p of PERSONAS) {
      expect(html).toContain(`title="${p.who.replace(/&/g, '&amp;')}"`)
      expect(html).toContain(`aria-describedby="persona-who-${p.id}"`)
    }
    const cards = renderToStaticMarkup(createElement((await import('./components/StarterCards')).default, { onRun: () => {}, onDismiss: () => {} }))
    expect(cards).not.toContain('data-persona') // the presets moved out of the cards
    expect((cards.match(/class="starter"/g) ?? []).length).toBe(4)
  })
})
