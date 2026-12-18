/**
 * Indicator math for the chart — 19 offline indicators covering the
 * TradingView basics: moving averages / bands on the price pane, and
 * oscillators in their own panes (RSI, MACD, ADX, CCI, %R, MFI, ROC, OBV,
 * Aroon, Stoch, ATR) plus Ichimoku, Keltner and Donchian.
 *
 * Every indicator keeps arrays parallel to the visible bar prefix, so a new
 * bar is computed incrementally in O(period) instead of rescanning the whole
 * series on every replay tick. Periods are parametrized: compute functions
 * take a resolved parameter record so the settings dialog can change them,
 * and `indicatorLabel` renders the label from the live values.
 */

import type { Candle } from '@/lib/types'

export const ALL_INDICATORS = [
  'sma',
  'ema',
  'bb',
  'rsi',
  'macd',
  'atr',
  'vwap',
  'supertrend',
  'stoch',
  'ichimoku',
  'adx',
  'cci',
  'willr',
  'mfi',
  'roc',
  'obv',
  'keltner',
  'donchian',
  'aroon',
] as const
export type IndicatorId = (typeof ALL_INDICATORS)[number]

/** Indicators drawn in their own pane below the price chart. */
const OSCILLATORS = new Set<IndicatorId>([
  'rsi',
  'macd',
  'atr',
  'stoch',
  'adx',
  'cci',
  'willr',
  'mfi',
  'roc',
  'obv',
  'aroon',
])

export const isOscillator = (id: IndicatorId): boolean => OSCILLATORS.has(id)

/* --------------------------------------------------------------- parameters */

export interface ParamDef {
  key: string
  label: string
  def: number
  min: number
  max: number
  step: number
}

export type IndParams = Record<string, number>

/** Editable parameters per indicator (TradingView settings dialog). */
export const INDICATOR_PARAMS: Record<IndicatorId, ParamDef[]> = {
  sma: [{ key: 'period', label: 'Length', def: 20, min: 1, max: 500, step: 1 }],
  ema: [{ key: 'period', label: 'Length', def: 20, min: 1, max: 500, step: 1 }],
  bb: [
    { key: 'period', label: 'Length', def: 20, min: 2, max: 500, step: 1 },
    { key: 'mult', label: 'StdDev', def: 2, min: 0.5, max: 10, step: 0.5 },
  ],
  rsi: [{ key: 'period', label: 'Length', def: 14, min: 2, max: 500, step: 1 }],
  macd: [
    { key: 'fast', label: 'Fast length', def: 12, min: 1, max: 500, step: 1 },
    { key: 'slow', label: 'Slow length', def: 26, min: 1, max: 500, step: 1 },
    { key: 'signal', label: 'Signal smoothing', def: 9, min: 1, max: 500, step: 1 },
  ],
  atr: [{ key: 'period', label: 'Length', def: 14, min: 1, max: 500, step: 1 }],
  vwap: [],
  supertrend: [
    { key: 'period', label: 'ATR length', def: 10, min: 1, max: 500, step: 1 },
    { key: 'factor', label: 'Factor', def: 3, min: 0.1, max: 50, step: 0.1 },
  ],
  stoch: [
    { key: 'k', label: '%K length', def: 14, min: 1, max: 500, step: 1 },
    { key: 'kSmooth', label: '%K smoothing', def: 3, min: 1, max: 50, step: 1 },
    { key: 'd', label: '%D smoothing', def: 3, min: 1, max: 50, step: 1 },
  ],
  ichimoku: [
    { key: 'conversion', label: 'Conversion line', def: 9, min: 1, max: 500, step: 1 },
    { key: 'base', label: 'Base line', def: 26, min: 1, max: 500, step: 1 },
    { key: 'span', label: 'Leading span B', def: 52, min: 1, max: 500, step: 1 },
  ],
  adx: [{ key: 'period', label: 'DI length', def: 14, min: 2, max: 500, step: 1 }],
  cci: [{ key: 'period', label: 'Length', def: 20, min: 2, max: 500, step: 1 }],
  willr: [{ key: 'period', label: 'Length', def: 14, min: 2, max: 500, step: 1 }],
  mfi: [{ key: 'period', label: 'Length', def: 14, min: 2, max: 500, step: 1 }],
  roc: [{ key: 'period', label: 'Length', def: 12, min: 1, max: 500, step: 1 }],
  obv: [],
  keltner: [
    { key: 'period', label: 'EMA length', def: 20, min: 2, max: 500, step: 1 },
    { key: 'mult', label: 'StdDev', def: 2, min: 0.1, max: 10, step: 0.1 },
    { key: 'atrLen', label: 'ATR length', def: 10, min: 1, max: 500, step: 1 },
  ],
  donchian: [{ key: 'period', label: 'Length', def: 20, min: 2, max: 500, step: 1 }],
  aroon: [{ key: 'period', label: 'Length', def: 14, min: 2, max: 500, step: 1 }],
}

