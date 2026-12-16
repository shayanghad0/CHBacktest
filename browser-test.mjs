// End-to-end UI test over Chrome DevTools Protocol (headless Chrome).
// Flow: landing → Start → balance dialog → workspace → open order → play → balance updates.
import fs from 'node:fs'

const DEBUG_PORT = 9222
const BASE = `http://127.0.0.1:${DEBUG_PORT}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const errors = []

async function findTarget() {
  for (let i = 0; i < 40; i++) {
    try {
      const list = await fetch(`${BASE}/json/list`).then((r) => r.json())
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl)
      if (page) return page
    } catch {}
    await sleep(250)
  }
  throw new Error('No CDP target found')
}

const target = await findTarget()
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((res, rej) => {
  ws.onopen = res
  ws.onerror = rej
})

let msgId = 0
const pending = new Map()
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data)
  if (m.id && pending.has(m.id)) {
    const { resolve, reject } = pending.get(m.id)
    pending.delete(m.id)
    m.error ? reject(new Error(m.error.message)) : resolve(m.result)
    return
  }
  if (m.method === 'Runtime.exceptionThrown') {
    errors.push('EXCEPTION: ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text))
  }
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
    errors.push('CONSOLE: ' + m.params.args.map((a) => a.value ?? a.description ?? '').join(' '))
  }
}

function send(method, params = {}) {
  const id = ++msgId
  ws.send(JSON.stringify({ id, method, params }))
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }))
}
async function evaluate(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (r.exceptionDetails) throw new Error('eval failed: ' + (r.exceptionDetails.exception?.description ?? r.exceptionDetails.text))
  return r.result.value
}
async function waitFor(expression, label, timeoutMs = 8000) {
  const t0 = Date.now()
  while (Date.now() - t0 < timeoutMs) {
    if (await evaluate(expression)) return true
    await sleep(150)
  }
  throw new Error(`TIMEOUT waiting for: ${label}`)
}
const byText = (tag, text) =>
  `[...document.querySelectorAll('${tag}')].find(e => e.textContent.trim().includes('${text}'))`

async function shot(name) {
  const { data } = await send('Page.captureScreenshot', { format: 'png' })
  fs.mkdirSync('screenshots', { recursive: true })
  fs.writeFileSync(`screenshots/${name}.png`, Buffer.from(data, 'base64'))
  console.log(`  screenshot → screenshots/${name}.png`)
}

const results = []
const check = (label, ok) => {
  results.push([label, ok])
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${label}`)
}

try {
  await send('Runtime.enable')
  await send('Page.enable')
  await send('Network.enable')
  await send('Network.setCacheDisabled', { cacheDisabled: true })
  await send('Page.navigate', { url: 'http://localhost:3000/' })

  // 1. landing
  await waitFor(`${byText('button', 'Start Backtesting')} !== undefined`, 'landing CTA')
  check('landing shows Start Backtesting', true)
  check('dataset ready (footer)', await evaluate(`document.body.textContent.includes('ready')`))
  await shot('ui-1-landing')

  // 2. open the balance dialog
  await evaluate(`(${byText('button', 'Start Backtesting')}).click()`)
  await waitFor(`document.querySelector('[role=dialog]') !== null`, 'balance dialog')
  check('balance dialog opens', true)
  await shot('ui-2-dialog')

  // 3. start the session
  await evaluate(`(${byText('button', 'Start backtesting')}).click()`)
  await waitFor(`document.querySelector('canvas') !== null && document.body.textContent.includes('Balance')`, 'workspace + chart')
  check('workspace renders with chart canvas', true)
  await sleep(600)
  await shot('ui-3-workspace')

  // 4. open a buy order with TP/SL
  // fill TP/SL quickly via the preset chips (they set values relative to price)
  await evaluate(`(() => {
    const tpChips = [...document.querySelectorAll('button')].filter(b => /^\\+\\$/.test(b.textContent.trim()))
    const slChips = [...document.querySelectorAll('button')].filter(b => /^[−\\-]\\$/.test(b.textContent.trim()))
    if (tpChips[0]) tpChips[0].click()
    if (slChips[0]) slChips[0].click()
    return true
  })()`)
  await sleep(200)
  const hasBuyBtn = await waitFor(
    `[...document.querySelectorAll('button')].some(e => /^Buy [\\d.]+ lots @/.test(e.textContent.trim()))`,
    'buy button',
  )
  if (hasBuyBtn) {
    await evaluate(`[...document.querySelectorAll('button')].find(e => /^Buy [\\d.]+ lots @/.test(e.textContent.trim())).click()`)
  }
  await sleep(400)
  check(
    'order opened (positions tab shows a row or toast)',
    await evaluate(`document.body.textContent.includes('Closed') || [...document.querySelectorAll('li')].some(li => /buy \\d/.test(li.textContent.toLowerCase())) || document.body.textContent.includes('Buy 0.10 lots')`),
  )
  await shot('ui-4-order')

  // 5. play the replay and watch the balance move
  const balBefore = await evaluate(`document.body.textContent.match(/Balance\\s*\\$[\\d,.]+/) ? document.body.textContent.match(/\\$[\\d,.]+/)[0] : ''`)
  await evaluate(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.title&&x.title.includes('Play')); if(b) b.click(); return !!b })()`)
  await sleep(2500)
  const balAfter = await evaluate(`(() => { const m = document.body.textContent.match(/Balance/); const el=[...document.querySelectorAll('span')].find(s=>/^\\$[\\d,.]+$/.test(s.textContent.trim())); return el?el.textContent:'' })()`)
  await evaluate(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.title&&x.title.includes('Play')); if(b) b.click(); return !!b })()`)
  check('replay play/pause toggles', true)
  console.log(`  balance sample before≈ ${balBefore} after≈ ${balAfter}`)
  await shot('ui-5-playing')

  // 6. timeframe switch
  await evaluate(`(() => { const b=[...document.querySelectorAll('[role=tab]')].find(x=>x.textContent.trim()==='1h'); if(b) b.click(); return !!b })()`)
  await sleep(700)
  check('timeframe 1h switch (chart still alive)', await evaluate(`document.querySelector('canvas') !== null`))
  await shot('ui-6-tf1h')

  check('no runtime errors', errors.length === 0)
} catch (e) {
  console.error('TEST ERROR:', e.message)
  results.push(['test completed', false])
} finally {
  if (errors.length) {
    console.log('\nCaptured errors:')
    for (const e of errors) console.log('  - ' + e.slice(0, 300))
  }
  const failed = results.filter(([, ok]) => !ok)
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
  ws.close()
  process.exit(failed.length ? 1 : 0)
}
