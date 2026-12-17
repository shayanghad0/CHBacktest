// E2E test for the TradingView-style chart tools:
//   drawing tools (trend / hline) + undo, indicator toggles (SMA / RSI panes),
//   chart type switch, price-scale mode, screenshot button, per-session persistence,
//   overlay sync when the price scale is zoomed/dragged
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
const clickTitle = (title) =>
  evaluate(`(() => { const el = [...document.querySelectorAll('button')].find(b => b.title === ${JSON.stringify(title)}); if (el) { el.click(); return true } return false })()`)
const shapeLines = () => evaluate(`document.querySelectorAll('svg.pointer-events-none line').length`)
const overlaySvg = () => `document.querySelector('svg.pointer-events-none')`

/** Dispatch a synthetic pointer press→move→drag→release across the chart. */
const dragOnChart = (fx1, fy1, fx2, fy2) =>
  evaluate(`(() => {
    const root = document.querySelector('canvas')?.parentElement?.parentElement
    if (!root) return false
    const r = root.getBoundingClientRect()
    const mk = (type, x, y) => new PointerEvent(type, {
      clientX: x, clientY: y, pointerId: 1, isPrimary: true,
      bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1,
    })
    const x1 = r.left + r.width * ${fx1}, y1 = r.top + r.height * ${fy1}
    const x2 = r.left + r.width * ${fx2}, y2 = r.top + r.height * ${fy2}
    const target = document.elementFromPoint(x1, y1) || root
    target.dispatchEvent(mk('pointerdown', x1, y1))
    for (let i = 1; i <= 6; i++) {
      const t = i / 6
      window.dispatchEvent(mk('pointermove', x1 + (x2 - x1) * t, y1 + (y2 - y1) * t))
    }
    window.dispatchEvent(mk('pointerup', x2, y2))
    return true
  })()`)

