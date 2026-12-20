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
    expect(app).toContain('{!starterHidden && !selected && !pill && !railPanel && <StarterCards')
    expect(app).toContain('<StarterCards onDismiss={hideStarters} onRun={runStarter} onPersona={runPersona} />')
    expect(app).toMatch(/const runPersona = \(id: PersonaId\) => \{[\s\S]{0,200}hideStarters\(\)[\s\S]{0,60}clearMode\(\)/)
    expect(app).toMatch(/const runStarter = \(id: StarterId\) => \{\s*hideStarters\(\)/)
    expect(app).toContain('>Start here</button>')
  })
  it('Start as: three persona buttons with the right titles, each with its "who" line as title and description', async () => {
    const { renderToStaticMarkup } = await import('react-dom/server')
    const { createElement } = await import('react')
    const { default: StarterCards } = await import('./components/StarterCards')
    const { PERSONAS } = await import('./personas')
    const html = renderToStaticMarkup(createElement(StarterCards, { onRun: () => {}, onDismiss: () => {}, onPersona: () => {} }))
    const buttons = [...html.matchAll(/<button[^>]*data-persona="(\w+)"[^>]*>([^<]+)<\/button>/g)]
    expect(buttons.map((m) => m[2])).toEqual(['Trader', 'Macro', 'Geopolitics'])
    for (const p of PERSONAS) {
      expect(html).toContain(`title="${p.who.replace(/&/g, '&amp;')}"`)
      expect(html).toContain(`aria-describedby="persona-who-${p.id}"`)
      expect(html).toContain(`id="persona-who-${p.id}"`)
    }
    expect(html).toContain(PERSONAS[0].who) // the Trader line shows by default
    expect((html.match(/class="starter"/g) ?? []).length).toBe(4) // the four starter cards stay
  })
})
