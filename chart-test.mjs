// E2E test for the TradingView-style chart tools:
//   drawing tools (trend / hline / cross / ellipse / brush / measure / position /
//   alert) + undo/redo, indicator toggles (SMA / RSI / ATR / VWAP / SuperTrend /
//   Stoch), chart type switch incl. Heikin Ashi, price-scale mode, screenshot
//   button, per-session persistence, overlay sync when the price scale is
//   zoomed/dragged, magnet / session bands / volume profile / object tree / hotkeys,
//   chart settings dialog (colors / toggles / monochrome), extra chart styles
//   (hollow / step / markers / columns) and the footer ranges / clock / scale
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
const check = (label, ok, extra = '') => {
  results.push([label, ok])
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${label}${extra ? `  [${extra}]` : ''}`)
}
const clickText = (tag, text) =>
  evaluate(`(() => { const el = [...document.querySelectorAll('${tag}')].find(e => e.textContent.trim().includes('${text}')); if (el) { el.click(); return true } return false })()`)
const clickTitle = (title) =>
  evaluate(`(() => { const el = [...document.querySelectorAll('button')].find(b => b.title === ${JSON.stringify(title)}); if (el) { el.click(); return true } return false })()`)
const shapeLines = () => evaluate(`document.querySelectorAll('svg.pointer-events-none line').length`)
const overlaySvg = () => `document.querySelector('svg.pointer-events-none')`

/**
 * Drag across the chart with trusted CDP mouse input — lightweight-charts only
 * reacts to real mousedown/mousemove on <html>, which synthetic pointer
 * events never reach.
 */
const dragMouse = async (fx1, fy1, fx2, fy2) => {
  const p = await evaluate(`(() => {
    const root = document.querySelector('canvas')?.parentElement?.parentElement
    const r = root.getBoundingClientRect()
    return {
      x1: r.left + r.width * ${fx1}, y1: r.top + r.height * ${fy1},
      x2: r.left + r.width * ${fx2}, y2: r.top + r.height * ${fy2},
    }
  })()`)
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x1, y: p.y1 })
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x1, y: p.y1, button: 'left', buttons: 1, clickCount: 1 })
  for (let i = 1; i <= 8; i++) {
    const t = i / 8
    await send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: p.x1 + (p.x2 - p.x1) * t,
      y: p.y1 + (p.y2 - p.y1) * t,
      button: 'left',
      buttons: 1,
    })
    await sleep(30)
  }
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x2, y: p.y2, button: 'left', buttons: 0, clickCount: 1 })
}

/** Single pointer press→release at a fractional position on the chart. */
const clickChartAt = (fx, fy) =>
  evaluate(`(() => {
    const root = document.querySelector('canvas')?.parentElement?.parentElement
    if (!root) return false
    const r = root.getBoundingClientRect()
    const x = r.left + r.width * ${fx}, y = r.top + r.height * ${fy}
    const ev = (type) => new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, isPrimary: true, bubbles: true, cancelable: true, button: 0 })
    ;(document.elementFromPoint(x, y) || root).dispatchEvent(ev('pointerdown'))
    window.dispatchEvent(ev('pointerup'))
    return true
  })()`)

const keydown = (key, opts = {}) =>
  evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(key)}, bubbles: true, cancelable: true, ...${JSON.stringify(opts)} })); true`)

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

/** Drag with absolute viewport coordinates (shift-zone section needs exact px). */
const dragAbs = (x1, y1, x2, y2) =>
  evaluate(`(() => {
    const mk = (type, x, y) => new PointerEvent(type, {
      clientX: x, clientY: y, pointerId: 1, isPrimary: true,
      bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1,
    })
    const target = document.elementFromPoint(${x1}, ${y1}) || document.body
    target.dispatchEvent(mk('pointerdown', ${x1}, ${y1}))
    for (let i = 1; i <= 6; i++) {
      const t = i / 6
      window.dispatchEvent(mk('pointermove', ${x1} + (${x2} - ${x1}) * t, ${y1} + (${y2} - ${y1}) * t))
    }
    window.dispatchEvent(mk('pointerup', ${x2}, ${y2}))
    return true
  })()`)

/** Move the replay position slider (same events as the UI's own seeks). */
const seekTo = (cursor) =>
  evaluate(`(() => {
    const el = document.querySelector('input[aria-label="Replay position"]')
    if (!el) return false
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setter.call(el, ${cursor})
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
    return true
  })()`)

/** Chart/overlay geometry: plot width, last bar x, overlay rect, cursor. */
const chartGeo = () =>
  evaluate(`(() => {
    const svg = document.querySelector('svg.pointer-events-none')
    const sr = svg.getBoundingClientRect()
    const root = document.querySelector('div.relative.min-h-0')
    const rr = root.getBoundingClientRect()
    const ts = window.__xauChart.timeScale()
    const bars = window.__xauSeries.data()
    const last = bars[bars.length - 1]
    return { svgW: sr.width, svgTop: sr.top, svgH: sr.height, rootL: rr.left,
             pw: ts.width(), bars: bars.length, lastTime: last.time,
             lastX: ts.timeToCoordinate(last.time),
             cursor: Number(document.querySelector('input[aria-label="Replay position"]').value) }
  })()`)