/** Stored overrides merged over the defaults (clamped to the declared range). */
export function resolveParams(id: IndicatorId, stored?: Record<string, number> | null): IndParams {
  const out: IndParams = {}
  for (const def of INDICATOR_PARAMS[id]) {
    const v = stored?.[def.key]
    out[def.key] =
      typeof v === 'number' && Number.isFinite(v) ? Math.min(def.max, Math.max(def.min, v)) : def.def
  }
  return out
}

/** Indicator label built from live parameters (`SMA 50`, `MACD 12 26 9`, …). */
export function indicatorLabel(id: IndicatorId, stored?: Record<string, number> | null): string {
  const p = resolveParams(id, stored)
  switch (id) {
    case 'sma':
      return `SMA ${p.period}`
    case 'ema':
      return `EMA ${p.period}`
    case 'bb':
      return `BB ${p.period} ${p.mult}`
    case 'rsi':
      return `RSI ${p.period}`
    case 'macd':
      return `MACD ${p.fast} ${p.slow} ${p.signal}`
    case 'atr':
      return `ATR ${p.period}`
    case 'vwap':
      return 'VWAP'
    case 'supertrend':
      return `SuperTrend ${p.period} ${p.factor}`
    case 'stoch':
      return `Stoch ${p.k} ${p.kSmooth} ${p.d}`
    case 'ichimoku':
      return `Ichimoku ${p.conversion} ${p.base} ${p.span}`
    case 'adx':
      return `ADX ${p.period}`
    case 'cci':
      return `CCI ${p.period}`
    case 'willr':
      return `W%R ${p.period}`
    case 'mfi':
      return `MFI ${p.period}`
    case 'roc':
      return `ROC ${p.period}`
    case 'obv':
      return 'OBV'
    case 'keltner':
      return `KC ${p.period} ${p.mult}`
    case 'donchian':
      return `DC ${p.period}`
    case 'aroon':
      return `Aroon ${p.period}`
  }
}

/** Default line color per indicator (overridable per session). */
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
  ichimoku: '#2962ff',
  adx: '#7e57c2',
  cci: '#7e57c2',
  willr: '#7e57c2',
  mfi: '#26a69a',
  roc: '#2962ff',
  obv: '#2962ff',
  keltner: '#2962ff',
  donchian: '#2962ff',
  aroon: '#2962ff',
}

/** Swatches offered by the indicator settings dialog. */
export const IND_COLOR_PALETTE = [
  '#2962ff',
  '#ff6d00',
  '#26a69a',
  '#ef5350',
  '#7e57c2',
  '#f59e0b',
  '#ab47bc',
  '#82aaff',
  '#00bcd4',
  '#787b86',
]

export interface SubDef {
  key: string
  kind: 'line' | 'hist'
  color: string
  width: 1 | 2 | 3
  title: string
}

