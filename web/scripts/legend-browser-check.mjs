// Headless browser check for the bottom-left legend block: always open, two symmetrical boxes, bottom aligned with the
// "View as" chip, no overlap. No dependency: Chrome DevTools protocol over Node's WebSocket.
// Usage: node scripts/legend-browser-check.mjs <app url> <screenshot dir>   (Chrome must run with --remote-debugging-port=9222)
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const [url = 'http://localhost:4173/world-risk-dashboard/', outDir = '../docs/screenshots'] = process.argv.slice(2)
mkdirSync(outDir, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const errors = [], checks = []
const check = (ok, what) => { checks.push([ok, what]); console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${what}`) }

const target = await (await fetch('http://127.0.0.1:9222/json/new?about:blank', { method: 'PUT' })).json()
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r))
let id = 0; const pending = new Map()
ws.addEventListener('message', (m) => {
  const d = JSON.parse(m.data)
  if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id) }
  if (d.method === 'Runtime.exceptionThrown') errors.push(`exception: ${d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text}`)
  if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push(`console.error: ${d.params.args.map((a) => a.value ?? a.description).join(' ')}`)
})
const send = (method, p = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params: p })) })
const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text); return r.result.result.value }
const until = async (expr, what, ms = 25000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await ev(expr).catch(() => false)) return; await sleep(150) } throw new Error(`timeout: ${what}`) }
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(outDir, name), Buffer.from(r.result.data, 'base64')); console.log('  screenshot', name) }
await send('Runtime.enable'); await send('Page.enable')

const LAYOUT = `(() => {
  const r = (el) => el && el.getBoundingClientRect()
  const hit = (a, b) => !!(a && b && a.width > 0 && b.width > 0 && !(a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5))
  const block = r(document.querySelector('.legend-chip')), body = r(document.querySelector('.legend-chip .chip-body')), head = r(document.querySelector('.legend-chip .chip-head')) ?? r(document.querySelector('.legend-chip .chip-body')) // B4: the layer row shows only when layers are on
  const dock = r(document.querySelector('.persona-dock .personas-row'))
  const others = { footer: '.footer', 'View as': '.persona-dock', caption: '.caption', rail: '.rail', 'rail panel': '.rail-panel', country: 'aside.panel', 'starter cards': '.starters', headline: '.headline' }
  const hits = Object.entries(others).filter(([, s]) => [...document.querySelectorAll(s)].some((el) => hit(block, r(el)))).map(([k]) => k)
  const title = document.querySelector('.legend-chip .chip-body .legend-title')
  const text = document.querySelector('.legend-chip .chip-body')?.textContent ?? ''
  return { hits, sameLeft: Math.abs(body.left - head.left) < 0.6, sameWidth: Math.abs(body.width - head.width) < 0.6, width: Math.round(block.width),
    bottomAligned: dock ? Math.abs(head.bottom - dock.bottom) < 1.5 : null, headBottom: Math.round(head.bottom), dockBottom: dock ? Math.round(dock.bottom) : null,
    fullTitle: !!title && title.scrollWidth <= title.clientWidth + 1 && getComputedStyle(title).textOverflow !== 'ellipsis', titleText: title?.textContent ?? '',
    disputed: text.includes('Disputed area'), direction: /less risk|more risk|higher = |low → high|low|share/i.test(text), button: !!document.querySelector('.legend-chip .chip-toggle'),
    label: document.querySelector('.legend-chip')?.getAttribute('aria-label')?.replace('Map legend: ', '') ?? '', inView: block.top >= 0 && block.bottom <= innerHeight }
})()`

async function fresh(width, search = '') {
  await send('Emulation.setDeviceMetricsOverride', { width, height: 860, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url })
  await until(`!!document.querySelector('.rail')`, 'app')
  await ev(`localStorage.clear(); sessionStorage.clear(); localStorage.setItem('wrd:demo:v1', 'seen'); 0`)
  await send('Page.navigate', { url: url + search })
  await until(`!!document.querySelector('.legend-chip .chip-body .legend')`, 'legend')
  await sleep(1800)
}
async function verify(name, width, opts = {}) {
  const l = await ev(LAYOUT)
  check(!l.hits.length && l.inView, `${name}: the legend block overlaps nothing${l.hits.length ? ` (overlaps ${l.hits.join(', ')})` : ''}`)
  check(l.sameLeft && l.sameWidth, `${name}: both boxes share the left edge and width (${l.width}px)`)
  check(l.bottomAligned === true, `${name}: bottom lines up with the View as chip (${l.headBottom} vs ${l.dockBottom})`)
  if (opts.measure !== false) check(l.fullTitle && l.disputed, `${name}: full title "${l.titleText}", the disputed line is shown`)
  check(!l.button, `${name}: always open, no show/hide button; label "${l.label}"`)
  await shot(`legend-${name}-${width}.png`)
  return l
}

for (const width of [1440, 1024]) {
  console.log(`\n== ${width}px wide`)
  await fresh(width)
  const l0 = await verify('start', width)
  check(l0.titleText.startsWith('Overall risk score') && /less risk/.test(await ev(`document.querySelector('.legend-chip .chip-body').textContent`)), 'start: whole measure name and the direction text ("less risk → more risk")')
  await fresh(width, '?panel=map'); await verify('map-panel', width)
  await fresh(width, '?panel=fx'); await verify('currencies-panel', width)
  await fresh(width, '#/c/JPN'); await until(`!!document.querySelector('aside.panel')`, 'country'); await sleep(2500); await verify('country', width)
  await fresh(width, '?panel=map#/c/JPN'); await until(`!!document.querySelector('aside.panel')`, 'country'); await sleep(2500); await verify('country-panel', width)
  // the legend follows the active coloring mode
  await fresh(width, '?com=crude_oil'); const lc = await verify('commodity', width, { measure: false })
  check(lc.label.startsWith('Crude oil'), `commodity: the legend follows the mode ("${lc.label}")`)
  await fresh(width, '?scn=cp.hormuz.100'); await sleep(2500); const ls = await verify('scenario', width, { measure: false })
  check(/Trade exposed/.test(ls.label), `scenario: the legend follows the mode ("${ls.label}")`)
  await fresh(width, '?measure=pillar_fiscal&panel=fx'); const lm = await verify('measure-currencies', width)
  check(lm.titleText.startsWith('Fiscal & external pillar'), `Color by: the legend follows the measure ("${lm.titleText}")`)
}
console.log('\nconsole errors:', errors.length ? errors : 'none')
check(errors.length === 0, 'no console errors')
await send('Target.closeTarget', { targetId: target.id }).catch(() => {}); ws.close()
const failed = checks.filter(([ok]) => !ok)
console.log(`\n${checks.length - failed.length} of ${checks.length} checks passed`)
process.exit(failed.length ? 1 : 0)