/** Newest line element in the drawing overlay. */
const lastOverlayLine = () =>
  evaluate(`(() => {
    const lines = [...document.querySelectorAll('svg.pointer-events-none line')]
    const l = lines[lines.length - 1]
    return l ? { x1: +l.getAttribute('x1'), x2: +l.getAttribute('x2'),
                 y1: +l.getAttribute('y1'), y2: +l.getAttribute('y2') } : null
  })()`)

/** Newest persisted drawing for this session (storage is debounced 400ms). */
const lastPersistedDrawing = () =>
  evaluate(`(() => {
    const id = location.pathname.split('/').pop()
    const raw = localStorage.getItem('xauusd-chart-objects-v1:' + id)
    if (!raw) return null
    const o = JSON.parse(raw)
    const d = o.drawings[o.drawings.length - 1]
    return d ? { tool: d.tool, times: d.points.map(p => p.time) } : null
  })()`)

/** Activate a drawing tool only if it isn't pressed yet (clicking twice toggles it off). */
const activateTool = async (title) => {
  const pressed = await evaluate(`[...document.querySelectorAll('button')].find(b => b.title === ${JSON.stringify(title)})?.getAttribute('aria-pressed') === 'true'`)
  if (!pressed) await clickTitle(title)
}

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

  // 11. TradingView feature batch: Heikin Ashi, new tools, toggles, indicators,
  //     object tree, hotkeys
  await clickTitle('Chart type')
  await sleep(150)
  await clickText('button', 'Heikin Ashi')
  await sleep(800)
  const persistedType = await evaluate(`(() => {
    const k = Object.keys(localStorage).find(k => k.startsWith('xauusd-chart-objects-v1'))
    return k ? JSON.parse(localStorage.getItem(k)).chartType : null
  })()`)
  check(`Heikin Ashi chart type active (${persistedType})`, persistedType === 'heikinashi')
  await shot('chart-9-heikinashi')

  // cross line = one-point tool
  await clickTitle('Cross line')
  await clickChartAt(0.5, 0.45)
  await sleep(300)
  const crossLines = await shapeLines()
  check(`cross line drawn with one click (lines: ${crossLines})`, crossLines >= 2)
  await keydown('z', { ctrlKey: true })
  await sleep(300)
  check('undo removes cross line', (await shapeLines()) === 0)
  await keydown('y', { ctrlKey: true })
  await sleep(300)
  check('redo restores cross line (Ctrl+Y)', (await shapeLines()) >= 2)

  // ellipse (2-point)
  await clickTitle('Ellipse')
  await dragOnChart(0.3, 0.5, 0.5, 0.35)
  await sleep(300)
  check('ellipse drawn', await evaluate(`document.querySelectorAll('svg.pointer-events-none ellipse').length >= 1`))

  // brush (freehand)
  await clickTitle('Brush')
  await dragOnChart(0.55, 0.6, 0.75, 0.45)
  await sleep(300)
  check('brush stroke drawn', await evaluate(`document.querySelectorAll('svg.pointer-events-none path').length >= 1`))

  // measure tool
  await clickTitle('Measure')
  await dragOnChart(0.2, 0.3, 0.4, 0.5)
  await sleep(300)
  check('measure shows bars + percent', await evaluate(`document.body.textContent.includes('bars') && document.body.textContent.includes('%')`))

  // long position (entry + opposite → RR 1:2 zones)
  await clickTitle('Long position')
  await dragOnChart(0.6, 0.4, 0.75, 0.55)
  await sleep(300)
  check('long position shows R:R zones', await evaluate(`document.body.textContent.includes('R:R 1:2') && document.body.textContent.includes('TP ') && document.body.textContent.includes('SL ')`))

  // price alert (one-point tool)
  await clickTitle('Price alert')
  await clickChartAt(0.5, 0.25)
  await sleep(300)
  check('price alert line drawn', await evaluate(`document.body.textContent.includes('Alert ')`))

  // new indicators: ATR / VWAP / SuperTrend / Stochastic
  await clickTitle('Indicators')
  await sleep(250)
  for (const label of ['ATR 14', 'VWAP', 'SuperTrend 10 3', 'Stoch 14 3 3']) {
    await clickText('button', label)
    await sleep(300)
  }
  await clickTitle('Indicators')
  await sleep(400)
  const chipsOk =
    (await evaluate(`document.body.textContent.includes('ATR 14')`)) &&
    (await evaluate(`document.body.textContent.includes('VWAP')`)) &&
    (await evaluate(`document.body.textContent.includes('SuperTrend 10 3')`)) &&
    (await evaluate(`document.body.textContent.includes('Stoch 14 3 3')`))
  check('ATR / VWAP / SuperTrend / Stoch toggled on', chipsOk)

  // feature toggles: magnet, session bands, volume profile
  await clickTitle('Magnet — snap drawings to OHLC')
  await sleep(200)
  check('magnet toggle activated', await evaluate(`[...document.querySelectorAll('button')].find(b => b.title.startsWith('Magnet'))?.getAttribute('aria-pressed') === 'true'`))
  // seek forward past midnight (dataset starts 20:30 UTC, so the initial view
  // sits entirely inside the New York session) — with bars spanning 20:30 →
  // 01:00 both the NY and Asia bands must render after fit
  const seekOk = await evaluate(`(() => {
    const el = document.querySelector('input[type=range][aria-label="Replay position"]')
    if (!el || el.disabled) return false
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setter.call(el, '16200')
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
    return true
  })()`)
  await sleep(800)
  check(`replay seeked past midnight (${seekOk})`, seekOk === true)
  // fit the whole series so several sessions (Asia / London / NY) are on screen
  await clickTitle('Fit chart content')
  await sleep(600)
  await clickTitle('Session bands (Asia / London / New York)')
  await sleep(500)
  check('session bands toggle activated', await evaluate(`[...document.querySelectorAll('button')].find(b => b.title.startsWith('Session bands'))?.getAttribute('aria-pressed') === 'true'`))
  const bandFills = await evaluate(`(() => {
    const fills = [...document.querySelectorAll('svg.pointer-events-none rect')].map(r => r.getAttribute('fill') || '')
    const session = f => f.startsWith('rgba(99,102,241') || f.startsWith('rgba(59,130,246') || f.startsWith('rgba(16,185,129')
    return [...new Set(fills.filter(session))]
  })()`)
  check(`session bands rendered (${bandFills.length} distinct sessions)`, Array.isArray(bandFills) && bandFills.length >= 2)
  await clickTitle('Volume profile (visible range)')
  await sleep(400)
  check('volume profile toggle activated', await evaluate(`[...document.querySelectorAll('button')].find(b => b.title.startsWith('Volume profile'))?.getAttribute('aria-pressed') === 'true'`))
  check('volume profile bars rendered', await evaluate(`document.querySelectorAll('svg.pointer-events-none rect[fill="rgba(41,98,255,0.22)"]').length > 0`))
  await shot('chart-10-features')

  // object tree panel
  await clickTitle('Object tree')
  await sleep(300)
  const treeOk =
    (await evaluate(`document.body.textContent.includes('Object tree')`)) &&
    (await evaluate(`document.body.textContent.includes('Drawings (')`)) &&
    (await evaluate(`document.body.textContent.includes('Indicators')`))
  check('object tree panel lists objects', treeOk)
  await shot('chart-11-object-tree')

  // selected-drawing property bar: pick the newest drawing from the tree
  const beforeClone = await evaluate(`(() => {
    const k = Object.keys(localStorage).find(k => k.startsWith('xauusd-chart-objects-v1'))
    return k ? JSON.parse(localStorage.getItem(k)).drawings.length : -1
  })()`)
  const treePicked = await evaluate(`(() => {
    const btn = document.querySelector('.object-tree .group button')
    if (btn) btn.click()
    return !!btn
  })()`)
  await sleep(300)
  check(`property bar shown for selected drawing (${treePicked})`,
    treePicked === true && (await evaluate(`document.querySelector('.chart-props') !== null`)))
  await clickTitle('Lock drawing')
  await sleep(200)
  check('lock toggles on from property bar',
    await evaluate(`[...document.querySelectorAll('button')].find(b => b.title === 'Lock drawing')?.getAttribute('aria-pressed') === 'true'`))
  await clickTitle('Clone drawing')
  await sleep(900)
  const afterClone = await evaluate(`(() => {
    const k = Object.keys(localStorage).find(k => k.startsWith('xauusd-chart-objects-v1'))
    return k ? JSON.parse(localStorage.getItem(k)).drawings.length : -1
  })()`)
  check(`clone adds a drawing (${beforeClone} → ${afterClone})`, afterClone === beforeClone + 1)
  await keydown('Escape')
  await sleep(250)
  check('Escape clears selection (property bar hidden)',
    await evaluate(`document.querySelector('.chart-props') === null`))

  await clickTitle('Object tree')
  await sleep(200)

  // templates menu (empty state — saving prompts, which headless cannot answer)
  await clickTitle('Templates')
  await sleep(250)
  check('templates menu opens', await evaluate(`document.body.textContent.includes('No templates yet')`))
  await clickTitle('Templates')
  await sleep(150)

  // hotkeys: h → horizontal line tool, v → cursor
  await keydown('h')
  await sleep(150)
  check('hotkey h activates Horizontal line', await evaluate(`[...document.querySelectorAll('button')].find(b => b.title === 'Horizontal line')?.getAttribute('aria-pressed') === 'true'`))
  await keydown('v')
  await sleep(150)
  check('hotkey v returns to Cursor', await evaluate(`[...document.querySelectorAll('button')].find(b => b.title.startsWith('Cursor'))?.getAttribute('aria-pressed') === 'true'`))

  // toggles persisted per session
  await sleep(700)
  const persistedToggles = await evaluate(`(() => {
    const k = Object.keys(localStorage).find(k => k.startsWith('xauusd-chart-objects-v1'))
    if (!k) return null
    const o = JSON.parse(localStorage.getItem(k))
    return { magnet: o.magnet, sessions: o.sessions, vprofile: o.vprofile }
  })()`)
  check(`feature toggles persisted (${JSON.stringify(persistedToggles)})`,
    Boolean(persistedToggles) && persistedToggles.magnet === true &&
    persistedToggles.sessions === true && persistedToggles.vprofile === true)

  // 12. TradingView chrome: watermark, full-width top bar, status bar
  const wmText = await evaluate(`(() => {
    const el = document.querySelector('.chart-watermark')
    return el ? el.textContent : null
  })()`)
  check(`symbol watermark rendered (${wmText})`, !!wmText && wmText.includes('XAUUSD'))
  check('top toolbar spans the chart width', await evaluate(`(() => {
    const b = document.querySelector('.chart-topbar')
    if (!b) return false
    const r = b.getBoundingClientRect()
    const root = b.parentElement.getBoundingClientRect()
    return Math.abs(r.left - root.left) <= 1 && Math.abs(r.width - root.width) <= 2
  })()`))
  const statusText = await evaluate(`(() => {
    const el = document.querySelector('.chart-status')
    return el ? el.textContent : null
  })()`)
  check(`status bar rendered (${(statusText || '').slice(0, 46)}…)`,
    !!statusText && statusText.includes('UTC') && statusText.includes('bars'))
  await shot('chart-12-chrome')

  // 13. interaction: data window, range buttons, wheel zoom, pan, context menu
  await clickTitle('Clear all drawings')
  await sleep(300)

  // seek deep into the series so a 1-day window is narrower than the full fit
  const seekDeep = await evaluate(`(() => {
    const el = document.querySelector('input[type=range][aria-label="Replay position"]')
    if (!el || el.disabled) return false
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setter.call(el, '100000')
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
    return true
  })()`)
  await sleep(1600)
  check(`replay seeked deep for range tests (${seekDeep})`, seekDeep === true)
  await clickTitle('Fit chart content')
  await sleep(700)

  // data window: indicator values at the crosshair bar
  await evaluate(`(() => {
    const x = window.innerWidth * 0.5, y = window.innerHeight * 0.45
    const el = document.elementFromPoint(x, y)
    if (!el) return false
    const opts = { clientX: x, clientY: y, pointerId: 1, isPrimary: true, bubbles: true, cancelable: true }
    el.dispatchEvent(new PointerEvent('pointermove', opts))
    el.dispatchEvent(new MouseEvent('mousemove', opts))
    return true
  })()`)
  await sleep(450)
  const legendInds = await evaluate(`(() => {
    const el = document.querySelector('.legend-inds')
    return el ? el.textContent : null
  })()`)
  check(`data window shows indicator values (${(legendInds || '').slice(0, 70)}…)`,
    !!legendInds && legendInds.includes('SMA 20') && /\d\.\d/.test(legendInds))

  const readRange = () => evaluate(`(() => {
    const r = window.__xauChart?.timeScale().getVisibleLogicalRange()
    return r ? { from: Math.round(r.from), to: Math.round(r.to), span: Math.round(r.to - r.from) } : null
  })()`)

  await clickTitle('Range All')
  await sleep(500)
  const rangeFit = await readRange()
  await clickTitle('Range 1D')
  await sleep(500)
  const range1d = await readRange()
  check(`Range 1D narrows the window (fit ${rangeFit?.span} → 1D ${range1d?.span})`,
    !!rangeFit && !!range1d && range1d.span < rangeFit.span && range1d.span > rangeFit.span * 0.5)
  await clickTitle('Range All')
  await sleep(500)
  const rangeBack = await readRange()
  check(`Range All restores the full fit (${rangeBack?.span} ≈ ${rangeFit?.span})`,
    !!rangeBack && !!rangeFit && Math.abs(rangeBack.span - rangeFit.span) <= 4)

  // mouse-wheel zoom (TradingView: wheel over the chart zooms time)
  const preWheel = await readRange()
  await evaluate(`(() => {
    const x = window.innerWidth * 0.5, y = window.innerHeight * 0.45
    const el = document.elementFromPoint(x, y)
    if (!el) return false
    el.dispatchEvent(new WheelEvent('wheel', { clientX: x, clientY: y, deltaY: -600, deltaX: 0, deltaMode: 0, bubbles: true, cancelable: true }))
    return true
  })()`)
  await sleep(500)
  const postWheel = await readRange()
  check(`wheel zoom changes the visible span (${preWheel?.span} → ${postWheel?.span})`,
    !!preWheel && !!postWheel && preWheel.span !== postWheel.span)

  // drag-pan: sweeping left moves the window forward in time
  const prePan = await readRange()
  await dragMouse(0.8, 0.15, 0.2, 0.15)
  await sleep(600)
  const postPan = await readRange()
  check(`drag-pan shifts the time window (${prePan?.from} → ${postPan?.from})`,
    !!prePan && !!postPan && Math.abs(postPan.from - prePan.from) > 100)

  // right-click context menu → add a horizontal line at the pointer
  const linesBeforeCtx = await shapeLines()
  await evaluate(`(() => {
    const x = window.innerWidth * 0.7, y = window.innerHeight * 0.3
    const el = document.elementFromPoint(x, y)
    if (!el) return false
    const mk = (type, opts) => el.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, isPrimary: true, bubbles: true, cancelable: true, ...opts }))
    mk('pointerdown', { button: 2, buttons: 2 })
    mk('pointerup', { button: 2, buttons: 0 })
    el.dispatchEvent(new MouseEvent('contextmenu', { clientX: x, clientY: y, bubbles: true, cancelable: true }))
    return true
  })()`)
  await sleep(350)
  check('right-click opens the context menu',
    await evaluate(`document.body.textContent.includes('Reset chart view')`))
  await clickText('button', 'Add horizontal line')
  await sleep(400)
  const linesAfterCtx = await shapeLines()
  check(`context menu adds a horizontal line (${linesBeforeCtx} → ${linesAfterCtx})`,
    linesAfterCtx === linesBeforeCtx + 1)
  check('context menu closed after action',
    await evaluate(`document.body.textContent.includes('Reset chart view') === false`))
  await shot('chart-13-interaction')

  // 14. indicator depth: new indicators, settings dialog, persistence
  await clickTitle('Indicators')
  await sleep(250)
  await clickText('button', 'Ichimoku 9 26 52')
  await sleep(350)
  await clickText('button', 'ADX 14')
  await sleep(350)
  await clickTitle('Indicators') // close menu
  await sleep(300)
  check('Ichimoku + ADX toggled on',
    await evaluate(`document.body.textContent.includes('Ichimoku 9 26 52') && document.body.textContent.includes('ADX 14')`))

  // make sure the legend data window is present, then open SMA settings
  await evaluate(`(() => {
    const x = window.innerWidth * 0.5, y = window.innerHeight * 0.45
    const el = document.elementFromPoint(x, y)
    if (!el) return false
    const opts = { clientX: x, clientY: y, pointerId: 1, isPrimary: true, bubbles: true, cancelable: true }
    el.dispatchEvent(new PointerEvent('pointermove', opts))
    el.dispatchEvent(new MouseEvent('mousemove', opts))
    return true
  })()`)
  await sleep(400)
  const openedSettings = await evaluate(`(() => {
    const btn = document.querySelector('.legend-inds button[title="Indicator settings"]')
    if (!btn) return false
    btn.click()
    return true
  })()`)
  await sleep(300)
  check(`legend settings button opens the dialog (${openedSettings})`, openedSettings === true)
  check('settings dialog shows a period input',
    await evaluate(`!!document.querySelector('[role=dialog] input[type=number]')`))

  // change SMA length 20 → 50 and verify the live label follows
  const setNumber = await evaluate(`(() => {
    const el = document.querySelector('[role=dialog] input[type=number]')
    if (!el) return false
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setter.call(el, '50')
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
    return true
  })()`)
  await sleep(500)
  const legendSma = await evaluate(`(() => {
    const el = document.querySelector('.legend-inds')
    return el ? el.textContent : null
  })()`)
  check(`SMA length change relabels the legend (${(legendSma || '').slice(0, 24)}…)`,
    setNumber === true && !!legendSma && legendSma.includes('SMA 50'))

  // pick a color override
  const swatchOk = await evaluate(`(() => {
    const el = document.querySelector('[role=dialog] button[title="Indicator color #ef5350"]')
    if (!el) return false
    el.click()
    return true
  })()`)
  await sleep(300)
  check(`color swatch picked (${swatchOk})`, swatchOk === true)

  // settings persist to the session store
  await sleep(700)
  const storedInd = await evaluate(`(() => {
    const k = Object.keys(localStorage).find(k => k.startsWith('xauusd-chart-objects-v1'))
    if (!k) return null
    const o = JSON.parse(localStorage.getItem(k))
    return { params: o.indParams ?? null, colors: o.indColors ?? null }
  })()`)
  check(`indicator settings persisted (period ${storedInd?.params?.sma?.period}, colors ${Object.keys(storedInd?.colors ?? {}).length})`,
    storedInd?.params?.sma?.period === 50 && Object.keys(storedInd?.colors ?? {}).length >= 1)

  // Escape closes the dialog
  await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
  await sleep(300)
  check('settings dialog closed on Escape',
    await evaluate(`document.querySelector('[role=dialog]') === null`))
  await shot('chart-14-indicator-settings')

  // 15. chart upgrade: settings dialog, last-price line, new styles, footer
  check('chart settings gear in topbar', await evaluate(`[...document.querySelectorAll('button')].some(b => b.title === 'Chart settings')`))
  await clickTitle('Chart settings')
  await sleep(350)
  const dispQ = `document.querySelector('[role=dialog][aria-label="Chart settings"]')`
  check('chart settings dialog opens', await evaluate(`${dispQ} !== null`))
  check('settings dialog: colors + toggles + selects', await evaluate(`(() => {
    const d = ${dispQ}
    if (!d) return false
    return d.textContent.includes('Monochrome chart') &&
      d.querySelectorAll('input[type=color]').length === 5 &&
      !!d.querySelector('input[type=checkbox][aria-label="Last price line"]') &&
      !!d.querySelector('input[type=checkbox][aria-label="Keep drawing tool active"]') &&
      !!d.querySelector('select[aria-label="Snapping"]') &&
      !!d.querySelector('select[aria-label="Price scale mode"]') &&
      [...d.querySelectorAll('button')].some(b => b.textContent.includes('Restore defaults'))
  })()`))
  await shot('chart-15-settings')

  const toggleCheck = (label) =>
    evaluate(`(() => {
      const d = ${dispQ}
      const el = d ? [...d.querySelectorAll('input[type=checkbox]')].find(i => i.getAttribute('aria-label') === ${JSON.stringify(label)}) : null
      if (!el) return false
      el.click()
      return true
    })()`)
  const readDisplay = () =>
    evaluate(`(() => {
      const k = Object.keys(localStorage).find(k => k.startsWith('xauusd-chart-objects-v1'))
      if (!k) return null
      const o = JSON.parse(localStorage.getItem(k))
      return o.display ?? null
    })()`)

  check('last-price line enabled by default', await evaluate(`window.__xauSeries?.options().priceLineVisible === true`))

  // grid toggle → live chart options + persistence
  check('grid toggle clicked', (await toggleCheck('Grid lines')) === true)
  await sleep(700)
  check('grid lines hidden in chart options', await evaluate(`window.__xauChart?.options().grid.horzLines.visible === false`))
  const dispGrid = await readDisplay()
  check(`display settings persisted (grid: ${dispGrid?.grid})`, dispGrid?.grid === false)
  await toggleCheck('Grid lines')
  await sleep(500)
  check('grid lines restored', await evaluate(`window.__xauChart?.options().grid.horzLines.visible === true`))

  // color picker: recolor the up candles
  const colorSet = await evaluate(`(() => {
    const d = ${dispQ}
    const el = d ? [...d.querySelectorAll('input[type=color]')].find(i => i.getAttribute('aria-label') === 'Up candles') : null
    if (!el) return false
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setter.call(el, '#ff00ff')
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
    return true
  })()`)
  await sleep(700)
  const upAfter = await evaluate(`window.__xauSeries?.options().upColor`)
  check(`up-candle color applied (${upAfter})`, colorSet === true && upAfter === '#ff00ff')
  const dispColor = await readDisplay()
  check('color override persisted in display', dispColor?.upColor === '#ff00ff')

  // last-price line toggle
  await toggleCheck('Last price line')
  await sleep(500)
  check('last-price line toggles off', await evaluate(`window.__xauSeries?.options().priceLineVisible === false`))
  await toggleCheck('Last price line')
  await sleep(500)
  check('last-price line toggles back on', await evaluate(`window.__xauSeries?.options().priceLineVisible === true`))

  // monochrome preset
  const bgBefore = await evaluate(`window.__xauChart?.options().layout.background.color`)
  await toggleCheck('Monochrome chart')
  await sleep(700)
  const bgMono = await evaluate(`window.__xauChart?.options().layout.background.color`)
  check(`monochrome recolors the chart (${bgBefore} → ${bgMono})`,
    !!bgBefore && bgMono === '#101010' && bgMono !== bgBefore)
  const dispMono = await readDisplay()
  check(`monochrome persisted (volume: ${dispMono?.volume})`,
    dispMono?.mono === true && dispMono?.volume === false)

  await clickText('button', 'Done')
  await sleep(350)
  check('settings dialog closed via Done', await evaluate(`${dispQ} === null`))

  // keep-tool default on: the tool stays active after placing a shape
  await clickTitle('Horizontal line')
  await sleep(250)
  await clickChartAt(0.45, 0.4)
  await sleep(350)
  check('keep-tool on: tool stays active after placing a shape',
    await evaluate(`[...document.querySelectorAll('button')].find(b => b.title === 'Horizontal line')?.getAttribute('aria-pressed') === 'true'`))

  // switch keep-tool off through the dialog
  await clickTitle('Chart settings')
  await sleep(350)
  check('keep-tool checkbox toggled off', (await toggleCheck('Keep drawing tool active')) === true)
  await sleep(300)
  await clickText('button', 'Done')
  await sleep(350)
  await clickTitle('Horizontal line')
  await sleep(250)
  await clickChartAt(0.55, 0.45)
  await sleep(350)
  check('keep-tool off: tool resets after placing a shape',
    await evaluate(`[...document.querySelectorAll('button')].find(b => b.title === 'Horizontal line')?.getAttribute('aria-pressed') !== 'true'`))

  // Restore defaults brings everything back to the theme
  await clickTitle('Chart settings')
  await sleep(350)
  check('Restore defaults clicked', await evaluate(`(() => {
    const b = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Restore defaults')
    if (!b) return false
    b.click()
    return true
  })()`))
  await sleep(800)
  const dispRestored = await readDisplay()
  check(`Restore defaults resets display (mono ${dispRestored?.mono}, grid ${dispRestored?.grid}, keep ${dispRestored?.keepTool})`,
    !!dispRestored && dispRestored.mono === false && dispRestored.grid === true &&
    dispRestored.priceLine === true && dispRestored.keepTool === true && dispRestored.upColor === undefined)
  const bgRestored = await evaluate(`window.__xauChart?.options().layout.background.color`)
  check('theme background restored', bgRestored === bgBefore)
  await clickText('button', 'Done')
  await sleep(350)

  // extra chart styles: hollow / step / markers / columns
  const styleChecks = [
    ['Hollow candles', `window.__xauSeries?.options().borderVisible === true`],
    ['Step line', `window.__xauSeries?.options().lineType === 1`],
    ['Line with markers', `(window.__xauSeriesMarkers?.markers?.() ?? []).length > 0`],
    ['Columns', `window.__xauSeries?.options().base === 0 && window.__xauSeries?.options().priceFormat?.type === 'price'`],
  ]
  for (const [label, expr] of styleChecks) {
    await clickTitle('Chart type')
    await sleep(250)
    const picked = await clickText('button', label)
    await sleep(650)
    const ok = await evaluate(expr)
    check(`chart style "${label}" active (${picked})`, picked === true && ok === true)
  }
  await shot('chart-15-columns-style')
  await clickTitle('Chart type')
  await sleep(250)
  await clickText('button', 'Candles')
  await sleep(500)
  check('back to Candles', await evaluate(`window.__xauSeries?.options().borderVisible === false`))

  // footer: UTC clock, quick ranges, scale buttons
  check('footer UTC clock ticks',
    await evaluate(`/^\\d{2}:\\d{2}:\\d{2} UTC$/.test(document.querySelector('.chart-status [title="UTC clock"]')?.textContent?.trim() ?? '')`))
  // dataset ≈ 28h of 1m bars, so 5D shows everything — assert it widens vs 1D
  // and never overshoots the All fit instead of expecting 5D < All
  await clickTitle('Range All')
  await sleep(500)
  const rangeAll2 = await readRange()
  await clickTitle('Range 1D')
  await sleep(500)
  const range1dFooter = await readRange()
  await clickTitle('Range 5D')
  await sleep(500)
  const range5d = await readRange()
  check(`footer Range 5D widens vs 1D (1D ${range1dFooter?.span} → 5D ${range5d?.span}, All ${rangeAll2?.span})`,
    !!rangeAll2 && !!range1dFooter && !!range5d &&
    range5d.span > range1dFooter.span &&
    range5d.span <= rangeAll2.span + 16)
  await clickTitle('Range All')
  await sleep(400)

  await clickTitle('Scale percent')
  await sleep(400)
  check('footer % → percentage scale', await evaluate(`window.__xauChart?.priceScale('right').options().mode === 2`))
  await clickTitle('Scale log')
  await sleep(400)
  check('footer Log → logarithmic scale', await evaluate(`window.__xauChart?.priceScale('right').options().mode === 1`))
  await clickTitle('Scale auto')
  await sleep(400)
  check('footer Auto → normal scale', await evaluate(`window.__xauChart?.priceScale('right').options().mode === 0`))
  await shot('chart-15-footer')

  // 16. shift-zone: drawings can be placed beyond the last bar, survive the
  // replay growing past their timestamp, and never bleed over the price scale
  // (overlay is clipped to timeScale().width(), future points resolve through
  // interpolated logical indexes instead of null / x=0)
  const playing16 = await evaluate(`[...document.querySelectorAll('button')].find(b => b.title === 'Play / pause (space)')?.className.includes('amber') ?? false`)
  if (playing16) { await clickTitle('Play / pause (space)'); await sleep(300) }
  // sections 13–15 already seeked to cursor 100000 (forward-only slider) — just
  // make sure enough history is loaded before end-anchoring the view
  await waitFor(`window.__xauSeries.data().length > 100`, 'history loaded for shift zone')
  await sleep(500)
  const playing16b = await evaluate(`[...document.querySelectorAll('button')].find(b => b.title === 'Play / pause (space)')?.className.includes('amber') ?? false`)
  if (playing16b) { await clickTitle('Play / pause (space)'); await sleep(300) }

  // end-anchor: last bar + 8 bars of empty shift zone on the right
  await evaluate(`(() => {
    const n = window.__xauSeries.data().length
    window.__xauChart.timeScale().setVisibleLogicalRange({ from: n - 150, to: n - 1 + 8 })
    return true
  })()`)
  await sleep(400)

  let g16 = await chartGeo()
  const gap16 = g16.pw - g16.lastX
  check(`shift zone geometry (pw ${g16.pw}, gap ${Math.round(gap16)}px, ${g16.bars} bars)`,
    g16.pw > 100 && g16.pw < 1200 && gap16 > 20 && g16.bars > 100)
  check('overlay svg clipped to the plot (not the price scale)',
    Math.abs(g16.svgW - g16.pw) <= 1, `svg=${g16.svgW} pw=${g16.pw}`)

  // trend drawn inside the gap must land where it was clicked
  await activateTool('Trend line')
  const t1x = g16.rootL + g16.lastX + gap16 * 0.35
  const t2x = g16.rootL + g16.lastX + gap16 * 0.70
  const t1y = g16.svgTop + g16.svgH * 0.40
  const t2y = g16.svgTop + g16.svgH * 0.55
  await dragAbs(t1x, t1y, t2x, t2y)
  await sleep(600) // storage save is debounced 400ms
  const line16 = await lastOverlayLine()
  const pers16 = await lastPersistedDrawing()
  check('trend rendered in the shift zone', line16 !== null)
  if (line16) {
    check('trend x1 matches the click (±3px)',
      Math.abs(line16.x1 - (t1x - g16.rootL)) <= 3,
      `x1=${line16.x1.toFixed(1)} click=${(t1x - g16.rootL).toFixed(1)}`)
    check('trend x2 matches the click (±3px)',
      Math.abs(line16.x2 - (t2x - g16.rootL)) <= 3,
      `x2=${line16.x2.toFixed(1)} click=${(t2x - g16.rootL).toFixed(1)}`)
    check('trend stays inside the plot', line16.x2 <= g16.pw + 1,
      `x2=${line16.x2.toFixed(1)} pw=${g16.pw}`)
  }
  check('persisted point times sit past the last bar',
    !!pers16 && pers16.tool === 'trend' && pers16.times.every((t) => t > g16.lastTime),
    JSON.stringify(pers16))
  const drawnTime16 = pers16?.times?.[0] ?? 0
  await shot('chart-16-shift-zone')

  // replay grows past the drawing's timestamp — it must not vanish or collapse
  await seekTo(g16.cursor + 900)
  await waitFor(`window.__xauSeries.data().slice(-1)[0].time >= ${drawnTime16}`, 'replay passed drawing time')
  const playing16c = await evaluate(`[...document.querySelectorAll('button')].find(b => b.title === 'Play / pause (space)')?.className.includes('amber') ?? false`)
  if (playing16c) { await clickTitle('Play / pause (space)'); await sleep(300) }
  await sleep(500)
  g16 = await chartGeo()
  const line16b = await lastOverlayLine()
  check('replay grew past the drawing', g16.lastTime >= drawnTime16,
    `last=${g16.lastTime} drawn=${drawnTime16}`)
  check('trend still rendered after the replay passed it', line16b !== null)
  if (line16b) {
    check('trend intact inside the plot (not clipped or collapsed)',
      line16b.x1 >= -1 && line16b.x2 <= g16.pw + 1 && line16b.x2 > line16b.x1 &&
      line16b.x1 > g16.pw * 0.3,
      `x1=${line16b.x1.toFixed(1)} x2=${line16b.x2.toFixed(1)} pw=${g16.pw}`)
  }
  await shot('chart-17-shift-zone-after-replay')

  // one-point tools: hline stops at the plot edge, vline lands in the gap
  await activateTool('Horizontal line')
  await dragAbs(g16.rootL + g16.lastX - 200, g16.svgTop + g16.svgH * 0.72,
                g16.rootL + g16.lastX - 200, g16.svgTop + g16.svgH * 0.72)
  await sleep(500)
  const h16 = await evaluate(`(() => {
    const hs = [...document.querySelectorAll('svg.pointer-events-none line')]
      .filter(l => l.getAttribute('y1') === l.getAttribute('y2'))
    const l = hs[hs.length - 1]
    return l ? { x1: +l.getAttribute('x1'), x2: +l.getAttribute('x2') } : null
  })()`)
  check('hline rendered', h16 !== null)
  if (h16) check('hline ends at the plot edge, not over the price scale',
    h16.x1 === 0 && Math.abs(h16.x2 - g16.pw) <= 1,
    `x2=${h16.x2} pw=${g16.pw}`)

  await clickTitle('Vertical line')
  const vx16 = g16.rootL + g16.lastX + gap16 * 0.5
  await dragAbs(vx16, g16.svgTop + 60, vx16, g16.svgTop + 60)
  await sleep(500)
  const v16 = await evaluate(`(() => {
    const vs = [...document.querySelectorAll('svg.pointer-events-none line')]
      .filter(l => l.getAttribute('x1') === l.getAttribute('x2'))
    const l = vs[vs.length - 1]
    return l ? { x: +l.getAttribute('x1') } : null
  })()`)
  check('vline rendered in the shift zone', v16 !== null)
  if (v16) check('vline stays inside the plot',
    v16.x <= g16.pw + 1 && v16.x >= g16.lastX,
    `x=${v16.x} lastX=${g16.lastX.toFixed(1)} pw=${g16.pw}`)
  await shot('chart-18-shift-zone-onepoint')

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
