// Bottom-left legend: the full legend is always shown; the chip under it stays in place and no longer hides it.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const app = readFileSync(join(__dirname, 'App.tsx'), 'utf8')
const css = readFileSync(join(__dirname, 'styles.css'), 'utf8')

describe('bottom-left legend', () => {
  it('always renders the full legend, with no open/close toggle', () => {
    expect(app).toContain('<div className="chip-body">{legendCard}</div>')
    expect(app).not.toMatch(/legendOpen|chip-toggle|chip-caret/)
  })
  it('keeps the chip at the same spot (left 70px, bottom 40px) and gives both boxes one width', () => {
    expect(css).toMatch(/\.legend-chip \{[^}]*left: 70px; bottom: 40px; width: min\(380px/)
    expect(css).toMatch(/\.legend-chip \{[^}]*align-items: stretch/)
  })
  it('never cuts the measure name in the legend', () => {
    expect(css).toMatch(/\.legend-chip \.legend-line \.legend-title \{[^}]*white-space: normal/)
  })
})
