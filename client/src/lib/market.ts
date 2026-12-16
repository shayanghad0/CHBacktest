import type { Candle, Meta, Row } from './types'

/** Dataset header (small JSON, cached by the server). */
export async function fetchMeta(): Promise<Meta> {
  const res = await fetch('/api/meta')
  if (!res.ok) throw new Error(`/api/meta → ${res.status}`)
  return (await res.json()) as Meta
}

/**
 * Full 1s OHLCV rows. The server streams XAUUSD.d_1s.json.gz with
 * `Content-Encoding: gzip`, so fetch() inflates it transparently — the client
 * code below never has to care whether the bytes came from .json.gz or .json.
 */
export async function fetchRows(): Promise<Row[]> {
  const res = await fetch('/api/candles')
  if (!res.ok) throw new Error(`/api/candles → ${res.status}`)
  const json = (await res.json()) as { data?: Row[] }
  if (!Array.isArray(json.data)) throw new Error('Dataset has no data array')
  return json.data
}

/** Bucket start (epoch seconds) for a timestamp on a given timeframe. */
export function bucketOf(time: number, tfSeconds: number): number {
  return Math.floor(time / tfSeconds) * tfSeconds
}

/**
 * Aggregate the first `count` rows into candles of `tfSeconds`.
 * Row i sits at epoch second `start + i` (the source is a contiguous 1s stream).
 * O(count) — only used on mount, timeframe switch, seek or restart.
 */
export function aggregatePrefix(rows: Row[], start: number, tfSeconds: number, count: number): Candle[] {
  const out: Candle[] = []
  let cur: Candle | null = null
  const n = Math.min(count, rows.length)
  for (let i = 0; i < n; i++) {
    const r = rows[i]
    const b = bucketOf(start + i, tfSeconds)
    if (!cur || cur.time !== b) {
      cur = { time: b, open: r[1], high: r[2], low: r[3], close: r[4], volume: r[5] }
      out.push(cur)
    } else {
      if (r[2] > cur.high) cur.high = r[2]
      if (r[3] < cur.low) cur.low = r[3]
      cur.close = r[4]
      cur.volume += r[5]
    }
  }
  return out
}

/** The (possibly partial) candle covering row `cursor - 1`. */
export function currentBar(rows: Row[], start: number, tfSeconds: number, cursor: number): Candle | null {
  if (cursor <= 0 || cursor > rows.length) return null
  const i = cursor - 1
  const b = bucketOf(start + i, tfSeconds)
  let bar: Candle | null = null
  let j = i
  while (j >= 0 && bucketOf(start + j, tfSeconds) === b) {
    const r = rows[j]
    if (!bar) {
      bar = { time: b, open: r[1], high: r[2], low: r[3], close: r[4], volume: r[5] }
    } else {
      if (r[2] > bar.high) bar.high = r[2]
      if (r[3] < bar.low) bar.low = r[3]
      bar.close = r[4]
      bar.volume += r[5]
    }
    j--
  }
  return bar
}
