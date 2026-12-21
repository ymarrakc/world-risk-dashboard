// Headless browser check for the persona presets ("View as" dock at the bottom right, always visible). No dependency: Chrome DevTools
// protocol over Node's WebSocket. Usage: node scripts/personas-browser-check.mjs <app url> <screenshot dir>
// (Chrome must run with --remote-debugging-port=9222)
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const [url = 'http://localhost:4173/world-risk-dashboard/', outDir = '../docs/screenshots'] = process.argv.slice(2)
mkdirSync(outDir, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const errors = []
const checks = []
const check = (ok, what) => { checks.push([ok, what]); console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${what}`) }

// Expected views. The addresses are personaSearch(id): personas.test.ts pins these exact strings, so this list and the
// module cannot drift apart unnoticed. The pill and caption texts are mode.ts pillFor / captionFor for each mode.
const PRESETS = {
  trader: { search: '?layers=maritime&com=crude_oil&panel=commodities', panel: 'Commodities', pill: 'Commodity: Crude oil', caption: 'Crude oil: share of world production by country', layers: ['maritime'] },
  macro: { search: '?measure=pillar_fiscal&panel=fx', panel: 'Currencies', pill: 'Color by: Fiscal & external pillar', caption: 'Fiscal & external pillar, 176 countries, higher = riskier', layers: [] },
  geopolitics: { search: '?layers=conflict&net=sanctions', panel: 'Networks', pill: 'Networks: Sanctions', caption: 'Networks: Sanctions, links between countries (annual flows or recorded ties)', layers: ['conflict'] },
}
const params = (s) => [...new URLSearchParams(s).entries()].map(([k, v]) => `${k}=${v}`).sort().join('&')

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
  const send = (method, p = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params: p })) })
  const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text + ' ' + expression); return r.result.result.value }
  const until = async (expr, what, ms = 25000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await ev(expr).catch(() => false)) return true; await sleep(150) } throw new Error(`timeout waiting for ${what}`) }
  const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(outDir, name), Buffer.from(r.result.data, 'base64')); console.log('  screenshot', name) }
  await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable')
  return { send, ev, until, shot, close: async () => { await send('Target.closeTarget', { targetId: target.id }).catch(() => {}); ws.close() } }
}

/** A fresh visit: clean local storage (demo welcome card marked as seen, so it doesn't cover the cards), then the address. */
async function fresh(p, width, search = '') {
  await p.send('Emulation.setDeviceMetricsOverride', { width, height: 860, deviceScaleFactor: 1, mobile: false })
  await p.send('Page.navigate', { url })
  await p.until(`!!document.querySelector('.rail')`, 'the app')
  await p.ev(`localStorage.clear(); sessionStorage.clear(); localStorage.setItem('wrd:demo:v1', 'seen'); 0`)
  await p.send('Page.navigate', { url: url + search })
  await p.until(`!!document.querySelector('.rail')`, 'the app')
  await sleep(1500)
}

/** The state the page shows now, for comparing with a preset. */
const state = (p) => p.ev(`JSON.stringify({
  search: location.search, hash: location.hash,
  pills: document.querySelectorAll('.mode-pill').length, pill: document.querySelector('.mode-pill-text')?.textContent ?? null,
  caption: document.querySelector('.caption')?.textContent ?? '', panel: document.querySelector('.rail-panel .rail-head h2')?.textContent ?? null,
  netTab: [...document.querySelectorAll('.net-panel button[aria-pressed="true"], .net-panel .seg-btn.on, .net-panel .on')].map((b) => b.textContent).join('|'),
  country: !!document.querySelector('aside.panel'), headline: !!document.querySelector('.headline') })`).then(JSON.parse)

function verify(id, s, where) {
  const e = PRESETS[id]
  check(params(s.search) === params(e.search), `${where}${id}: address ${s.search} has the parameters of personaSearch (${e.search})`)
  check(s.panel === e.panel && (id !== 'geopolitics' || s.netTab.includes('Sanctions')), `${where}${id}: ${e.panel} panel open${id === 'geopolitics' ? ', Sanctions tab' : ''} (${s.panel}${s.netTab ? `, ${s.netTab}` : ''})`)
  check(s.pills === 1 && s.pill === e.pill && s.caption === e.caption, `${where}${id}: one pill "${s.pill}", caption "${s.caption}"`)
  const layers = (new URLSearchParams(s.search).get('layers') ?? '').split(',').filter(Boolean).sort()
  check(JSON.stringify(layers) === JSON.stringify([...e.layers].sort()), `${where}${id}: layers ${JSON.stringify(layers)}`)
  const q = new URLSearchParams(s.search)
  check(!s.country && !s.hash.startsWith('#/c/') && !q.get('scn') && !q.get('replay') && !s.headline, `${where}${id}: no country panel, no scenario, no replay`)
}

const p = await page()
for (const width of [1440, 1024]) {
  console.log(`\n== ${width}px wide`)
  await fresh(p, width)
  const LAYOUT = `(() => {
    const r = (el) => el && el.getBoundingClientRect()
    const hit = (a, b) => !!(a && b && !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top))
    const dock = r(document.querySelector('.persona-dock'))
    const others = { caption: '.caption', legend: '.legend-chip', footer: '.footer', rail: '.rail', railPanel: '.rail-panel', country: 'aside.panel', cards: '.starters', graphTools: '.net-toolbar, .net-tools, .graph-toolbar' }
    const hits = Object.entries(others).filter(([, sel]) => [...document.querySelectorAll(sel)].some((el) => hit(dock, r(el)))).map(([k]) => k)
    return { buttons: [...document.querySelectorAll('.persona-dock .persona')].map((b) => b.textContent), visible: !!dock && dock.width > 0 && dock.bottom <= innerHeight && dock.right <= innerWidth,
      bottomRight: !!dock && innerWidth - dock.right < 30 && innerHeight - dock.bottom < 80, hits }
  })()`
  await p.until(`!!document.querySelector('.persona-dock')`, 'the View as dock')
  let lay = await p.ev(LAYOUT)
  check(lay.buttons.join('|') === 'Trader|Macro|Geopolitics' && lay.visible && lay.bottomRight, `the View as dock sits at the bottom right (${lay.buttons.join(', ')})`)
  check(!lay.hits.length, `on the start screen it overlaps nothing (${lay.hits.join(', ') || 'no overlap'})`)
  check(await p.ev(`!document.querySelector('.starters [data-persona]')`), 'the presets are no longer inside the Start here cards')
  await p.shot(`personas-cards-${width}.png`)
  // the case from the user's screenshot: the Map and layers panel open
  await p.ev(`document.querySelector('[data-rail="map"]').click()`); await sleep(600)
  lay = await p.ev(LAYOUT)
  check(lay.visible && !lay.hits.length && (await p.ev(`!!document.querySelector('.rail-panel')`)), `with the Map and layers panel open the dock is still visible and clear (${lay.hits.join(', ') || 'no overlap'})`)
  await p.ev(`document.querySelector('.persona-dock [data-persona="macro"]').click()`); await sleep(1800)
  verify('macro', await state(p), 'from the Map panel → ')
  // with a country open, the panel ends above the dock
  await p.ev(`window.__wrd.select('JPN'); 0`); await sleep(2500)
  lay = await p.ev(LAYOUT)
  check(lay.visible && !lay.hits.includes('country'), `with a country panel open the dock does not cover it (${lay.hits.join(', ') || 'no overlap'})`)
  if (width === 1440) await p.shot('personas-dock-country-1440.png')

  // each preset from a fresh visit, then its link in a fresh page
  for (const id of Object.keys(PRESETS)) {
    await fresh(p, width)
    await p.until(`!!document.querySelector('.persona-dock [data-persona="${id}"]')`, `the ${id} button`)
    await p.ev(`document.querySelector('.persona-dock [data-persona="${id}"]').click()`); await sleep(id === 'geopolitics' ? 3500 : 2500)
    const s = await state(p)
    verify(id, s, '')
    check(await p.ev(`document.querySelector('.persona-dock [data-persona="${id}"]').getAttribute('aria-pressed') === 'true' && document.querySelectorAll('.persona-dock [aria-pressed="true"]').length === 1`), `${id}: its button is marked as the current view`)
    lay = await p.ev(LAYOUT)
    check(lay.visible && !lay.hits.length, `${id}: the dock stays visible and overlaps nothing (${lay.hits.join(', ') || 'no overlap'})`)
    await p.shot(`personas-${id}-${width}.png`)
    const q = await page()
    await fresh(q, width, s.search); await sleep(id === 'geopolitics' ? 3000 : 1500)
    const t = await state(q)
    check(t.panel === s.panel && t.pill === s.pill && params(t.search) === params(s.search) && t.caption === s.caption, `${id}: its link in a fresh page shows the same panel, pill, caption and layers`)
    await q.close()
  }

  // switching: Trader, Macro, Geopolitics, Trader, straight from the dock (no Start here in between)
  await fresh(p, width)
  for (const id of ['trader', 'macro', 'geopolitics', 'trader']) {
    await p.ev(`document.querySelector('.persona-dock [data-persona="${id}"]').click()`); await sleep(id === 'geopolitics' ? 3000 : 1800)
    verify(id, await state(p), 'switch → ')
  }

  // from a busy state: a scenario on and a country open, then the dock directly (runPersona must clear everything itself)
  await fresh(p, width)
  await p.ev(`[...document.querySelectorAll('.starter')].find((b) => b.textContent.includes('Hormuz')).click()`); await sleep(2500)
  await p.ev(`window.__wrd.select('FRA'); 0`); await sleep(2500)
  const busy = await state(p)
  check(new URLSearchParams(busy.search).get('scn') && busy.country, `busy state set up: scenario ${new URLSearchParams(busy.search).get('scn')} and France open`)
  await p.ev(`document.querySelector('.persona-dock [data-persona="macro"]').click()`); await sleep(2000)
  verify('macro', await state(p), 'busy → ')
  // and a replay
  await fresh(p, width, '?replay=red_sea'); await p.until(`(document.querySelector('.caption')?.textContent ?? '').startsWith('Replay:')`, 'a replay', 25000)
  await p.ev(`document.querySelector('.persona-dock [data-persona="trader"]').click()`); await sleep(2500)
  verify('trader', await state(p), 'replay → ')
}

console.log('\nconsole errors:', errors.length ? errors : 'none')
check(errors.length === 0, 'no console errors and no page errors')
await p.close()
const failed = checks.filter(([ok]) => !ok)
console.log(`\n${checks.length - failed.length} of ${checks.length} checks passed`)
process.exit(failed.length ? 1 : 0)