/** Sub-series each indicator draws (order matches computeFull output keys). */
export const INDICATOR_SUBS: Record<IndicatorId, SubDef[]> = {
  sma: [{ key: 'sma', kind: 'line', color: '#2962ff', width: 2, title: 'SMA' }],
  ema: [{ key: 'ema', kind: 'line', color: '#ff6d00', width: 2, title: 'EMA' }],
  bb: [
    { key: 'upper', kind: 'line', color: '#82aaff', width: 1, title: 'BB upper' },
    { key: 'basis', kind: 'line', color: '#2962ff', width: 1, title: 'BB basis' },
    { key: 'lower', kind: 'line', color: '#82aaff', width: 1, title: 'BB lower' },
  ],
  rsi: [{ key: 'rsi', kind: 'line', color: '#7e57c2', width: 2, title: 'RSI' }],
  macd: [
    { key: 'macd', kind: 'line', color: '#2962ff', width: 1, title: 'MACD' },
    { key: 'signal', kind: 'line', color: '#ff6d00', width: 1, title: 'Signal' },
    { key: 'hist', kind: 'hist', color: '#26a69a', width: 1, title: 'Histogram' },
  ],
  atr: [{ key: 'atr', kind: 'line', color: '#f59e0b', width: 2, title: 'ATR' }],
  vwap: [{ key: 'vwap', kind: 'line', color: '#ab47bc', width: 2, title: 'VWAP' }],
  supertrend: [{ key: 'st', kind: 'line', color: '#26a69a', width: 2, title: 'SuperTrend' }],
  stoch: [
    { key: 'k', kind: 'line', color: '#2962ff', width: 2, title: '%K' },
    { key: 'd', kind: 'line', color: '#ff6d00', width: 1, title: '%D' },
  ],
  ichimoku: [
    { key: 'tenkan', kind: 'line', color: '#2962ff', width: 1, title: 'Tenkan' },
    { key: 'kijun', kind: 'line', color: '#ef5350', width: 1, title: 'Kijun' },
    { key: 'spanA', kind: 'line', color: '#26a69a', width: 1, title: 'Senkou A' },
    { key: 'spanB', kind: 'line', color: '#26a69a', width: 1, title: 'Senkou B' },
  ],
  adx: [
    { key: 'adx', kind: 'line', color: '#7e57c2', width: 2, title: 'ADX' },
    { key: 'diPlus', kind: 'line', color: '#26a69a', width: 1, title: '+DI' },
    { key: 'diMinus', kind: 'line', color: '#ef5350', width: 1, title: '-DI' },
  ],
  cci: [{ key: 'cci', kind: 'line', color: '#7e57c2', width: 2, title: 'CCI' }],
  willr: [{ key: 'wr', kind: 'line', color: '#7e57c2', width: 2, title: '%R' }],
  mfi: [{ key: 'mfi', kind: 'line', color: '#26a69a', width: 2, title: 'MFI' }],
  roc: [{ key: 'roc', kind: 'line', color: '#2962ff', width: 2, title: 'ROC' }],
  obv: [{ key: 'obv', kind: 'line', color: '#2962ff', width: 2, title: 'OBV' }],
  keltner: [
    { key: 'upper', kind: 'line', color: '#82aaff', width: 1, title: 'KC upper' },
    { key: 'basis', kind: 'line', color: '#2962ff', width: 1, title: 'KC basis' },
    { key: 'lower', kind: 'line', color: '#82aaff', width: 1, title: 'KC lower' },
  ],
  donchian: [
    { key: 'upper', kind: 'line', color: '#82aaff', width: 1, title: 'DC upper' },
    { key: 'basis', kind: 'line', color: '#2962ff', width: 1, title: 'DC basis' },
    { key: 'lower', kind: 'line', color: '#82aaff', width: 1, title: 'DC lower' },
  ],
  aroon: [
    { key: 'up', kind: 'line', color: '#2962ff', width: 2, title: 'Aroon Up' },
    { key: 'down', kind: 'line', color: '#ef5350', width: 2, title: 'Aroon Down' },
  ],
}

