/** One raw row of the dataset: [t, o, h, l, c, v] (t is the 1s step marker). */
export type Row = [number, number, number, number, number, number]

/** Header of XAUUSD.d_1s.json(.gz) — everything except the `data` array. */
export interface Meta {
  schema: string
  symbol: string
  timeframe: string
  digits: number
  time_unit: string
  columns: string[]
  price_source: string
  start: number
  end: number
  tick_count: number
  candle_count: number
  exported_at: string
  row_count?: number
}

export interface Candle {
  time: number
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export type Side = 'buy' | 'sell'

export interface Position {
  id: number
  side: Side
  lots: number
  entry: number
  tp: number | null
  sl: number | null
  entryTime: number
  entryIndex: number
}

export interface TradeResult extends Position {
  exit: number
  exitTime: number
  exitIndex: number
  pnl: number
  reason: 'tp' | 'sl' | 'manual'
}

export interface TimeframeDef {
  label: string
  seconds: number
}

/** All timeframes requested for the terminal (they all divide one day evenly). */
export const TIMEFRAMES: TimeframeDef[] = [
  { label: '1s', seconds: 1 },
  { label: '5s', seconds: 5 },
  { label: '15s', seconds: 15 },
  { label: '30s', seconds: 30 },
  { label: '1m', seconds: 60 },
  { label: '5m', seconds: 300 },
  { label: '10m', seconds: 600 },
  { label: '15m', seconds: 900 },
  { label: '30m', seconds: 1800 },
  { label: '1h', seconds: 3600 },
  { label: '4h', seconds: 14400 },
]

export type ToastKind = 'info' | 'success' | 'error'

export interface Toast {
  id: number
  kind: ToastKind
  text: string
}

/** A persisted backtest session ("backtest start") stored in localStorage. */
export interface SavedSession {
  v: 1
  id: string
  /** Human label, e.g. "Backtest start 22:41". */
  name: string
  savedAt: number
  symbol: string
  startBalance: number
  balance: number
  cursor: number
  tf: number
  speed: number
  nextId: number
  positions: Position[]
  history: TradeResult[]
  equityHistory: number[]
}

/** Reactive view of the engine the UI renders from (throttled during playback). */
export interface Snapshot {
  cursor: number
  balance: number
  startBalance: number
  equity: number
  floating: number
  netPnl: number
  currentPrice: number
  positions: Position[]
  history: TradeResult[]
  wins: number
  losses: number
  toasts: Toast[]
  finished: boolean
  equityHistory: number[]
}
