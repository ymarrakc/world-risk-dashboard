// Headless browser check for the Currencies panel (no dependency: Chrome DevTools protocol over Node's WebSocket).
// Usage: node scripts/fx-browser-check.mjs <app url> <screenshot dir>   (Chrome must run with --remote-debugging-port=9222)
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const [url = 'http://127.0.0.1:4173/', outDir = '../docs/screenshots'] = process.argv.slice(2)
mkdirSync(outDir, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const target = await (await fetch('http://127.0.0.1:9222/json/new?about:blank', { method: 'PUT' })).json()
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r))
let id = 0; const pending = new Map(); const errors = []
ws.addEventListener('message', (m) => {
  const d = JSON.parse(m.data)
  if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id) }
  if (d.method === 'Runtime.exceptionThrown') errors.push(`exception: ${d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text}`)
  if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push(`console.error: ${d.params.args.map((a) => a.value ?? a.description).join(' ')}`)
  if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') errors.push(`log: ${d.params.entry.text} ${d.params.entry.url ?? ''}`)
})
const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })) })
const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text + ' ' + expression); return r.result.result.value }
const until = async (expr, what, ms = 20000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await ev(expr)) return; await sleep(150) } throw new Error(`timeout waiting for ${what}`) }
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(outDir, name), Buffer.from(r.result.data, 'base64')); console.log('  screenshot', name) }
const checks = []
const check = (ok, what) => { checks.push([ok, what]); console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${what}`) }
await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable')

for (const width of [1440, 1024]) {
  console.log(`\n== ${width}px wide`)
  await send('Emulation.setDeviceMetricsOverride', { width, height: 860, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: 'about:blank' })
  await send('Page.navigate', { url })
  await until(`!!document.querySelector('.rail')`, 'the app')
  await ev(`localStorage.clear(); sessionStorage.clear(); localStorage.setItem('wrd:demo:v1', 'seen'); 0`) // fresh visit, demo welcome card already seen (it would cover the screenshots)
  await send('Page.navigate', { url: url + '#/' }); await send('Page.reload')
  await until(`!!document.querySelector('[data-rail="fx"]')`, 'the Currencies rail icon')
  await sleep(1500)

  // 1. open the panel
  await ev(`document.querySelector('[data-rail="fx"]').click()`)
  await until(`document.querySelectorAll('.fx-table tbody tr').length >= 28`, 'the currency table')
  const rows = await ev(`document.querySelectorAll('.fx-table tbody tr').length`)
  check(rows >= 28 && rows <= 30, `panel opens with the currency table (${rows} rows)`)
  check(await ev(`document.querySelector('.fx-head').textContent.includes('Not live prices') && /as of \\d{4}-\\d{2}-\\d{2}/.test(document.querySelector('.fx-head').textContent) && !!document.querySelector('.fx-head a[href*="ecb.europa.eu"]')`), 'header says ECB reference rates, end of day, as of DATE, not live prices, with the source link')
  check(await ev(`document.querySelectorAll('.rail-panel').length === 1 && document.querySelector('[data-rail="fx"]').getAttribute('aria-pressed') === 'true'`), 'exactly one rail panel is open (Currencies)')
  check(await ev(`new URLSearchParams(location.search).get('panel') === 'fx'`), 'the address shows ?panel=fx')
  check(await ev(`(() => { const sc = document.querySelector('.fx-scroll'); return sc.scrollWidth <= sc.clientWidth + 1 })()`), 'every column, including 1Y and the trend, is visible without horizontal scrolling')
  check(await ev(`(() => { const tds = [...document.querySelector('.fx-table tbody tr').children].slice(2, 6).map((td) => td.getBoundingClientRect()); return tds.every((r, i) => i === 0 || (r.left > tds[i - 1].left && Math.abs(r.top - tds[0].top) < 2)) })()`), 'the 1D, 1M, YTD and 1Y cells sit side by side in one row (one column each)')
  check(await ev(`!!document.querySelector('.fx-card[aria-label="Real effective exchange rate"]') && document.querySelectorAll('.fx-bars li').length === 6`), 'REER card and the COFER bar list (6 bars) are shown')
  check(await ev(`(() => { const p = document.querySelector('.rail-panel').getBoundingClientRect(); const c = document.querySelector('.context-col .caption').getBoundingClientRect(); const l = document.querySelector('.legend-chip').getBoundingClientRect(); return c.left >= p.right && l.left >= p.right })()`), 'the caption and the legend chip sit right of the panel (no overlap)')
  await shot(`fx-panel-${width}.png`)

  // 2. sort by 1Y (first click = largest gain first)
  await ev(`[...document.querySelectorAll('.fx-th')].find((b) => b.textContent.startsWith('1Y')).click()`)
  const y1 = await ev(`[...document.querySelectorAll('.fx-table tbody tr')].map((tr) => tr.children[5].textContent.replace('−', '-').match(/[+-]?\\d+(\\.\\d+)?/)?.[0]).map(Number)`)
  const numeric = y1.filter((x) => !Number.isNaN(x))
  check(numeric.every((x, i) => i === 0 || numeric[i - 1] >= x) && (await ev(`document.querySelector('th[aria-sort="descending"]').textContent.startsWith('1Y')`)), `sorted by 1Y, largest first (${numeric.slice(0, 3).join(', ')} ...)`)

  // 3. switch to EUR
  const usdFirst = await ev(`document.querySelector('.fx-table tbody tr td.strong').textContent`)
  await ev(`[...document.querySelectorAll('.seg-btn')].find((b) => b.textContent === 'EUR').click()`)
  await sleep(300)
  const codes = await ev(`[...document.querySelectorAll('.fx-table tbody .fx-code')].map((e) => e.textContent)`)
  check(codes.includes('USD') && !codes.includes('EUR') && (await ev(`document.querySelector('.fx-unit').textContent.includes('1 EUR')`)), 'EUR base: euro row gone, US dollar row shown, unit line says per 1 EUR')
  const jpy = await ev(`[...document.querySelectorAll('.fx-table tbody tr')].find((tr) => tr.querySelector('.fx-code').textContent === 'JPY').children[1].textContent`)
  const fx = await (await fetch(new URL('data/fx/fx.json', url))).json()
  const want = fx.currencies.find((c) => c.code === 'JPY').rate_eur
  check(Math.abs(Number(jpy.replace(/,/g, '')) - want) / want < 0.001, `JPY per EUR in the table (${jpy}) matches the file (${want})`)
  await shot(`fx-panel-eur-${width}.png`)

  // 4. click JPY: the globe flies to Japan and the country panel opens
  await ev(`[...document.querySelectorAll('.fx-table tbody .fx-code')].find((e) => e.textContent === 'JPY').click()`)
  await until(`location.hash.startsWith('#/c/JPN') && !!document.querySelector('aside.panel')`, 'the Japan panel')
  check(await ev(`document.querySelector('aside.panel').textContent.includes('Japan')`), 'JPY click opens Japan (#/c/JPN) and its country panel')
  await sleep(2500) // the fly-to
  await until(`!!document.querySelector('.ecb-rate')`, 'the ECB line in the country panel', 20000).catch(() => {}) // fx.json can arrive late when the machine is busy
  const ecb = await ev(`document.querySelector('.ecb-rate')?.textContent ?? ''`)
  check(/ECB: 1 USD = [\d.,]+ JPY/.test(ecb) && /\d{4}-\d{2}-\d{2}/.test(ecb), `country panel shows the ECB rate and date ("${ecb.trim()}")`)
  await shot(`fx-japan-${width}.png`)
  if (width >= 1280) { // wide screens keep the rail panel open next to the country panel: the REER card shows the selected country
    await ev(`(() => { const p = document.querySelector('.rail-panel'); p.scrollTop = p.scrollHeight; return 0 })()`); await sleep(400)
    const reer = await ev(`document.querySelector('.fx-reer')?.textContent ?? ''`)
    check(/^Japan: REER 1-year change: [+−]\d+\.\d{2}% \(\d{4}-\d{2}\)/.test(reer), `REER card shows the selected country ("${reer}")`)
    await shot(`fx-cards-${width}.png`)
  }

  // 5. a country with no ECB rate
  await ev(`location.hash = '#/c/NGA'`)
  await until(`location.hash.startsWith('#/c/NGA') && document.querySelector('aside.panel')?.textContent.includes('Nigeria')`, 'the Nigeria panel')
  await sleep(1500)
  check(await ev(`!document.querySelector('.ecb-rate')`), 'Nigeria (no ECB rate): the currency line is unchanged, no ECB text')
  await shot(`fx-no-ecb-${width}.png`)
  await ev(`history.replaceState(null, '', location.pathname + location.search)`)
}
console.log('\nconsole errors:', errors.length ? errors : 'none')
check(errors.length === 0, 'no console errors')
await send('Target.closeTarget', { targetId: target.id }).catch(() => {})
ws.close()
const failed = checks.filter(([ok]) => !ok)
console.log(`\n${checks.length - failed.length} of ${checks.length} checks passed`)
process.exit(failed.length ? 1 : 0)
