// Headless browser check for Contagion (Networks view). No dependency: Chrome DevTools protocol over Node's WebSocket.
// Usage: node scripts/contagion-browser-check.mjs <app url> <screenshot dir>   (Chrome must run with --remote-debugging-port=9222)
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
  const send = (method, p = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params: p })) })
  const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text + ' ' + expression); return r.result.result.value }
  const until = async (expr, what, ms = 25000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await ev(expr).catch(() => false)) return true; await sleep(150) } throw new Error(`timeout waiting for ${what}`) }
  const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(outDir, name), Buffer.from(r.result.data, 'base64')); console.log('  screenshot', name) }
  await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable')
  return { send, ev, until, shot, close: async () => { await send('Target.closeTarget', { targetId: target.id }).catch(() => {}); ws.close() } }
}
async function fresh(p, width, search = '') {
  await p.send('Emulation.setDeviceMetricsOverride', { width, height: 860, deviceScaleFactor: 1, mobile: false })
  await p.send('Page.navigate', { url })
  await p.until(`!!document.querySelector('.rail')`, 'the app')
  await p.ev(`localStorage.clear(); sessionStorage.clear(); localStorage.setItem('wrd:demo:v1', 'seen'); 0`)
  await p.send('Page.navigate', { url: url + search })
  await p.until(`!!document.querySelector('.rail')`, 'the app')
  await sleep(1500)
}
const setInput = (p, sel, value) => p.ev(`(() => { const i = document.querySelector(${JSON.stringify(sel)}); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, ${JSON.stringify(value)}); i.dispatchEvent(new Event('input', { bubbles: true })); return 0 })()`)
const setSelect = (p, sel, value) => p.ev(`(() => { const s = document.querySelector(${JSON.stringify(sel)}); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(s, ${JSON.stringify(value)}); s.dispatchEvent(new Event('change', { bubbles: true })); return 0 })()`)
const caption = (p) => p.ev(`document.querySelector('.caption')?.textContent ?? ''`)
const round = (p) => p.ev(`(document.querySelector('.ctg-round')?.textContent ?? '').match(/round (\\d+) of (\\d+)/)?.slice(1).map(Number) ?? null`)

