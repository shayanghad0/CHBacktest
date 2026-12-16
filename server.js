/**
 * XAUUSD.d Backtest Terminal — Node.js server.
 *
 * - Serves the built React client from ./dist
 * - /api/meta    → OHLCV header (symbol, digits, start/end, counts)
 * - /api/candles → the full 1s dataset, streamed straight from XAUUSD.d_1s.json.gz
 *                  with `Content-Encoding: gzip` so the browser decompresses it
 *                  transparently (falls back to the plain .json when no .gz exists).
 */
import express from 'express'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'

const ROOT = path.dirname(fileURLToPath(import.meta.url))
const DIST = path.join(ROOT, 'dist')
const GZ_FILE = path.join(ROOT, 'XAUUSD.d_1s.json.gz')
const JSON_FILE = path.join(ROOT, 'XAUUSD.d_1s.json')

const PORT = Number(process.env.PORT) || 3000

const app = express()
app.disable('x-powered-by')

/** Read only the dataset header (no `data` array) for /api/meta, cached. */
let metaCache = null
let metaMtime = -1
function loadMeta() {
  // The export pipeline can replace the dataset while the server runs —
  // re-read the header whenever the file's mtime changes.
  const file = fs.existsSync(JSON_FILE) ? JSON_FILE : GZ_FILE
  const mtime = fs.statSync(file).mtimeMs
  if (metaCache && mtime === metaMtime) return metaCache
  const raw =
    file === JSON_FILE ? fs.readFileSync(JSON_FILE) : zlib.gunzipSync(fs.readFileSync(GZ_FILE))
  const parsed = JSON.parse(raw.toString('utf8'))
  const { data, ...meta } = parsed
  meta.row_count = Array.isArray(data) ? data.length : 0
  metaCache = meta
  metaMtime = mtime
  return metaCache
}

app.get('/api/meta', (_req, res) => {
  try {
    res.setHeader('Cache-Control', 'public, max-age=60')
    res.json(loadMeta())
  } catch (err) {
    console.error('[api/meta]', err)
    res.status(500).json({ error: 'Failed to read dataset header' })
  }
})

app.get('/api/candles', (_req, res) => {
  try {
    if (fs.existsSync(GZ_FILE)) {
      // Stream the raw .gz bytes and declare them as the gzip encoding of JSON —
      // the browser transparently inflates it into the parsed object below.
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.setHeader('Content-Encoding', 'gzip')
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
      fs.createReadStream(GZ_FILE).pipe(res)
      return
    }
    if (fs.existsSync(JSON_FILE)) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.setHeader('Cache-Control', 'public, max-age=3600')
      fs.createReadStream(JSON_FILE).pipe(res)
      return
    }
    res.status(404).json({ error: 'Dataset not found (XAUUSD.d_1s.json.gz / .json)' })
  } catch (err) {
    console.error('[api/candles]', err)
    if (!res.headersSent) res.status(500).json({ error: 'Failed to stream dataset' })
    else res.end()
  }
})

// --- static client ----------------------------------------------------------
app.use(express.static(DIST, { index: false, maxAge: '1h', etag: true }))

const indexHtml = path.join(DIST, 'index.html')
app.use((req, res, next) => {
  if (req.method !== 'GET' || req.path.startsWith('/api/')) return next()
  if (!fs.existsSync(indexHtml)) {
    res
      .status(503)
      .type('text/plain')
      .send('Client not built yet. Run:  npm install  &&  npm run build  &&  npm start')
    return
  }
  res.sendFile(indexHtml, (err) => (err ? next(err) : undefined))
})

app.listen(PORT, () => {
  const hasGz = fs.existsSync(GZ_FILE)
  const hasJson = fs.existsSync(JSON_FILE)
  console.log(`XAUUSD.d Backtest Terminal → http://localhost:${PORT}`)
  console.log(
    `dataset: ${hasGz ? 'XAUUSD.d_1s.json.gz' : ''}${hasGz && hasJson ? ' + ' : ''}${
      hasJson ? 'XAUUSD.d_1s.json' : 'missing!'
    }`,
  )
  if (!hasGz && !hasJson) console.warn('WARNING: no dataset files found next to server.js')
})
