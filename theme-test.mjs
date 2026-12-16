// Quick light-theme check: toggle the theme on the landing page and in the workspace.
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
  if (m.method === 'Runtime.exceptionThrown') errors.push('EXCEPTION: ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text))
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push('CONSOLE: ' + m.params.args.map((a) => a.value ?? a.description ?? '').join(' '))
}
const send = (method, params = {}) => {
  const id = ++msgId
  ws.send(JSON.stringify({ id, method, params }))
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }))
}
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
  return r.result.value
}
const waitFor = async (expression, label, timeoutMs = 8000) => {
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

try {
  await send('Runtime.enable')
  await send('Page.enable')
  await send('Network.enable')
  await send('Network.setCacheDisabled', { cacheDisabled: true })
  await send('Page.navigate', { url: 'http://localhost:3000/' })
  await waitFor(`[...document.querySelectorAll('button')].some(b => b.textContent.includes('Start Backtesting'))`, 'landing')

  // toggle to light theme (the ThemeToggle is the pill in the header)
  const toggleInfo = await evaluate(`(() => {
    const el = document.querySelector('[aria-label^="Switch to light theme"]')
    if (!el) return { found: false, labels: [...document.querySelectorAll('[aria-label]')].map(e => e.getAttribute('aria-label')) }
    el.click()
    return { found: true, tag: el.tagName }
  })()`)
  console.log('  toggle:', JSON.stringify(toggleInfo))
  await sleep(400)
  const isLight = await evaluate(`!document.documentElement.classList.contains('dark')`)
  console.log(`  light mode applied: ${isLight}`)
  console.log('  html class now:', await evaluate(`document.documentElement.className`))
  await shot('ui-7-light-landing')

  // start session and screenshot the workspace in light mode
  await evaluate(`[...document.querySelectorAll('button')].find(b => b.textContent.includes('Start Backtesting')).click()`)
  await waitFor(`document.querySelector('[role=dialog]') !== null`, 'dialog')
  await evaluate(`[...document.querySelectorAll('button')].find(b => b.textContent.includes('Start backtesting')).click()`)
  await waitFor(`document.querySelector('canvas') !== null && document.body.textContent.includes('Balance')`, 'workspace')
  await sleep(800)
  await shot('ui-8-light-workspace')
  console.log('  workspace light theme OK')

  console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no runtime errors')
  process.exit(errors.length ? 1 : 0)
} catch (e) {
  console.error('FAIL:', e.message)
  if (errors.length) console.error(errors.join('\n'))
  process.exit(1)
}