const alpha = (period: number) => 2 / (period + 1)

export type Arrays = Record<string, (number | null)[]>

/** Primary sub-series key — used to check how far the arrays are filled. */
const PRIMARY: Record<IndicatorId, string> = {
  sma: 'sma',
  ema: 'ema',
  bb: 'basis',
  rsi: 'rsi',
  macd: 'macd',
  atr: 'atr',
  vwap: 'vwap',
  supertrend: 'st',
  stoch: 'k',
  ichimoku: 'tenkan',
  adx: 'adx',
  cci: 'cci',
  willr: 'wr',
  mfi: 'mfi',
  roc: 'roc',
  obv: 'obv',
  keltner: 'basis',
  donchian: 'upper',
  aroon: 'up',
}

export function primaryKey(id: IndicatorId): string {
  return PRIMARY[id]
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
    case 'ichimoku':
      return { tenkan: [], kijun: [], spanA: [], spanB: [] }
    case 'adx':
      return { adx: [], diPlus: [], diMinus: [], str: [], spd: [], snd: [], dx: [] }
    case 'cci':
      return { cci: [] }
    case 'willr':
      return { wr: [] }
    case 'mfi':
      return { mfi: [] }
    case 'roc':
      return { roc: [] }
    case 'obv':
      return { obv: [] }
    case 'keltner':
      return { basis: [], upper: [], lower: [], atr: [] }
    case 'donchian':
      return { upper: [], lower: [], basis: [] }
    case 'aroon':
      return { up: [], down: [] }
  }
}

/** Highest high / lowest low of the last `n` bars ending at `i`. */
function hhll(bars: Candle[], i: number, n: number): [number, number] {
  let hh = -Infinity
  let ll = Infinity
  for (let j = i - n + 1; j <= i; j++) {
    if (bars[j].high > hh) hh = bars[j].high
    if (bars[j].low < ll) ll = bars[j].low
  }
  return [hh, ll]
}

const trueRange = (bars: Candle[], i: number): number => {
  const b = bars[i]
  const pc = i > 0 ? bars[i - 1].close : b.open
  return Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc))
}

