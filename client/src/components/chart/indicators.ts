/**
 * Indicator math for the chart — SMA / EMA / Bollinger (main pane) and
 * RSI / MACD (oscillator panes), TradingView defaults (20/20/20-2/14/12-26-9).
 *
 * Every indicator keeps arrays parallel to the visible bar prefix, so a new
 * bar is computed incrementally in O(1) (O(period) for windowed ones) instead
 * of rescanning the whole series on every replay tick.
 */

import type { Candle } from '@/lib/types'

export const ALL_INDICATORS = ['sma', 'ema', 'bb', 'rsi', 'macd', 'atr', 'vwap', 'supertrend', 'stoch'] as const
export type IndicatorId = (typeof ALL_INDICATORS)[number]

export const isOscillator = (id: IndicatorId): boolean =>
  id === 'rsi' || id === 'macd' || id === 'atr' || id === 'stoch'

export const INDICATOR_LABELS: Record<IndicatorId, string> = {
  sma: 'SMA 20',
  ema: 'EMA 20',
  bb: 'BB 20 2',
  rsi: 'RSI 14',
  macd: 'MACD 12 26 9',
  atr: 'ATR 14',
  vwap: 'VWAP',
  supertrend: 'SuperTrend 10 3',
  stoch: 'Stoch 14 3 3',
}

export const INDICATOR_COLOR: Record<IndicatorId, string> = {
  sma: '#2962ff',
  ema: '#ff6d00',
  bb: '#2962ff',
  rsi: '#7e57c2',
  macd: '#2962ff',
  atr: '#f59e0b',
  vwap: '#ab47bc',
  supertrend: '#26a69a',
  stoch: '#2962ff',
}

export interface SubDef {
  key: string
  kind: 'line' | 'hist'
  color: string
  width: 1 | 2 | 3
  title: string
}

/** Sub-series each indicator draws (order matches computeFull output keys). */
export const INDICATOR_SUBS: Record<IndicatorId, SubDef[]> = {
  sma: [{ key: 'sma', kind: 'line', color: '#2962ff', width: 2, title: 'SMA 20' }],
  ema: [{ key: 'ema', kind: 'line', color: '#ff6d00', width: 2, title: 'EMA 20' }],
  bb: [
    { key: 'upper', kind: 'line', color: '#82aaff', width: 1, title: 'BB upper' },
    { key: 'basis', kind: 'line', color: '#2962ff', width: 1, title: 'BB basis' },
    { key: 'lower', kind: 'line', color: '#82aaff', width: 1, title: 'BB lower' },
  ],
  rsi: [{ key: 'rsi', kind: 'line', color: '#7e57c2', width: 2, title: 'RSI 14' }],
  macd: [
    { key: 'macd', kind: 'line', color: '#2962ff', width: 1, title: 'MACD' },
    { key: 'signal', kind: 'line', color: '#ff6d00', width: 1, title: 'Signal' },
    { key: 'hist', kind: 'hist', color: '#26a69a', width: 1, title: 'Histogram' },
  ],
  atr: [{ key: 'atr', kind: 'line', color: '#f59e0b', width: 2, title: 'ATR 14' }],
  vwap: [{ key: 'vwap', kind: 'line', color: '#ab47bc', width: 2, title: 'VWAP' }],
  supertrend: [{ key: 'st', kind: 'line', color: '#26a69a', width: 2, title: 'SuperTrend' }],
  stoch: [
    { key: 'k', kind: 'line', color: '#2962ff', width: 2, title: '%K' },
    { key: 'd', kind: 'line', color: '#ff6d00', width: 1, title: '%D' },
  ],
}

const SMA_P = 20
const EMA_P = 20
const BB_P = 20
const BB_MULT = 2
const RSI_P = 14
const MACD_FAST = 12
const MACD_SLOW = 26
const MACD_SIG = 9
const ATR_P = 14
const ST_P = 10
const ST_F = 3
const STOCH_K = 14
const STOCH_D = 3

const alpha = (period: number) => 2 / (period + 1)

export type Arrays = Record<string, (number | null)[]>

/** Primary sub-series key — used to check how far the arrays are filled. */
export function primaryKey(id: IndicatorId): string {
  if (id === 'bb') return 'basis'
  if (id === 'macd') return 'macd'
  if (id === 'supertrend') return 'st'
  if (id === 'stoch') return 'k'
  return id
}