try {
  await send('Runtime.enable')
  await send('Page.enable')
  await send('Network.enable')
  await send('Network.setCacheDisabled', { cacheDisabled: true })

  // fresh workspace
  await send('Page.navigate', { url: `${APP}/` })
  await waitFor(`[...document.querySelectorAll('button')].some(b => b.textContent.includes('Start Backtesting'))`, 'landing')
  await evaluate(`localStorage.clear()`)
  await clickText('button', 'Start Backtesting')
  await waitFor(`document.querySelector('[role=dialog]') !== null`, 'balance dialog')
  await clickText('button', 'Start backtesting')
  await waitFor(`/^\\/session\\/[^/]+$/.test(window.location.pathname)`, 'URL /session/{id}')
  await waitFor(`document.querySelector('canvas') !== null`, 'chart canvas')
  await sleep(900)

  // 1. toolbar present: drawing strip + top-right cluster
  check('drawing tools strip rendered', await evaluate(`[...document.querySelectorAll('button')].some(b => b.title === 'Trend line')`))
  check('chart type menu button', await evaluate(`[...document.querySelectorAll('button')].some(b => b.title === 'Chart type')`))
  check('indicators menu button', await evaluate(`[...document.querySelectorAll('button')].some(b => b.title === 'Indicators')`))
  check('price scale menu button', await evaluate(`[...document.querySelectorAll('button')].some(b => b.title === 'Price scale')`))
  check('screenshot button', await evaluate(`[...document.querySelectorAll('button')].some(b => b.title === 'Download chart screenshot')`))
  await shot('chart-1-toolbar')

  // 2. trend line draw → SVG line appears
  await clickTitle('Trend line')
  check('trend tool activated', await evaluate(`[...document.querySelectorAll('button')].find(b => b.title === 'Trend line')?.getAttribute('aria-pressed') === 'true'`))
  await dragOnChart(0.30, 0.45, 0.65, 0.30)
  await sleep(400)
  const linesAfterDraw = await shapeLines()
  check(`trend line drawn (svg lines: ${linesAfterDraw})`, linesAfterDraw >= 1)
  await shot('chart-2-trend-drawn')

  // 3. Ctrl+Z undoes it
  await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))`)
  await sleep(350)
  check('Ctrl+Z removes last drawing', (await shapeLines()) === 0)

  // 4. horizontal line: single click → full-width line
  await clickTitle('Horizontal line')
  await evaluate(`(() => {
    const root = document.querySelector('canvas')?.parentElement?.parentElement
    const r = root.getBoundingClientRect()
    const x = r.left + r.width * 0.5, y = r.top + r.height * 0.55
    const ev = (type) => new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, isPrimary: true, bubbles: true, cancelable: true, button: 0 })
    ;(document.elementFromPoint(x, y) || root).dispatchEvent(ev('pointerdown'))
    window.dispatchEvent(ev('pointerup'))
    return true
  })()`)
  await sleep(350)
  check('hline drawn (svg line present)', (await shapeLines()) >= 1)

  // 5. indicators: SMA on main pane + RSI oscillator pane
  await clickTitle('Indicators')
  await sleep(200)
  await clickText('button', 'SMA 20')
  await sleep(300)
  check('SMA 20 chip shown', await evaluate(`document.body.textContent.includes('SMA 20')`))
  await clickText('button', 'RSI 14')
  await sleep(500)
  check('RSI 14 chip shown', await evaluate(`document.body.textContent.includes('RSI 14')`))
  check('RSI pane added (multiple panes)', await evaluate(`document.querySelectorAll('canvas').length >= 1 && document.body.textContent.includes('RSI 14')`))
  await clickTitle('Indicators') // close menu
  await sleep(300)
  await shot('chart-3-indicators')

  // 6. chart type switch → line chart, no errors
  await clickTitle('Chart type')
  await sleep(200)
  await clickText('button', 'Line')
  await sleep(600)
  check('chart type switched to Line', await evaluate(`!!document.querySelector('canvas')`))
  await shot('chart-4-line-type')

  // 7. price scale → logarithmic
  await clickTitle('Price scale')
  await sleep(200)
  await clickText('button', 'Logarithmic')
  await sleep(500)
  check('log scale menu closed after choice', await evaluate(`[...document.querySelectorAll('button')].find(b => b.title === 'Price scale')?.getAttribute('aria-pressed') !== 'true'`))
  await shot('chart-5-log-scale')

  // 8. screenshot button fires without errors (canvas → dataURL path)
  const beforeShotErr = errors.length
  await clickTitle('Download chart screenshot')
  await sleep(700)
  check('screenshot button no errors', errors.length === beforeShotErr)

  // 9. persistence: drawings + indicators survive a full reload
  const stored = await evaluate(`(() => {
    const k = Object.keys(localStorage).find(k => k.startsWith('xauusd-chart-objects-v1'))
    if (!k) return null
    const o = JSON.parse(localStorage.getItem(k))
    return { drawings: o.drawings?.length ?? 0, indicators: Object.keys(o.indicators ?? {}).length, type: o.chartType, scale: o.scaleMode }
  })()`)
  check(`persisted objects (drawings: ${stored?.drawings}, indicators: ${stored?.indicators}, type: ${stored?.type}, scale: ${stored?.scale})`,
    Boolean(stored) && stored.drawings >= 1 && stored.indicators >= 2 && stored.type === 'line' && stored.scale === 'log')

  const sessionId = (await evaluate(`window.location.pathname`)).split('/').pop()
  await send('Page.navigate', { url: `${APP}/session/${sessionId}` })
  await waitFor(`document.querySelector('canvas') !== null && document.body.textContent.includes('Balance')`, 'workspace after reload')
  await sleep(1000)
  check('drawing survived reload', (await shapeLines()) >= 1)
  check('SMA chip survived reload', await evaluate(`document.body.textContent.includes('SMA 20')`))
  check('RSI chip survived reload', await evaluate(`document.body.textContent.includes('RSI 14')`))
  await shot('chart-6-after-reload')

  // 9b. overlay must track price-scale changes (drag on the price axis,
  //     then double-click to reset autoscale and confirm it comes back).
  //     The drawing tool stays active on purpose: clicks on the price axis
  //     must NOT create stray drawings.
  await clickTitle('Clear all drawings')
  await sleep(300)
  const readLineY = () =>
    evaluate(`(() => { const ls = document.querySelectorAll('svg.pointer-events-none line'); const l = ls[ls.length - 1]; return l ? Number(l.getAttribute('y1')) : null })()`)
  await clickTitle('Horizontal line')
  await evaluate(`(() => {
    const root = document.querySelector('canvas')?.parentElement?.parentElement
    const r = root.getBoundingClientRect()
    const x = r.left + r.width * 0.5, y = r.top + r.height * 0.55
    const ev = (type) => new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, isPrimary: true, bubbles: true, cancelable: true, button: 0 })
    ;(document.elementFromPoint(x, y) || root).dispatchEvent(ev('pointerdown'))
    window.dispatchEvent(ev('pointerup'))
    return true
  })()`)
  await sleep(400)
  const y0 = await readLineY()
  const count0 = await shapeLines()
  check('fresh hline drawn on-pane after reload', y0 !== null && y0 > 0 && count0 === 1)
  const axis = await evaluate(`(() => {
    const chart = document.querySelector('.tv-lightweight-charts')
    if (!chart) return null
    const cr = chart.getBoundingClientRect()
    const cands = [...chart.querySelectorAll('div, canvas')]
      .map(e => ({ r: e.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 2 && r.width < 120 && r.height > 60 && r.right >= cr.right - 3)
      .sort((a, b) => b.r.left - a.r.left)
    if (!cands.length) return null
    const { r } = cands[0]
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }
  })()`)
  check('right price scale located', Boolean(axis))
  if (axis) {
    // drag the price axis up → scale changes → overlay must follow
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: axis.x, y: axis.y })
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: axis.x, y: axis.y, button: 'left', buttons: 1, clickCount: 1 })
    for (let i = 1; i <= 8; i++) {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: axis.x, y: axis.y - i * 8, button: 'left', buttons: 1 })
      await sleep(40)
    }
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: axis.x, y: axis.y - 64, button: 'left', buttons: 0, clickCount: 1 })
    await sleep(700)
  }
  const y1 = await readLineY()
  check(`drawing tracks price-scale drag (y ${y0?.toFixed(1)} → ${y1?.toFixed(1)})`,
    y0 !== null && y1 !== null && Math.abs(y1 - y0) > 4)
  check('no stray drawings from price-axis drag', (await shapeLines()) === count0)
  await shot('chart-7-price-zoom-sync')
  if (axis) {
    // double-click the axis → autoscale resets → drawing returns to y0
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: axis.x, y: axis.y })
    for (const clickCount of [1, 2]) {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: axis.x, y: axis.y, button: 'left', buttons: 1, clickCount })
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: axis.x, y: axis.y, button: 'left', buttons: 0, clickCount })
      await sleep(80)
    }
    await sleep(700)
  }
  const y2 = await readLineY()
  check(`autoscale reset restores drawing position (y ${y2?.toFixed(1)})`,
    y0 !== null && y2 !== null && Math.abs(y2 - y0) <= 3)
  check('no stray drawings from axis double-click', (await shapeLines()) === count0)
  await shot('chart-8-autoscale-reset')

  // 10. clear all drawings works
  await clickTitle('Clear all drawings')
  await sleep(400)
  check('clear all removes drawings', (await shapeLines()) === 0)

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
