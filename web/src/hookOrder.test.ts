// React needs the same hooks in the same order on every render. Dashboard returns early for How it works, Sources and Compare;
// a hook below those returns runs on the map only, so switching between the map and one of them crashed the whole page
// (React errors #300 and #310). The browser check (scripts/views-browser-check.mjs) opens every page both ways.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const lines = readFileSync(join(__dirname, 'App.tsx'), 'utf8').split('\n')
const start = lines.findIndex((l) => l.startsWith('function Dashboard('))
const body = lines.slice(start, lines.findIndex((l, i) => i > start && l === '}'))

describe('Dashboard hook order', () => {
  it('no hook runs after an early return', () => {
    const early = body.findIndex((l) => /^ {2}(if \(.*(\breturn\b|\{$)|return\b)/.test(l) && /return/.test(l + body.slice(body.indexOf(l) + 1, body.indexOf(l) + 9).join(' ')))
    expect(early).toBeGreaterThan(0)
    expect(body[early]).toContain("view === 'how'")
    const late = body.slice(early).filter((l) => /^ {2}\S/.test(l) && /\buse[A-Z]\w*(<.*>)?\(/.test(l))
    expect(late, 'hooks below the first early return').toEqual([])
    expect(body.slice(0, early).filter((l) => /\buse(State|Effect|Memo|Ref|Callback)\b/.test(l)).length).toBeGreaterThan(100)
  })
})
