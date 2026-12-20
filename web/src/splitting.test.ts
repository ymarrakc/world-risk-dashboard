// Code splitting: heavy or rarely used views are lazy-loaded, never imported statically into the entry chunk.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = __dirname
const read = (f: string) => readFileSync(join(SRC, f), 'utf8')
const LAZY = ['GlobeView', 'NetworkGraph', 'NetworkGraph3D', 'ComparePage', 'HowItWorks', 'SourcesPage', 'ChokepointCard', 'StatePanel', 'ReplaysCard']

describe('code splitting', () => {
  const app = read('App.tsx')
  it('App lazy-loads the heavy views and imports at most their types statically', () => {
    for (const m of LAZY) {
      expect(app, m).toContain(`const ${m} = lazy(() => import('./components/${m}'))`)
      expect(app, m).not.toMatch(new RegExp(`^import ${m}\\b`, 'm'))
      expect(app, m).not.toMatch(new RegExp(`^import \\{[^}]*\\} from './components/${m}'`, 'm'))
    }
    expect(app).toMatch(/^import type \{ MarkerDatum, PointDatum \} from '\.\/components\/GlobeView'/m)
  })
  it('charts (recharts) load on demand from the country panel', () => {
    const panel = read('components/CountryPanel.tsx')
    expect(panel).toContain("lazy(() => import('./TrendChart'))")
    expect(panel).not.toMatch(/^import TrendChart/m)
  })
  it('only the lazy components import three.js, react-globe.gl, recharts or d3-force', () => {
    const files = [...readdirSync(SRC).filter((f) => /\.tsx?$/.test(f) && !f.includes('.test.')),
      ...readdirSync(join(SRC, 'components')).map((f) => `components/${f}`)]
    const allowed = new Set(['components/GlobeView.tsx', 'components/NetworkGraph.tsx', 'components/NetworkGraph3D.tsx', 'components/TrendChart.tsx', 'components/ReplaysCard.tsx'])
    for (const f of files) {
      if (allowed.has(f)) continue
      expect(read(f), f).not.toMatch(/from '(three|three\/examples[^']*|react-globe\.gl|recharts|d3-force)'/)
    }
  })
  it('every lazy view has a Suspense loading state', () => {
    for (const m of LAZY) expect(app, m).toMatch(new RegExp(`<Suspense fallback=\\{<Loading[^>]*/>\\}>[\\s\\S]{0,40}<${m}|<Suspense fallback=\\{<Loading[^>]*/>\\}>\\s*\\{networksOn`))
  })
})

describe('stylesheet sanity', () => {
  it('styles.css stays a normal size with balanced braces (guards against a scripted edit gone wrong)', () => {
    const css = read('styles.css')
    expect(css.length).toBeLessThan(120_000)
    expect((css.match(/\{/g) ?? []).length).toBe((css.match(/\}/g) ?? []).length)
  })
})
