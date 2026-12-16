// Smoke test for the backtest terminal API + static serving.
const BASE = 'http://localhost:3000'

async function main() {
  const metaRes = await fetch(`${BASE}/api/meta`)
  const meta = await metaRes.json()
  console.log(
    'META ok:',
    metaRes.status,
    meta.symbol,
    meta.timeframe,
    'candles:',
    meta.candle_count,
    'rows:',
    meta.row_count,
    'start:',
    meta.start,
  )

  const t0 = Date.now()
  const res = await fetch(`${BASE}/api/candles`)
  console.log(
    'candles:',
    res.status,
    'content-encoding:',
    res.headers.get('content-encoding'),
    'content-type:',
    res.headers.get('content-type'),
  )
  const j = await res.json()
  console.log(
    'rows parsed:',
    j.data.length,
    'first:',
    JSON.stringify(j.data[0]),
    'last:',
    JSON.stringify(j.data[j.data.length - 1]),
    'ms:',
    Date.now() - t0,
  )

  // sanity: dataset invariants the frontend relies on
  const start = meta.start
  let ok = true
  if (j.data.length !== meta.candle_count) { ok = false; console.log('MISMATCH row count') }
  const lastTime = start + j.data.length - 1
  console.log('time span:', start, '→', lastTime, '(end header:', meta.end + ')')
  let mn = Infinity, mx = -Infinity
  for (const r of j.data) { if (r[4] < mn) mn = r[4]; if (r[4] > mx) mx = r[4] }
  console.log('close range:', mn, '→', mx, 'digits:', meta.digits)

  const htmlRes = await fetch(`${BASE}/`)
  const html = await htmlRes.text()
  const title = html.match(/<title>(.*?)<\/title>/)?.[1]
  console.log('index.html:', htmlRes.status, 'title:', title, 'has root:', html.includes('id="root"'))

  const asset = html.match(/assets\/index-[\w-]+\.js/)?.[0]
  const jsRes = await fetch(`${BASE}/${asset}`)
  const jsBytes = (await jsRes.arrayBuffer()).byteLength
  console.log('js asset:', asset, jsRes.status, jsBytes, 'bytes')

  const css = html.match(/assets\/index-[\w-]+\.css/)?.[0]
  const cssRes = await fetch(`${BASE}/${css}`)
  console.log('css asset:', css, cssRes.status)

  // SPA fallback for deep links
  const spa = await fetch(`${BASE}/some/deep/link`)
  console.log('spa fallback:', spa.status, (await spa.text()).includes('id="root"'))

  console.log(ok ? 'ALL OK' : 'ISSUES FOUND')
}

main().catch((e) => {
  console.error('FAIL', e)
  process.exit(1)
})
