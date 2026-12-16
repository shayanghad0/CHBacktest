// Measures landing-page frame rate + main-thread responsiveness over CDP.
const DEBUG_PORT = 9222
const BASE = `http://127.0.0.1:${DEBUG_PORT}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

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
const errors = []
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data)
  if (m.id && pending.has(m.id)) {
    const { resolve, reject } = pending.get(m.id)
    pending.delete(m.id)
    m.error ? reject(new Error(m.error.message)) : resolve(m.result)
    return
  }
  if (m.method === 'Runtime.exceptionThrown') errors.push('EXCEPTION: ' + (m.params.exceptionDetails.exception?.description ?? ''))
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

const measureFps = `
  new Promise(resolve => {
    let frames = 0
    const start = performance.now()
    function tick(now) {
      frames++
      if (now - start >= 2500) resolve(frames / ((now - start) / 1000))
      else requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
`

try {
  await send('Runtime.enable')
  await send('Page.enable')
  await send('Network.enable')
  await send('Network.setCacheDisabled', { cacheDisabled: true })
  await send('Page.navigate', { url: 'http://localhost:3000/' })
  await sleep(2500)

  // wiggle the mouse over the page while measuring (worst case: hover states active)
  const mousePromise = (async () => {
    for (let i = 0; i < 25; i++) {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 100 + (i % 10) * 60, y: 150 + (i % 5) * 40 })
      await sleep(100)
    }
  })()

  const fps = await evaluate(measureFps)
  await mousePromise

  // main-thread responsiveness: how long a trivial task queues for
  const lag = await evaluate(`
    new Promise(resolve => {
      const t0 = performance.now()
      requestAnimationFrame(() => resolve(performance.now() - t0))
    })
  `)

  console.log(`landing FPS with mouse movement: ${fps.toFixed(1)}`)
  console.log(`worst rAF scheduling delay:     ${lag.toFixed(1)} ms`)
  console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no runtime errors')
  process.exit(errors.length || fps < 50 ? 1 : 0)
} catch (e) {
  console.error('FAIL:', e.message)
  process.exit(1)
}
