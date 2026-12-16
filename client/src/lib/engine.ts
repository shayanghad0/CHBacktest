import type { Position, Row, Side } from './types'

/** 1 standard lot of XAUUSD = 100 troy ounces → $1 price move = $100 per lot. */
export const LOT_OZ = 100

/** Fixed spread applied around the chart (bid) price: ask = bid + SPREAD. */
export const SPREAD = 0.25

export const MIN_LOTS = 0.01
export const MAX_LOTS = 100

/** Open price for an order. */
export function openPrice(side: Side, bid: number): number {
  return side === 'buy' ? bid + SPREAD : bid
}

/** Close (exit) price for an order. */
export function closePrice(side: Side, bid: number): number {
  return side === 'buy' ? bid : bid + SPREAD
}

/** Realized / floating profit for a position between two prices. */
export function pnlFor(side: Side, lots: number, entry: number, exit: number): number {
  const dir = side === 'buy' ? 1 : -1
  return (exit - entry) * LOT_OZ * lots * dir
}

/** Floating P&L of an open position at the current bid. */
export function floatingPnl(p: Position, bid: number): number {
  return pnlFor(p.side, p.lots, p.entry, closePrice(p.side, bid))
}

/**
 * Did the row's high/low touch TP or SL?
 * The chart (and the raw h/l columns) are bid prices; asks sit SPREAD above.
 * SL is checked first — when both levels fall inside one row, the worst case wins.
 */
export function stopHit(p: Position, row: Row): 'tp' | 'sl' | null {
  const high = row[2]
  const low = row[3]
  if (p.side === 'buy') {
    if (p.sl !== null && low <= p.sl) return 'sl'
    if (p.tp !== null && high >= p.tp) return 'tp'
  } else {
    const askHigh = high + SPREAD
    const askLow = low + SPREAD
    if (p.sl !== null && askHigh >= p.sl) return 'sl'
    if (p.tp !== null && askLow <= p.tp) return 'tp'
  }
  return null
}

/** The exact price a triggered stop executes at. */
export function hitPrice(p: Position, reason: 'tp' | 'sl'): number {
  return reason === 'tp' ? (p.tp as number) : (p.sl as number)
}

/** Absolute money value of a price distance (risk / reward preview). */
export function moneyDistance(lots: number, entry: number, level: number): number {
  return Math.abs(level - entry) * LOT_OZ * lots
}
