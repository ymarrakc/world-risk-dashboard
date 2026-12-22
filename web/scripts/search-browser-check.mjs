// Headless browser check for every box that takes a country name: top bar, ranking filter, Compare to…, Cut trade, Contagion Add origin.
// No dependency: Chrome DevTools protocol over Node's WebSocket.
// Usage: node scripts/search-browser-check.mjs <app url> [devtools port]   (Chrome with --remote-debugging-port)
const [url = 'http://localhost:4173/world-risk-dashboard/', port = '9222'] = process.argv.slice(2)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const checks = [], errors = []
const check = (ok, what) => { checks.push([ok, what]); console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${what}`) }
const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json()
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r))
let id = 0; const pending = new Map()
ws.addEventListener('message', (m) => {
  const d = JSON.parse(m.data)
  if (d.id) { pending.get(d.id)?.(d); pending.delete(d.id) }
  if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description?.split('\n')[0] ?? d.params.exceptionDetails.text)
  if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push(d.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 200))
})
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })) })
const ev = async (e) => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result.result.value
const until = async (e, ms = 12000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(150)) if (await ev(e)) return true; return false }
await send('Page.enable'); await send('Runtime.enable')
await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true }) // always the build that is served now
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
const load = async (addr) => { await send('Page.navigate', { url: 'about:blank' }); await sleep(150); await send('Page.navigate', { url: url + addr }) }
await load(''); await until(`!!document.querySelector('.app')`); await ev(`localStorage.setItem('wrd:demo:v1', 'seen'); 0`)


/** type into a box the way a person does (an input event with an inputType), then press Enter */
const type = async (sel, text, enter = true) => {
  await ev(`(() => { const i = document.querySelector(${JSON.stringify(sel)}); i.focus(); i.select(); return 0 })()`)
  await send('Input.insertText', { text }); await sleep(120)
  if (enter) { for (const t of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type: t, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(t === 'keyDown' ? { text: '\r' } : {}) }) }
  await sleep(350)
}
const note = () => ev(`document.querySelector('.search-note')?.innerText.replace(/\\s+/g, ' ') ?? ''`)
const choices = () => ev(`[...document.querySelectorAll('.search-choices button')].map((b) => b.textContent).join('|')`)
const chooseNth = async (n) => { await ev(`document.querySelectorAll('.search-choices button')[${n}].click(); 0`); await sleep(350) }
const CONGOS = 'Democratic Republic of the Congo|Congo'

await load('?panel=ranking'); await until(`document.querySelectorAll('.rank-table tbody tr').length > 100`)
const TOP = '.topbar .search input'
await type(TOP, 'Congo'); check(await choices() === CONGOS && await ev('location.hash') !== '#/c/COG', `top bar: "Congo" lists both (${await choices()})`)
await chooseNth(0); check(await ev('location.hash') === '#/c/COD', 'top bar: choosing one opens it')
await until(`!!document.querySelector('.compare-to input')`)
await type('.compare-to input', 'Congo'); check(await choices() === 'Congo', 'Compare to…: "Congo" offers the other Congo only')
await load('?panel=ranking'); await until(`document.querySelectorAll('.rank-table tbody tr').length > 100`)
const F = await ev(`(() => { const i = [...document.querySelectorAll('.rail-panel input')].find((x) => x.type !== 'checkbox'); i.id = 'rank-q'; return !!i })()`)
await type('#rank-q', 'congo', false); check(F && await ev(`document.querySelectorAll('.rank-table tbody tr').length`) === 2, 'ranking filter: "congo" shows both')

await load('?panel=whatif'); await until(`!!document.querySelector('.dis-cut input')`); await ev(`document.querySelectorAll('.dis-sub').forEach((d) => { d.open = true }); 0`)
const A = '.dis-cut input:nth-of-type(1)', B = '.dis-cut input:nth-of-type(2)', scn = () => ev(`new URLSearchParams(location.search).get('scn') ?? ''`)
await type(A, 'UK', false); await type(B, 'South Korea'); check(/GBR.*KOR/.test(await scn()), `Cut trade: "UK" and "South Korea" (${await scn()})`)
await type(A, 'zzzz', false); await type(B, 'US'); check((await note()).startsWith('No match for “zzzz”'), 'Cut trade: no match says so')
await type(A, 'America', false); await type(B, 'US'); check((await note()) === 'Pick a different country', 'Cut trade: the same country twice says so')
await type(A, 'Congo', false); await type(B, 'UAE'); check(await choices() === CONGOS, 'Cut trade: "Congo" lists both')
await chooseNth(0); check(/ARE.COD/.test(await scn()), `Cut trade: the chosen one is used (${await scn()})`)

await load('?net=trade&ctg=net.trade~o.RUS.1~a.0.5'); await until(`!!document.querySelector('.ctg-add') && document.querySelectorAll('.ctg-chip').length === 1`)
const chips = () => ev(`[...document.querySelectorAll('.ctg-chip-name')].map((c) => c.textContent).join('|')`)
await type('.ctg-add', 'Turkey'); check(await chips() === 'Russia|Türkiye', `Add origin: "Turkey" (${await chips()})`)
await type('.ctg-add', 'Niger', false); check(await chips() === 'Russia|Türkiye', 'Add origin: typing alone adds nothing ("Niger" on the way to "Nigeria")')
await type('.ctg-add', 'Congo'); check(await choices() === CONGOS, 'Add origin: "Congo" lists both')
await chooseNth(0); check((await chips()).split('|').length === 3, `Add origin: the chosen one is added (${await chips()})`)
await type('.ctg-add', 'Taiwan'); check((await note()).includes('is not among the 193 UN member states covered here'), 'Add origin: Taiwan gets the neutral message')
check(errors.length === 0, `no console or page errors${errors.length ? `: ${[...new Set(errors)].slice(0, 3).join(' | ')}` : ''}`)
console.log(`${checks.filter(([ok]) => ok).length} of ${checks.length} checks passed`)
await send('Target.closeTarget', { targetId: target.id }); ws.close()
process.exit(checks.every(([ok]) => ok) ? 0 : 1)