const p = await page()
for (const width of [1440, 1024]) {
  console.log(`\n== ${width}px wide`)
  // 1. Networks, then Contagion; wheat; Russia; Run
  await fresh(p, width, '?net=commodity&ncom=wheat')
  await p.until(`!!document.querySelector('.ctg-toggle')`, 'the Contagion toggle')
  await p.ev(`document.querySelector('.ctg-toggle').click()`)
  await p.until(`!!document.querySelector('.ctg-panel select[aria-label="Contagion network"]')`, 'the contagion panel')
  check(await p.ev(`document.querySelector('.ctg-panel select[aria-label="Contagion network"]').value === 'commodity_wheat'`), 'Contagion opens on the current network (wheat)')
  await setInput(p, '.ctg-add', 'Russia'); await sleep(300)
  await p.until(`!document.querySelector('.ctg-panel .btn-primary').disabled`, 'Run enabled')
  await p.ev(`document.querySelector('.ctg-panel .btn-primary').click()`)
  await p.until(`document.querySelectorAll('.ctg-table tbody tr').length > 0`, 'results')
  const rows = await p.ev(`document.querySelectorAll('.ctg-table tbody tr').length`)
  const cap = await caption(p)
  check(rows === 10, `the panel lists ${rows} countries`)
  check(cap === 'Contagion (stylized model, not a forecast): Wheat trade, origin Russia, alpha 0.5', `caption names the network, origin and alpha ("${cap}")`)
  const label = await p.ev(`(() => { const l = document.querySelector('.ctg-label'); const r = l.getBoundingClientRect(); return l.textContent.includes('not a forecast') && r.height > 0 && r.bottom <= innerHeight })()`)
  check(label, 'the "Stylized exposure model, not a forecast" label is visible')
  check((await p.ev(`document.querySelector('.mode-pill-text')?.textContent`)) === 'Contagion: Wheat trade' && (await p.ev(`document.querySelectorAll('.mode-pill').length`)) === 1, 'one pill: "Contagion: Wheat trade"')
  check(await p.ev(`new URLSearchParams(location.search).get('ctg') === 'net.commodity_wheat~o.RUS.1~a.0.5'`), 'the address holds ?ctg=net.commodity_wheat~o.RUS.1~a.0.5')
  await p.shot(`contagion-wheat-russia-${width}.png`)

  // 1b. Cascade: alpha disabled, the caption names the model, results listed
  await p.ev(`[...document.querySelectorAll('.ctg-panel [aria-label="Model"] button')].find((b) => b.textContent === 'Cascade').click()`); await sleep(200)
  check(await p.ev(`document.querySelector('.ctg-panel input[aria-label="Pass-on share alpha"]').disabled`), 'Cascade: the alpha slider is disabled')
  await p.ev(`document.querySelector('.ctg-panel .btn-primary').click()`); await sleep(800)
  check((await caption(p)).endsWith('origin Russia, cascade (each country passes it on once)') && (await p.ev(`document.querySelectorAll('.ctg-table tbody tr').length`)) === 10, 'Cascade runs: 10 countries, caption names the cascade model')
  check(await p.ev(`new URLSearchParams(location.search).get('ctg') === 'net.commodity_wheat~o.RUS.1~a.0.5~m.cascade'`), 'the link keeps the model (m.cascade)')
  if (width === 1440) await p.shot('contagion-cascade-1440.png')
  await p.ev(`[...document.querySelectorAll('.ctg-panel [aria-label="Model"] button')].find((b) => b.textContent === 'Linear').click()`); await sleep(200)
  await p.ev(`document.querySelector('.ctg-panel .btn-primary').click()`); await sleep(800)

  // 2. step through rounds; Play runs and stops
  const [r0, max] = await round(p)
  check(r0 === max && max > 1, `the result opens on the last round (${r0} of ${max})`)
  await p.ev(`document.querySelector('[aria-label="Previous round"]').click()`); await sleep(200)
  check((await round(p))[0] === max - 1, 'Previous steps back one round')
  for (let k = 0; k < max + 2; k++) await p.ev(`(() => { const b = document.querySelector('[aria-label="Previous round"]'); if (!b.disabled) b.click(); return 0 })()`)
  await sleep(200)
  check((await round(p))[0] === 0 && (await p.ev(`document.querySelector('[aria-label="Previous round"]').disabled`)), 'the stepper stops at round 0 (Previous disabled)')
  const r0rows = await p.ev(`document.querySelectorAll('.ctg-table tbody tr').length`)
  check(r0rows === 0, 'round 0: nothing passed on yet (only the origin is hit)')
  await p.ev(`[...document.querySelectorAll('.ctg-stepper .link-btn')].find((b) => b.textContent === 'Play').click()`)
  await sleep(1300)
  const mid = (await round(p))[0]
  await p.until(`(document.querySelector('.ctg-round')?.textContent ?? '').startsWith('round ${max} of')`, 'Play reaching the last round', 20000)
  await sleep(600)
  check(mid > 0 && mid < max && (await p.ev(`[...document.querySelectorAll('.ctg-stepper .link-btn')].some((b) => b.textContent === 'Play')`)), `Play runs (round ${mid} after 1.3 s) and stops at round ${max}`)
  if (width === 1440) {
    await p.ev(`document.querySelector('[aria-label="Previous round"]').click(); document.querySelector('[aria-label="Previous round"]').click(); 0`); await sleep(200)
    await p.ev(`document.querySelector('[aria-label="Next round"]').click(); 0`); await sleep(300)
    await p.shot('contagion-round-1440.png')
  }

  // 3. Trade + chokepoint Suez 100%: round 0 = the Disruption headline for the same scenario
  const q = await page()
  await fresh(q, width, '?scn=cp.suez.100')
  await q.until(`document.querySelectorAll('.headline tbody tr, .headline li, .headline .hl-row').length > 0 || !!document.querySelector('.headline')`, 'the What if headline')
  await sleep(2500)
  const head = await q.ev(`[...document.querySelectorAll('.headline button, .headline tr, .headline li')].map((e) => e.textContent.trim()).filter((t) => /%/.test(t)).slice(0, 3)`)
  await q.close()
  await setSelect(p, '.ctg-panel select[aria-label="Contagion network"]', 'trade')
  await p.until(`document.querySelector('.ctg-panel select[aria-label="Contagion network"]')?.value === 'trade' && !document.querySelector('.ctg-panel [aria-label="Shock type"] button:nth-child(2)').disabled`, 'Trade loaded')
  await p.ev(`document.querySelector('.ctg-panel [aria-label="Shock type"] button:nth-child(2)').click()`)
  await p.until(`!!document.querySelector('.ctg-panel select[aria-label="Chokepoint"]')`, 'the chokepoint picker')
  await setSelect(p, '.ctg-panel select[aria-label="Chokepoint"]', 'suez')
  await p.ev(`[...document.querySelectorAll('.ctg-panel [aria-label="Reduction"] button')].find((b) => b.textContent === '100%').click()`)
  await p.until(`!document.querySelector('.ctg-panel .btn-primary').disabled`, 'Run enabled (chokepoint)', 30000)
  check(await p.ev(`[...document.querySelectorAll('.ctg-panel select[aria-label="Chokepoint"] option')].filter((o) => o.disabled).map((o) => o.value).sort().join(',') === 'cape_of_good_hope,lombok,panama,taiwan_strait'`), 'chokepoints with no estimate are disabled (Cape, Lombok, Panama, Taiwan Strait)')
  await p.ev(`document.querySelector('.ctg-panel .btn-primary').click()`); await sleep(1200)
  for (let k = 0; k < 400; k++) { const done = await p.ev(`(() => { const b = document.querySelector('[aria-label="Previous round"]'); if (b.disabled) return true; b.click(); return false })()`); if (done) break }
  await sleep(300)
  const ctgTop = await p.ev(`[...document.querySelectorAll('.ctg-table tbody tr')].slice(0, 3).map((tr) => [tr.children[0].textContent, Number(tr.children[1].textContent)])`)
  const want = head.map((t) => { const m = t.match(/^(.+?)\s*(\d+(?:\.\d+)?)%/); return m ? [m[1].trim(), Number(m[2])] : null }).filter(Boolean)
  const same = want.length === 3 && ctgTop.length === 3 && want.every(([n, pct], k) => ctgTop[k][0] === n && Math.abs(ctgTop[k][1] * 100 - pct) < 1)
  check(same, `Trade + Suez 100%, round 0 = the What if headline (${JSON.stringify(ctgTop)} vs ${JSON.stringify(want)})`)
  check((await caption(p)).includes('origin Suez Canal closed'), 'caption names the chokepoint')
  if (width === 1440) await p.shot('contagion-suez-round0-1440.png')

  // 4. a Disruption scenario turns Contagion off, and the reverse
  await p.ev(`document.querySelector('[data-rail="whatif"]').click()`); await sleep(500)
  await p.ev(`[...document.querySelectorAll('.whatif-switch .seg-btn')].find((b) => b.textContent === 'Scenarios').click()`); await sleep(300)
  await p.ev(`[...document.querySelectorAll('.dis-presets button')].find((b) => b.textContent.includes('Hormuz')).click()`); await sleep(1200)
  const afterScn = { q: await p.ev('location.search'), cap: await caption(p) }
  check(!new URLSearchParams(afterScn.q).get('ctg') && new URLSearchParams(afterScn.q).get('scn') === 'cp.hormuz.100' && !afterScn.cap.startsWith('Contagion'), 'starting a scenario turns Contagion off (no ?ctg=, caption not Contagion)')
  await p.ev(`document.querySelector('[data-rail="networks"]').click()`); await sleep(800)
  if (!(await p.ev(`!!document.querySelector('.ctg-toggle')`))) { await p.ev(`document.querySelector('[data-rail="networks"]').click()`); await sleep(1500) }
  await p.until(`!!document.querySelector('.ctg-toggle')`, 'the toggle again')
  await p.ev(`document.querySelector('.ctg-toggle').click()`); await sleep(800)
  const afterCtg = await p.ev('location.search')
  check(!new URLSearchParams(afterCtg).get('scn') && (await caption(p)).startsWith('Contagion'), 'turning Contagion on ends the scenario (no ?scn=)')

  // 5. 3D: the toggle is disabled with its note
  await p.ev(`[...document.querySelectorAll('.net-toolbar button')].find((b) => b.textContent === '3D')?.click(); 0`); await sleep(2500)
  const d3 = await p.ev(`(() => { const b = [...document.querySelectorAll('.net-toolbar .ctg-toggle')][0]; return b ? { disabled: b.disabled, note: document.getElementById('ctg-3d-note')?.textContent, on: (document.querySelector('.caption')?.textContent ?? '').startsWith('Contagion') } : null })()`)
  check(!!d3 && d3.disabled && d3.note === 'Contagion is shown in 2D' && !d3.on, `3D: the toggle is disabled with "Contagion is shown in 2D", and Contagion is off (${JSON.stringify(d3)})`)
  await p.ev(`[...document.querySelectorAll('.net-toolbar button')].find((b) => b.textContent === '2D')?.click(); 0`); await sleep(1500)

  // 6. layout at this width: nothing overlaps or is clipped (rail, panel, stepper)
  await fresh(p, width, '?ctg=net.commodity_wheat~o.RUS.1~o.UKR.1~a.0.5')
  await p.until(`document.querySelectorAll('.ctg-table tbody tr').length === 10`, 'the link result')
  const lay = await p.ev(`(() => {
    const r = (s) => document.querySelector(s)?.getBoundingClientRect()
    const panel = r('.rail-panel'), rail = r('.rail'), step = r('.ctg-stepper'), tools = r('.net-toolbar'), cap = r('.caption')
    const el = document.querySelector('.rail-panel')
    const hit = (a, b) => a && b && !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top)
    return { noHScroll: el.scrollWidth <= el.clientWidth + 1, stepInside: step.left >= panel.left - 0.5 && step.right <= panel.right + 0.5, railClear: !hit(rail, panel), toolsClear: !hit(tools, panel) && !hit(tools, cap),
      chipsFit: [...document.querySelectorAll('.ctg-chip')].every((c) => c.getBoundingClientRect().right <= panel.right + 0.5) }
  })()`)
  check(lay.noHScroll && lay.stepInside && lay.railClear && lay.toolsClear && lay.chipsFit, `layout: no horizontal scroll, stepper and origin chips inside the panel, rail clear, graph toolbar clear of the panel and the caption (${JSON.stringify(lay)})`)
  check((await caption(p)) === 'Contagion (stylized model, not a forecast): Wheat trade, origin Russia, Ukraine, alpha 0.5', 'a ?ctg= link opens straight into the result (Russia and Ukraine)')
  await p.shot(`contagion-link-${width}.png`)
}
console.log('\nconsole errors:', errors.length ? errors : 'none')
check(errors.length === 0, 'no console errors')
await p.close()
const failed = checks.filter(([ok]) => !ok)
console.log(`\n${checks.length - failed.length} of ${checks.length} checks passed`)
process.exit(failed.length ? 1 : 0)