function emptyFor(id: IndicatorId): Arrays {
  switch (id) {
    case 'sma':
      return { sma: [] }
    case 'ema':
      return { ema: [] }
    case 'bb':
      return { upper: [], basis: [], lower: [] }
    case 'rsi':
      return { rsi: [], gAvg: [], lAvg: [] }
    case 'macd':
      return { emaF: [], emaS: [], macd: [], signal: [], hist: [] }
    case 'atr':
      return { atr: [] }
    case 'vwap':
      return { vwap: [], pv: [], vv: [] }
    case 'supertrend':
      return { atr: [], up: [], dn: [], st: [] }
    case 'stoch':
      return { raw: [], k: [], d: [] }
  }
}

/** Compute the value(s) of `id` at index `i`; arrays must be filled for < i. */
export function computeAt(id: IndicatorId, a: Arrays, bars: Candle[], i: number): void {
  const c = bars[i].close

  switch (id) {
    case 'sma': {
      if (i < SMA_P - 1) {
        a.sma[i] = null
        return
      }
      let sum = 0
      for (let j = i - SMA_P + 1; j <= i; j++) sum += bars[j].close
      a.sma[i] = sum / SMA_P
      return
    }
    case 'ema': {
      if (i === 0) {
        a.ema[0] = c
        return
      }
      const prev = a.ema[i - 1]
      a.ema[i] = prev == null ? c : prev + alpha(EMA_P) * (c - prev)
      return
    }
    case 'bb': {
      if (i < BB_P - 1) {
        a.upper[i] = null
        a.basis[i] = null
        a.lower[i] = null
        return
      }
      let sum = 0
      for (let j = i - BB_P + 1; j <= i; j++) sum += bars[j].close
      const basis = sum / BB_P
      let sq = 0
      for (let j = i - BB_P + 1; j <= i; j++) {
        const d = bars[j].close - basis
        sq += d * d
      }
      const sd = Math.sqrt(sq / BB_P)
      a.basis[i] = basis
      a.upper[i] = basis + BB_MULT * sd
      a.lower[i] = basis - BB_MULT * sd
      return
    }
    case 'rsi': {
      if (i === 0) {
        a.rsi[0] = null
        a.gAvg[0] = null
        a.lAvg[0] = null
        return
      }
      const ch = c - bars[i - 1].close
      const g = ch > 0 ? ch : 0
      const l = ch < 0 ? -ch : 0
      if (i < RSI_P) {
        a.rsi[i] = null
        a.gAvg[i] = null
        a.lAvg[i] = null
        return
      }
      if (i === RSI_P) {
        let sg = 0
        let sl = 0
        for (let j = i - RSI_P + 1; j <= i; j++) {
          const d = bars[j].close - bars[j - 1].close
          if (d > 0) sg += d
          else sl -= d
        }
        const ag = sg / RSI_P
        const al = sl / RSI_P
        a.gAvg[i] = ag
        a.lAvg[i] = al
        a.rsi[i] = al === 0 ? 100 : 100 - 100 / (1 + ag / al)
        return
      }
      const pg = a.gAvg[i - 1] ?? 0
      const pl = a.lAvg[i - 1] ?? 0
      const ag = (pg * (RSI_P - 1) + g) / RSI_P
      const al = (pl * (RSI_P - 1) + l) / RSI_P
      a.gAvg[i] = ag
      a.lAvg[i] = al
      a.rsi[i] = al === 0 ? 100 : 100 - 100 / (1 + ag / al)
      return
    }
    case 'macd': {
      if (i === 0) {
        a.emaF[0] = c
        a.emaS[0] = c
        a.macd[0] = 0
        a.signal[0] = 0
        a.hist[0] = 0
        return
      }
      a.emaF[i] = (a.emaF[i - 1] ?? c) + alpha(MACD_FAST) * (c - (a.emaF[i - 1] ?? c))
      a.emaS[i] = (a.emaS[i - 1] ?? c) + alpha(MACD_SLOW) * (c - (a.emaS[i - 1] ?? c))
      a.macd[i] = a.emaF[i]! - a.emaS[i]!
      a.signal[i] = (a.signal[i - 1] ?? 0) + alpha(MACD_SIG) * (a.macd[i]! - (a.signal[i - 1] ?? 0))
      a.hist[i] = a.macd[i]! - a.signal[i]!
      return
    }
    case 'atr': {
      // Wilder ATR: SMA seed over the first ATR_P true ranges, then smoothed.
      const b = bars[i]
      const pc = i > 0 ? bars[i - 1].close : b.open
      const tr = Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc))
      if (i < ATR_P - 1) {
        a.atr[i] = null
        return
      }
      if (i === ATR_P - 1) {
        let sum = 0
        for (let j = i - ATR_P + 1; j <= i; j++) {
          const x = bars[j]
          const p = j > 0 ? bars[j - 1].close : x.open
          sum += Math.max(x.high - x.low, Math.abs(x.high - p), Math.abs(x.low - p))
        }
        a.atr[i] = sum / ATR_P
        return
      }
      a.atr[i] = ((a.atr[i - 1] ?? tr) * (ATR_P - 1) + tr) / ATR_P
      return
    }
    case 'vwap': {
      // session (UTC day) anchored VWAP on typical price
      const b = bars[i]
      const typ = (b.high + b.low + c) / 3
      const vol = b.volume || 0
      const day = Math.floor(b.time / 86400)
      const prevDay = i > 0 ? Math.floor(bars[i - 1].time / 86400) : -1
      const pv0 = i > 0 && day === prevDay ? (a.pv[i - 1] ?? 0) : 0
      const vv0 = i > 0 && day === prevDay ? (a.vv[i - 1] ?? 0) : 0
      const pv = pv0 + typ * vol
      const vv = vv0 + vol
      a.pv[i] = pv
      a.vv[i] = vv
      a.vwap[i] = vv > 0 ? pv / vv : (i > 0 ? a.vwap[i - 1] ?? typ : typ)
      return
    }
    case 'supertrend': {
      // SuperTrend(10, 3) on a local Wilder ATR
      const b = bars[i]
      const pc = i > 0 ? bars[i - 1].close : b.open
      const tr = Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc))
      if (i < ST_P - 1) {
        a.atr[i] = null
        a.up[i] = null
        a.dn[i] = null
        a.st[i] = null
        return
      }
      if (i === ST_P - 1) {
        let sum = 0
        for (let j = i - ST_P + 1; j <= i; j++) {
          const x = bars[j]
          const p = j > 0 ? bars[j - 1].close : x.open
          sum += Math.max(x.high - x.low, Math.abs(x.high - p), Math.abs(x.low - p))
        }
        a.atr[i] = sum / ST_P
      } else {
        a.atr[i] = ((a.atr[i - 1] ?? tr) * (ST_P - 1) + tr) / ST_P
      }
      const mid = (b.high + b.low) / 2
      const bu = mid + ST_F * a.atr[i]!
      const bd = mid - ST_F * a.atr[i]!
      const pu = a.up[i - 1]
      const pd = a.dn[i - 1]
      const up = pu == null || bu < pu || pc > pu ? bu : pu
      const dn = pd == null || bd > pd || pc < pd ? bd : pd
      a.up[i] = up
      a.dn[i] = dn
      if (pu == null || pd == null || a.st[i - 1] == null) {
        // first valid bar: pick the side the close is on
        a.st[i] = c >= mid ? dn : up
      } else {
        const wasUp = a.st[i - 1] === pd
        const isUp = wasUp ? c >= dn : c > up
        a.st[i] = isUp ? dn : up
      }
      return
    }
    case 'stoch': {
      const b = bars[i]
      if (i < STOCH_K - 1) {
        a.raw[i] = null
        a.k[i] = null
        a.d[i] = null
        return
      }
      let hh = -Infinity
      let ll = Infinity
      for (let j = i - STOCH_K + 1; j <= i; j++) {
        if (bars[j].high > hh) hh = bars[j].high
        if (bars[j].low < ll) ll = bars[j].low
      }
      a.raw[i] = hh > ll ? (100 * (c - ll)) / (hh - ll) : null
      if (i < STOCH_K - 1 + STOCH_D - 1) {
        a.k[i] = null
        a.d[i] = null
        return
      }
      const r0 = a.raw[i - STOCH_D + 1]
      const r1 = a.raw[i - STOCH_D + 2]
      const r2 = a.raw[i]
      a.k[i] = r0 == null || r1 == null || r2 == null ? null : (r0 + r1 + r2) / STOCH_D
      if (i < STOCH_K - 1 + 2 * (STOCH_D - 1)) {
        a.d[i] = null
        return
      }
      const k0 = a.k[i - STOCH_D + 1]
      const k1 = a.k[i - STOCH_D + 2]
      const k2 = a.k[i]
      a.d[i] = k0 == null || k1 == null || k2 == null ? null : (k0 + k1 + k2) / STOCH_D
      return
    }
  }
}

/** Full recompute over a bar prefix (mount / timeframe switch / seek). */
export function computeFull(id: IndicatorId, bars: Candle[]): Arrays {
  const a = emptyFor(id)
  for (let i = 0; i < bars.length; i++) computeAt(id, a, bars, i)
  return a
}

/** Read the drawn sub-series values at index i. */
export function valueAt(id: IndicatorId, a: Arrays, i: number): Record<string, number | null> {
  const out: Record<string, number | null> = {}
  for (const sub of INDICATOR_SUBS[id]) out[sub.key] = a[sub.key]?.[i] ?? null
  return out
}
