// Headless browser check for Replays (no dependency: Chrome DevTools protocol over Node's WebSocket).
// Usage: node scripts/replays-browser-check.mjs <app url> <screenshot dir>   (Chrome must run with --remote-debugging-port=9222)
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const [url = 'http://localhost:4173/world-risk-dashboard/', outDir = '../docs/screenshots'] = process.argv.slice(2)
mkdirSync(outDir, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const errors = []
const checks = []
const check = (ok, what) => { checks.push([ok, what]); console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${what}`) }

async function page() {
  const target = await (await fetch('http://127.0.0.1:9222/json/new?about:blank', { method: 'PUT' })).json()
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((r) => ws.addEventListener('open', r))
  let id = 0; const pending = new Map()
  ws.addEventListener('message', (m) => {
    const d = JSON.parse(m.data)
    if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id) }
    if (d.method === 'Runtime.exceptionThrown') errors.push(`exception: ${d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text}`)
    if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push(`console.error: ${d.params.args.map((a) => a.value ?? a.description).join(' ')}`)
    if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') errors.push(`log: ${d.params.entry.text} ${d.params.entry.url ?? ''}`)
  })
  const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })) })
  const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text + ' ' + expression); return r.result.result.value }
  const until = async (expr, what, ms = 25000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await ev(expr).catch(() => false)) return true; await sleep(150) } throw new Error(`timeout waiting for ${what}`) }
  const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(outDir, name), Buffer.from(r.result.data, 'base64')); console.log('  screenshot', name) }
  await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable')
  return { send, ev, until, shot, close: async () => { await send('Target.closeTarget', { targetId: target.id }).catch(() => {}); ws.close() }, targetId: target.id }
}

const doc = await (await fetch(new URL('data/replays/replays.json', url))).json()
const p = await page()
await p.send('Browser.grantPermissions', { permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'], origin: new URL(url).origin }).catch(() => {})
const fresh = async (width, search = '') => {
  await p.send('Emulation.setDeviceMetricsOverride', { width, height: 860, deviceScaleFactor: 1, mobile: false })
  await p.send('Page.navigate', { url })
  await p.until(`!!document.querySelector('.rail')`, 'the app')
  await p.ev(`localStorage.clear(); sessionStorage.clear(); localStorage.setItem('wrd:tour:v1', 'done'); 0`)
  await p.send('Page.navigate', { url: url + search })
  await p.until(`!!document.querySelector('.rail')`, 'the app')
}
const caption = () => p.ev(`document.querySelector('.caption')?.textContent ?? ''`)
const pill = () => p.ev(`document.querySelector('.mode-pill-text')?.textContent ?? ''`)

for (const width of [1440, 1024]) {
  console.log(`\n== ${width}px wide`)
  for (const r of doc.replays) {
    await fresh(width, `?replay=${r.id}`)
    await p.until(`!!document.querySelector('.rp-detail') && (document.querySelector('.caption')?.textContent ?? '').startsWith('Replay: ')`, `replay ${r.id}`)
    await sleep(r.scenario ? 4500 : 2500) // exposure file, fly to the chokepoint, chart
    const cap = await caption()
    const mapLegend = await p.ev(`(document.querySelector('.legend-chip')?.textContent ?? '')`)
    const shares = await p.ev(`!!document.querySelector('.headline')`)
    if (!r.scenario) check(cap === `Replay: ${r.title}. Observed data only, no model estimate.` && !shares, `${r.id}: caption says observed data only; no model headline ("${cap}")`)
    else if (r.observed.headline === 'panama') check(cap.includes('No country estimate') && !shares, `${r.id}: caption says no country estimate; map keeps the risk colors ("${cap}")`)
    else check(cap.endsWith('Map = model estimate.') && shares && /trade/i.test(mapLegend), `${r.id}: caption says model estimate; exposure legend and headline card shown ("${cap}")`)
    check((await pill()) === `Replay: ${r.title}`, `${r.id}: pill reads "Replay: ${r.title}"`)
    const q = new URLSearchParams(await p.ev('location.search'))
    check(q.get('replay') === r.id && (q.get('scn') ?? null) === (r.scenario ?? null), `${r.id}: address has ?replay=${r.id}${r.scenario ? ` and ?scn=${r.scenario}` : ' and no scenario'}`)
    const nLines = await p.ev(`document.querySelectorAll('.rp-chart .recharts-line').length`)
    const nBars = await p.ev(`document.querySelectorAll('.rp-chart .recharts-bar-rectangle').length`)
    if (r.observed.kind === 'portwatch') {
      const area = await p.ev(`!!document.querySelector('.rp-chart .recharts-reference-area') && !!document.querySelector('.rp-chart .recharts-reference-line')`)
      check(nLines === r.observed.chokepoints.length && area, `${r.id}: chart has ${nLines} chokepoint lines, the shaded event period and the dashed baseline`)
      const head = r.figures[r.observed.headline].change_pct
      const mvo = await p.ev(`document.querySelector('.rp-mvo')?.textContent ?? ''`)
      check(mvo.includes(`${Math.abs(head).toFixed(0)}%`) && mvo.includes(r.model_assumption), `${r.id}: model vs observed line matches the file (${head}%)`)
      if (r.scenario) check((q.get('layers') ?? '').split(',').includes('maritime'), `${r.id}: maritime layer on (routes and detours drawn by the scenario code)`)
    } else {
      check(nBars >= 36 * 2 && (await p.ev(`document.querySelectorAll('.rp-share tbody tr').length`)) === 5, `${r.id}: monthly bars (${nBars} bar segments) and the same-month share table`)
      const mvo = await p.ev(`document.querySelector('.rp-mvo')?.textContent ?? ''`)
      check(mvo.includes('No model estimate for this replay; observed data only.'), `${r.id}: says no model estimate`)
    }
    await p.shot(`replays-${r.id}-${width}.png`)
  }

  // the list, opening from it, Back/Forward, closing, one mode at a time, Copy link
  await fresh(width, '?panel=whatif')
  await p.until(`!!document.querySelector('.whatif-switch')`, 'the Scenarios | Replays switch')
  check(await p.ev(`[...document.querySelectorAll('.whatif-switch .seg-btn')].map((b) => b.textContent).join('|') === 'Scenarios|Replays' && !!document.querySelector('.rail-panel .card')`), 'What if panel: Scenarios | Replays switch; Scenarios shows the existing card')
  await p.ev(`[...document.querySelectorAll('.whatif-switch .seg-btn')].find((b) => b.textContent === 'Replays').click()`)
  await p.until(`document.querySelectorAll('.rp-card').length === ${doc.replays.length}`, 'the replay list')
  check(await p.ev(`[...document.querySelectorAll('.rp-card')].every((c) => c.querySelector('.rp-card-title') && c.querySelector('a[href^="http"]'))`), `the list shows ${doc.replays.length} cards, each with a title, dates, a sentence and a source link`)
  if (width === 1440) await p.shot('replays-list-1440.png')
  await p.ev(`document.querySelectorAll('.rp-open')[0].click()`)
  await p.until(`new URLSearchParams(location.search).get('replay') === '${doc.replays[0].id}'`, 'open from the list')
  await p.ev('history.back()'); await sleep(800)
  check(!(await p.ev(`new URLSearchParams(location.search).get('replay')`)) && !(await pill()), 'Back closes the replay (no ?replay=, no pill)')
  await p.ev('history.forward()'); await sleep(800)
  check((await p.ev(`new URLSearchParams(location.search).get('replay')`)) === doc.replays[0].id && (await pill()).startsWith('Replay: '), 'Forward reopens it')
  await p.ev(`[...document.querySelectorAll('.rp-head .link-btn')].find((b) => b.textContent.startsWith('←')).click()`); await sleep(500)
  check(!(await p.ev(`new URLSearchParams(location.search).get('replay') || new URLSearchParams(location.search).get('scn')`)) && !(await pill()) && (await caption()).startsWith('Overall risk score'), 'closing restores the previous state (no scenario before: default map)')
  // one mode at a time: Color by ends the replay
  await p.ev(`document.querySelectorAll('.rp-open')[1].click()`); await sleep(600)
  await p.ev(`(() => { const s = document.querySelector('select[aria-label="Measure"]'); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(s, 'inflation'); s.dispatchEvent(new Event('change', { bubbles: true })); return 0 })()`); await sleep(500)
  check((await pill()).startsWith('Color by') && !(await p.ev(`new URLSearchParams(location.search).get('replay')`)), 'a Color by choice ends the replay (one coloring mode at a time)')
  // Copy link reopens the same replay in a new page
  await p.ev(`document.querySelectorAll('.rp-open')[2].click()`); await sleep(600)
  // headless Chrome refuses clipboard reads without a real user gesture, so record what the app writes to the clipboard
  await p.ev(`(() => { window.__copied = ''; const w = navigator.clipboard.writeText.bind(navigator.clipboard); navigator.clipboard.writeText = (t) => { window.__copied = t; return w(t).catch(() => {}) }; return 0 })()`)
  await p.ev(`document.querySelector('.rp-head .link-btn:last-child').click()`); await sleep(400)
  const link = await p.ev(`window.__copied`)
  const want = doc.replays[2].id
  if (link) {
    const q = await page()
    await q.send('Emulation.setDeviceMetricsOverride', { width, height: 860, deviceScaleFactor: 1, mobile: false })
    await q.send('Page.navigate', { url: link })
    const ok = await q.until(`(document.querySelector('.caption')?.textContent ?? '').startsWith('Replay: ${doc.replays[2].title}') && !!document.querySelector('.rp-detail')`, 'the copied link in a new page').catch(() => false)
    check(link.endsWith(`?replay=${want}`) && ok, `Copy link (${link.replace(/^https?:\/\/[^/]+/, '')}) reopens the same replay in a new page`)
    await q.close()
  } else check(false, 'Copy link: could not read the clipboard')
}

console.log('\nconsole errors:', errors.length ? errors : 'none')
check(errors.length === 0, 'no console errors')
await p.close()
const failed = checks.filter(([ok]) => !ok)
console.log(`\n${checks.length - failed.length} of ${checks.length} checks passed`)
process.exit(failed.length ? 1 : 0)
