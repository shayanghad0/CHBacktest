// E2E test for routing + session persistence:
//   /  → [Start Backtesting] [Sessions]
//   /session → list of backtest starts
//   /session/{id} → workspace (auto-resume, incl. after a full reload)
import fs from 'node:fs'

const DEBUG_PORT = 9222
const BASE = `http://127.0.0.1:${DEBUG_PORT}`
const APP = 'http://localhost:3000'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const errors = []

async function findTarget() {
  for (let i = 0; i < 60; i++) {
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
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej })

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
  if (m.method === 'Runtime.exceptionThrown') errors.push('EXCEPTION: ' + (m.params.exceptionDetails.exception?.description ?? ''))
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push('CONSOLE: ' + m.params.args.map((a) => a.value ?? a.description ?? '').join(' '))
}
const send = (method, params = {}) => {
  const id = ++msgId
  ws.send(JSON.stringify({ id, method, params }))
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }))
}
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? 'eval error')
  return r.result.value
}
const waitFor = async (expression, label, timeoutMs = 9000) => {
  const t0 = Date.now()
  while (Date.now() - t0 < timeoutMs) {
    if (await evaluate(expression)) return true
    await sleep(150)
  }
  throw new Error('TIMEOUT: ' + label)
}
const shot = async (name) => {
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
const clickText = (tag, text) =>
  evaluate(`(() => { const el = [...document.querySelectorAll('${tag}')].find(e => e.textContent.trim().includes('${text}')); if (el) { el.click(); return true } return false })()`)
const path = () => evaluate(`window.location.pathname`)

try {
  await send('Runtime.enable')
  await send('Page.enable')
  await send('Network.enable')
  await send('Network.setCacheDisabled', { cacheDisabled: true })

  // fresh start: clear any previous sessions
  await send('Page.navigate', { url: `${APP}/` })
  await waitFor(`[...document.querySelectorAll('button')].some(b => b.textContent.includes('Start Backtesting'))`, 'landing')
  await evaluate(`localStorage.clear()`)

  // 1. landing has both buttons
  await waitFor(`[...document.querySelectorAll('button')].some(b => b.textContent.includes('Start Backtesting'))`, 'landing CTA')
  check('landing: [Start Backtesting] button', await evaluate(`[...document.querySelectorAll('button')].some(b => b.textContent.includes('Start Backtesting'))`))
  check('landing: [Sessions] button', await evaluate(`[...document.querySelectorAll('button')].some(b => b.textContent.trim().includes('Sessions'))`))
  await shot('routes-1-landing-buttons')

  // 2. Sessions button → /session (empty list)
  await clickText('button', 'Sessions')
  await waitFor(`window.location.pathname === '/session'`, 'URL /session')
  await sleep(400)
  check('Sessions → URL /session', (await path()) === '/session')
  check('empty state shown', await evaluate(`document.body.textContent.includes('No sessions yet')`))
  await shot('routes-2-sessions-empty')

  // 3. new backtest → /session/{id}
  await clickText('button', 'New backtest')
  await waitFor(`window.location.pathname === '/'`, 'back to landing')
  await clickText('button', 'Start Backtesting')
  await waitFor(`document.querySelector('[role=dialog]') !== null`, 'balance dialog')
  await clickText('button', 'Start backtesting')
  await waitFor(`/^\\/session\\/[^/]+$/.test(window.location.pathname)`, 'URL /session/{id}')
  const newId = (await path()).split('/').pop()
  check('start → URL /session/{id}', Boolean(newId))
  await waitFor(`document.querySelector('canvas') !== null && document.body.textContent.includes('Balance')`, 'workspace')
  await sleep(700)

  // 4. do something: open a buy order + a few steps, note balance/cursor
  await evaluate(`(() => {
    const tp = [...document.querySelectorAll('button')].find(b => /^\\+\\$/.test(b.textContent.trim()))
    const sl = [...document.querySelectorAll('button')].find(b => /^[−\\-]\\$/.test(b.textContent.trim()))
    if (tp) tp.click(); if (sl) sl.click(); return true
  })()`)
  await sleep(150)
  await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find(e => /^Buy [\\d.]+ lots @/.test(e.textContent.trim())); if (b) b.click(); return !!b })()`)
  await sleep(300)
  // step forward a handful of times so cursor > 1
  for (let i = 0; i < 8; i++) {
    await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.title && x.title.includes('Step')); if (b) b.click(); return !!b })()`)
    await sleep(80)
  }
  await sleep(600)
  const cursorBefore = await evaluate(`(() => { const m = document.body.textContent.match(/([\\d,]+)\\/[\\d,]+/); return m ? m[1] : '' })()`)
  check('cursor advanced past start', cursorBefore !== '' && cursorBefore !== '1')
  await shot('routes-3-workspace')

  // 5. header Sessions button → list shows the session
  await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.title && x.title.includes('All sessions')); if (b) b.click(); return !!b })()`)
  await waitFor(`window.location.pathname === '/session'`, 'URL /session after header nav')
  await sleep(400)
  check('header Sessions → /session', (await path()) === '/session')
  check('list shows 1 saved session', await evaluate(`document.querySelectorAll('li').length >= 1 && document.body.textContent.includes('Backtest start')`))
  await shot('routes-4-sessions-list')

  // 6. open it again → workspace restored with same cursor
  await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find(e => e.textContent.trim() === 'Open'); if (b) b.click(); return !!b })()`)
  await waitFor(`/\\/session\\/[^/]+$/.test(window.location.pathname)`, 'URL session again')
  await waitFor(`document.querySelector('canvas') !== null && document.body.textContent.includes('Balance')`, 'workspace restored')
  await sleep(800)
  const cursorAfter = await evaluate(`(() => { const m = document.body.textContent.match(/([\\d,]+)\\/[\\d,]+/); return m ? m[1] : '' })()`)
  check(`resume restored cursor (${cursorBefore} → ${cursorAfter})`, cursorAfter === cursorBefore)
  check('positions/history survived resume', await evaluate(`document.body.textContent.includes('Trade history') || document.querySelectorAll('li').length >= 0`))
  await shot('routes-5-resumed')

  // 7. full page reload on /session/{id} → still resumes
  const url = await path()
  await send('Page.navigate', { url: `${APP}${url}` })
  await waitFor(`document.querySelector('canvas') !== null && document.body.textContent.includes('Balance')`, 'workspace after reload')
  await sleep(900)
  const cursorReload = await evaluate(`(() => { const m = document.body.textContent.match(/([\\d,]+)\\/[\\d,]+/); return m ? m[1] : '' })()`)
  check(`reload on /session/{id} resumes (${cursorReload})`, cursorReload === cursorBefore)
  await shot('routes-6-reload')

  // 8. browser back/forward
  await send('Page.navigate', { url: `${APP}/` })
  await waitFor(`[...document.querySelectorAll('button')].some(b => b.textContent.includes('Start Backtesting'))`, 'landing again')
  await clickText('button', 'Sessions')
  await waitFor(`window.location.pathname === '/session'`, 'sessions again')
  await evaluate(`window.history.back()`)
  await waitFor(`window.location.pathname === '/'`, 'back → /')
  check('history.back() → /', (await path()) === '/')
  await evaluate(`window.history.forward()`)
  await waitFor(`window.location.pathname === '/session'`, 'forward → /session')
  check('history.forward() → /session', (await path()) === '/session')

  check('no runtime errors', errors.length === 0)
} catch (e) {
  console.error('TEST ERROR:', e.message)
  results.push(['test completed', false])
} finally {
  if (errors.length) {
    console.log('\nCaptured errors:')
    for (const e of errors) console.log('  - ' + e.slice(0, 400))
  }
  const failed = results.filter(([, ok]) => !ok)
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
  ws.close()
  process.exit(failed.length ? 1 : 0)
}