/** Compute the value(s) of `id` at index `i`; arrays must be filled for < i. */
export function computeAt(
  id: IndicatorId,
  a: Arrays,
  bars: Candle[],
  i: number,
  pIn?: IndParams,
): void {
  const p = pIn ?? resolveParams(id)
  const c = bars[i].close

  switch (id) {
    case 'sma': {
      const n = p.period
      if (i < n - 1) {
        a.sma[i] = null
        return
      }
      let sum = 0
      for (let j = i - n + 1; j <= i; j++) sum += bars[j].close
      a.sma[i] = sum / n
      return
    }
    case 'ema': {
      if (i === 0) {
        a.ema[0] = c
        return
      }
      const prev = a.ema[i - 1]
      a.ema[i] = prev == null ? c : prev + alpha(p.period) * (c - prev)
      return
    }
    case 'bb': {
      const n = p.period
      if (i < n - 1) {
        a.upper[i] = null
        a.basis[i] = null
        a.lower[i] = null
        return
      }
      let sum = 0
      for (let j = i - n + 1; j <= i; j++) sum += bars[j].close
      const basis = sum / n
      let sq = 0
      for (let j = i - n + 1; j <= i; j++) {
        const d = bars[j].close - basis
        sq += d * d
      }
      const sd = Math.sqrt(sq / n)
      a.basis[i] = basis
      a.upper[i] = basis + p.mult * sd
      a.lower[i] = basis - p.mult * sd
      return
    }
    case 'rsi': {
      const n = p.period
      if (i === 0) {
        a.rsi[0] = null
        a.gAvg[0] = null
        a.lAvg[0] = null
        return
      }
      const ch = c - bars[i - 1].close
      const g = ch > 0 ? ch : 0
      const l = ch < 0 ? -ch : 0
      if (i < n) {
        a.rsi[i] = null
        a.gAvg[i] = null
        a.lAvg[i] = null
        return
      }
      if (i === n) {
        let sg = 0
        let sl = 0
        for (let j = i - n + 1; j <= i; j++) {
          const d = bars[j].close - bars[j - 1].close
          if (d > 0) sg += d
          else sl -= d
        }
        const ag = sg / n
        const al = sl / n
        a.gAvg[i] = ag
        a.lAvg[i] = al
        a.rsi[i] = al === 0 ? 100 : 100 - 100 / (1 + ag / al)
        return
      }
      const pg = a.gAvg[i - 1] ?? 0
      const pl = a.lAvg[i - 1] ?? 0
      const ag = (pg * (n - 1) + g) / n
      const al = (pl * (n - 1) + l) / n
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
      a.emaF[i] = (a.emaF[i - 1] ?? c) + alpha(p.fast) * (c - (a.emaF[i - 1] ?? c))
      a.emaS[i] = (a.emaS[i - 1] ?? c) + alpha(p.slow) * (c - (a.emaS[i - 1] ?? c))
      a.macd[i] = a.emaF[i]! - a.emaS[i]!
      a.signal[i] = (a.signal[i - 1] ?? 0) + alpha(p.signal) * (a.macd[i]! - (a.signal[i - 1] ?? 0))
      a.hist[i] = a.macd[i]! - a.signal[i]!
      return
    }
    case 'atr': {
      // Wilder ATR: SMA seed over the first period true ranges, then smoothed.
      const n = p.period
      const tr = trueRange(bars, i)
      if (i < n - 1) {
        a.atr[i] = null
        return
      }
      if (i === n - 1) {
        let sum = 0
        for (let j = i - n + 1; j <= i; j++) sum += trueRange(bars, j)
        a.atr[i] = sum / n
        return
      }
      a.atr[i] = ((a.atr[i - 1] ?? tr) * (n - 1) + tr) / n
      return
    }
    case 'vwap': {
      // session (UTC day) anchored VWAP on typical price
      const b = bars[i]
      const typ = (b.high + b.low + c) / 3
      const vol = b.volume || 0
      const day = Math.floor(b.time / 86400)
      const prevDay = i > 0 ? Math.floor(bars[i - 1].time / 86400) : -1
      const pv = (day !== prevDay ? 0 : a.pv[i - 1] ?? 0) + typ * vol
      const vv = (day !== prevDay ? 0 : a.vv[i - 1] ?? 0) + vol
      a.pv[i] = pv
      a.vv[i] = vv
      a.vwap[i] = vv > 0 ? pv / vv : (i > 0 ? a.vwap[i - 1] ?? typ : typ)
      return
    }
    case 'supertrend': {
      // SuperTrend on a local Wilder ATR
      const n = p.period
      const tr = trueRange(bars, i)
      if (i < n - 1) {
        a.atr[i] = null
        a.up[i] = null
        a.dn[i] = null
        a.st[i] = null
        return
      }
      if (i === n - 1) {
        let sum = 0
        for (let j = i - n + 1; j <= i; j++) sum += trueRange(bars, j)
        a.atr[i] = sum / n
      } else {
        a.atr[i] = ((a.atr[i - 1] ?? tr) * (n - 1) + tr) / n
      }
      const b = bars[i]
      const pc = i > 0 ? bars[i - 1].close : b.open
      const mid = (b.high + b.low) / 2
      const bu = mid + p.factor * a.atr[i]!
      const bd = mid - p.factor * a.atr[i]!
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
      const kN = p.k
      const kSm = p.kSmooth
      const dSm = p.d
      if (i < kN - 1) {
        a.raw[i] = null
        a.k[i] = null
        a.d[i] = null
        return
      }
      const [hh, ll] = hhll(bars, i, kN)
      a.raw[i] = hh > ll ? (100 * (c - ll)) / (hh - ll) : null
      if (i < kN + kSm - 2) {
        a.k[i] = null
        a.d[i] = null
        return
      }
      let sum = 0
      let ok = true
      for (let j = i - kSm + 1; j <= i; j++) {
        const r = a.raw[j]
        if (r == null) {
          ok = false
          break
        }
        sum += r
      }
      a.k[i] = ok ? sum / kSm : null
      if (a.k[i] == null || i < kN + kSm + dSm - 3) {
        a.d[i] = null
        return
      }
      let dsum = 0
      for (let j = i - dSm + 1; j <= i; j++) {
        const kv = a.k[j]
        if (kv == null) {
          a.d[i] = null
          return
        }
        dsum += kv
      }
      a.d[i] = dsum / dSm
      return
    }
    case 'ichimoku': {
      const [tc, bc] = [p.conversion, p.base]
      if (i < tc - 1 || i < bc - 1) {
        a.tenkan[i] = null
        a.kijun[i] = null
        a.spanA[i] = null
      } else {
        const [th, tl] = hhll(bars, i, tc)
        const [bh, bl] = hhll(bars, i, bc)
        a.tenkan[i] = (th + tl) / 2
        a.kijun[i] = (bh + bl) / 2
        a.spanA[i] = (a.tenkan[i]! + a.kijun[i]!) / 2
      }
      if (i < p.span - 1) {
        a.spanB[i] = null
      } else {
        const [sh, sl] = hhll(bars, i, p.span)
        a.spanB[i] = (sh + sl) / 2
      }
      return
    }
    case 'adx': {
      const n = p.period
      const b = bars[i]
      if (i === 0) {
        a.str[0] = trueRange(bars, 0)
        a.spd[0] = 0
        a.snd[0] = 0
        a.diPlus[0] = null
        a.diMinus[0] = null
        a.dx[0] = null
        a.adx[0] = null
        return
      }
      const prev = bars[i - 1]
      const up = b.high - prev.high
      const dn = prev.low - b.low
      const pdm = up > dn && up > 0 ? up : 0
      const ndm = dn > up && dn > 0 ? dn : 0
      // Wilder smoothing as an running recurrence
      a.str[i] = (a.str[i - 1] ?? 0) - (a.str[i - 1] ?? 0) / n + trueRange(bars, i)
      a.spd[i] = (a.spd[i - 1] ?? 0) - (a.spd[i - 1] ?? 0) / n + pdm
      a.snd[i] = (a.snd[i - 1] ?? 0) - (a.snd[i - 1] ?? 0) / n + ndm
      const str = a.str[i]!
      const diP = str > 0 ? (100 * a.spd[i]!) / str : 0
      const diN = str > 0 ? (100 * a.snd[i]!) / str : 0
      a.diPlus[i] = diP
      a.diMinus[i] = diN
      const dx = diP + diN > 0 ? (100 * Math.abs(diP - diN)) / (diP + diN) : 0
      a.dx[i] = dx
      if (i < n) {
        a.adx[i] = null
        return
      }
      if (i === n) {
        let s = 0
        for (let j = 1; j <= n; j++) s += a.dx[j]!
        a.adx[i] = s / n
        return
      }
      a.adx[i] = ((a.adx[i - 1] ?? dx) * (n - 1) + dx) / n
      return
    }
    case 'cci': {
      const n = p.period
      if (i < n - 1) {
        a.cci[i] = null
        return
      }
      let sum = 0
      for (let j = i - n + 1; j <= i; j++) {
        const x = bars[j]
        sum += (x.high + x.low + x.close) / 3
      }
      const sma = sum / n
      let md = 0
      for (let j = i - n + 1; j <= i; j++) {
        const x = bars[j]
        md += Math.abs((x.high + x.low + x.close) / 3 - sma)
      }
      md /= n
      const cur = bars[i]
      const tp = (cur.high + cur.low + c) / 3
      a.cci[i] = md === 0 ? 0 : (tp - sma) / (0.015 * md)
      return
    }
    case 'willr': {
      const n = p.period
      if (i < n - 1) {
        a.wr[i] = null
        return
      }
      const [hh, ll] = hhll(bars, i, n)
      a.wr[i] = hh === ll ? -50 : (-100 * (hh - c)) / (hh - ll)
      return
    }
    case 'mfi': {
      const n = p.period
      if (i < n) {
        a.mfi[i] = null
        return
      }
      let pos = 0
      let neg = 0
      for (let j = i - n + 1; j <= i; j++) {
        const x = bars[j]
        const px = bars[j - 1]
        const tp = (x.high + x.low + x.close) / 3
        const ptp = (px.high + px.low + px.close) / 3
        const flow = tp * (x.volume || 0)
        if (tp > ptp) pos += flow
        else if (tp < ptp) neg += flow
      }
      a.mfi[i] = neg === 0 ? 100 : 100 - 100 / (1 + pos / neg)
      return
    }
    case 'roc': {
      const n = p.period
      if (i < n) {
        a.roc[i] = null
        return
      }
      const prev = bars[i - n].close
      a.roc[i] = prev === 0 ? 0 : ((c - prev) / prev) * 100
      return
    }
    case 'obv': {
      if (i === 0) {
        a.obv[0] = 0
        return
      }
      const prev = bars[i - 1].close
      const vol = bars[i].volume || 0
      a.obv[i] = (a.obv[i - 1] ?? 0) + (c > prev ? vol : c < prev ? -vol : 0)
      return
    }
    case 'keltner': {
      const n = p.period
      const an = p.atrLen
      // ATR(an) — Wilder
      const tr = trueRange(bars, i)
      if (i < an - 1) a.atr[i] = null
      else if (i === an - 1) {
        let sum = 0
        for (let j = i - an + 1; j <= i; j++) sum += trueRange(bars, j)
        a.atr[i] = sum / an
      } else a.atr[i] = ((a.atr[i - 1] ?? tr) * (an - 1) + tr) / an
      // EMA basis
      if (i === 0) a.basis[0] = c
      else {
        const prev = a.basis[i - 1]
        a.basis[i] = prev == null ? c : prev + alpha(n) * (c - prev)
      }
      const atr = a.atr[i]
      a.upper[i] = atr == null ? null : a.basis[i]! + p.mult * atr
      a.lower[i] = atr == null ? null : a.basis[i]! - p.mult * atr
      return
    }
    case 'donchian': {
      const n = p.period
      if (i < n - 1) {
        a.upper[i] = null
        a.lower[i] = null
        a.basis[i] = null
        return
      }
      const [hh, ll] = hhll(bars, i, n)
      a.upper[i] = hh
      a.lower[i] = ll
      a.basis[i] = (hh + ll) / 2
      return
    }
    case 'aroon': {
      const n = p.period
      if (i < n) {
        a.up[i] = null
        a.down[i] = null
        return
      }
      let hiJ = i - n
      let loJ = i - n
      for (let j = i - n + 1; j <= i; j++) {
        if (bars[j].high >= bars[hiJ].high) hiJ = j
        if (bars[j].low <= bars[loJ].low) loJ = j
      }
      a.up[i] = (100 * (n - (i - hiJ))) / n
      a.down[i] = (100 * (n - (i - loJ))) / n
      return
    }
  }
}

/** Full recompute over a bar prefix (mount / timeframe switch / seek). */
export function computeFull(id: IndicatorId, bars: Candle[], p?: IndParams): Arrays {
  const a = emptyFor(id)
  const q = p ?? resolveParams(id)
  for (let i = 0; i < bars.length; i++) computeAt(id, a, bars, i, q)
  return a
}

/** Read the drawn sub-series values at index i. */
export function valueAt(id: IndicatorId, a: Arrays, i: number): Record<string, number | null> {
  const out: Record<string, number | null> = {}
  for (const sub of INDICATOR_SUBS[id]) out[sub.key] = a[sub.key]?.[i] ?? null
  return out
}
