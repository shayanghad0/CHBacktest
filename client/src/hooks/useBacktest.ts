"use client"

/**
 * useBacktest — the replay/backtest engine.
 *
 * Holds all mutable session state in a ref (cursor, balance, positions, history)
 * so the requestAnimationFrame loop can run at full speed, while pushing a
 * throttled immutable Snapshot into React for rendering. The chart is driven
 * imperatively through ChartHandle (setBars / updateBar / setLines) so candles
 * update every frame without re-rendering the tree.
 *
 * Data flow: rows[i] is the candle at epoch second `meta.start + i`.
 */

import * as React from 'react'
import type { ChartHandle } from '@/components/chart/TradingChart'
import { fetchMeta, fetchRows, aggregatePrefix } from '@/lib/market'
import {
  MAX_LOTS,
  MIN_LOTS,
  closePrice,
  floatingPnl,
  hitPrice,
  openPrice,
  pnlFor,
  stopHit,
} from '@/lib/engine'
import { money, signedMoney, clockTime } from '@/lib/format'
import { getSession, newSessionId, upsertSession } from '@/lib/sessions'
import {
  TIMEFRAMES,
  type Candle,
  type Meta,
  type Position,
  type Row,
  type SavedSession,
  type Side,
  type Snapshot,
  type Toast,
  type ToastKind,
  type TradeResult,
} from '@/lib/types'

export const SPEEDS = [1, 2, 5, 10, 25, 50, 100, 250, 500, 1000]

const UI_SYNC_MS = 66 // ≈15 Hz UI updates while the chart runs at 60 fps
const EQUITY_SAMPLE_ROWS = 60 // one equity point per simulated minute
const MAX_TOASTS = 4
const SAVE_THROTTLE_MS = 1500

interface Engine {
  rows: Row[]
  meta: Meta
  start: number
  total: number
  tf: number
  cursor: number
  balance: number
  startBalance: number
  positions: Position[]
  history: TradeResult[]
  nextId: number
  toasts: Toast[]
  nextToastId: number
  finished: boolean
  bar: Candle | null
  equityHistory: number[]
  lastSample: number
}

export interface OpenOrderArgs {
  side: Side
  lots: number
  tp: number | null
  sl: number | null
}

export interface BacktestApi {
  status: 'loading' | 'ready' | 'error'
  error: string | null
  meta: Meta | null
  total: number
  snap: Snapshot | null
  tf: number
  tfLabel: string
  playing: boolean
  speed: number
  /** Start a new backtest; returns its session id (for /session/{id}) or null. */
  start: (balance: number) => string | null
  restart: () => void
  setTf: (seconds: number) => void
  setSpeed: (n: number) => void
  play: () => void
  pause: () => void
  togglePlay: () => void
  step: (n?: number) => void
  seek: (target: number) => void
  openOrder: (args: OpenOrderArgs) => { error: string | null }
  closePosition: (id: number) => void
  closeAll: () => void
  rebuildChart: () => void
  /** Name of the session currently loaded in the engine (null when none). */
  sessionName: string | null
  /**
   * Load a persisted session into the engine (id omitted → the most recent).
   * Returns false when the session doesn't exist (anymore).
   */
  resume: (id?: string) => boolean
}

export function useBacktest(chartRef: React.RefObject<ChartHandle | null>): BacktestApi {
  const [status, setStatus] = React.useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = React.useState<string | null>(null)
  const [meta, setMeta] = React.useState<Meta | null>(null)
  const [total, setTotal] = React.useState(0)
  const [tf, setTfState] = React.useState(60)
  const [speed, setSpeedState] = React.useState(25)
  const [playing, setPlaying] = React.useState(false)
  const [snap, setSnap] = React.useState<Snapshot | null>(null)
  const [sessionName, setSessionName] = React.useState<string | null>(null)

  const engRef = React.useRef<Engine | null>(null)
  const startedRef = React.useRef(false)
  const playingRef = React.useRef(false)
  const speedRef = React.useRef(25)
  const tfRef = React.useRef(60)
  const rafRef = React.useRef<number | null>(null)
  const accRef = React.useRef(0)
  const lastTsRef = React.useRef(0)
  const lastSyncRef = React.useRef(0)
  const lastSaveRef = React.useRef(0)
  const activeIdRef = React.useRef<string | null>(null)
  const activeNameRef = React.useRef<string | null>(null)

  /* ------------------------------------------------------- session persistence */
  /** Upsert the running session into the localStorage session store. */
  const saveSession = React.useCallback((force = false) => {
    const e = engRef.current
    const id = activeIdRef.current
    if (!e || !startedRef.current || !id) return
    const now = performance.now()
    if (!force && now - lastSaveRef.current < SAVE_THROTTLE_MS) return
    lastSaveRef.current = now
    const payload: SavedSession = {
      v: 1,
      id,
      name: activeNameRef.current ?? 'Backtest start',
      savedAt: Date.now(),
      symbol: e.meta.symbol,
      startBalance: e.startBalance,
      balance: e.balance,
      cursor: e.cursor,
      tf: e.tf,
      speed: speedRef.current,
      nextId: e.nextId,
      positions: e.positions,
      history: e.history,
      equityHistory: e.equityHistory,
    }
    upsertSession(payload)
  }, [])

  /* ------------------------------------------------------------------ loading */
  React.useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const m = await fetchMeta()
        const rows = await fetchRows()
        if (!alive) return
        engRef.current = {
          rows,
          meta: m,
          start: m.start,
          total: rows.length,
          tf: tfRef.current,
          cursor: 0,
          balance: 0,
          startBalance: 0,
          positions: [],
          history: [],
          nextId: 1,
          toasts: [],
          nextToastId: 1,
          finished: false,
          bar: null,
          equityHistory: [],
          lastSample: 0,
        }
        setMeta(m)
        setTotal(rows.length)
        setStatus('ready')
      } catch (err) {
        if (!alive) return
        setError(err instanceof Error ? err.message : String(err))
        setStatus('error')
      }
    })()
    return () => {
      alive = false
    }
  }, [])

  /* ------------------------------------------------------------------ helpers */
  function pushToast(e: Engine, kind: ToastKind, text: string) {
    e.toasts = [...e.toasts, { id: e.nextToastId++, kind, text }]
    if (e.toasts.length > MAX_TOASTS) e.toasts = e.toasts.slice(-MAX_TOASTS)
  }

  function currentBid(e: Engine): number {
    return e.cursor > 0 ? e.rows[e.cursor - 1][4] : NaN
  }

  function equityOf(e: Engine): number {
    const bid = currentBid(e)
    let floating = 0
    for (const p of e.positions) floating += floatingPnl(p, bid)
    return e.balance + floating
  }

  const sync = React.useCallback(() => {
    const e = engRef.current
    if (!e || !startedRef.current) return
    const bid = currentBid(e)
    let floating = 0
    for (const p of e.positions) floating += floatingPnl(p, bid)
    const equity = e.balance + floating
    let wins = 0
    let losses = 0
    for (const h of e.history) {
      if (h.pnl >= 0) wins++
      else losses++
    }
    setSnap({
      cursor: e.cursor,
      balance: e.balance,
      startBalance: e.startBalance,
      equity,
      floating,
      netPnl: equity - e.startBalance,
      currentPrice: bid,
      positions: e.positions.slice(),
      history: e.history.slice(),
      wins,
      losses,
      toasts: e.toasts.slice(),
      finished: e.finished,
      equityHistory: e.equityHistory.slice(),
    })
    saveSession() // throttled → persisted while the replay runs
  }, [saveSession])

  /** Advance the cursor by n rows, running TP/SL checks and streaming bars to the chart. */
  function advanceInner(e: Engine, n: number, updateChart: boolean): void {
    if (n <= 0) return
    const rows = e.rows
    const start = e.start
    const tfSec = e.tf
    const chart = updateChart ? chartRef.current : null
    const end = Math.min(e.cursor + n, e.total)
    let bar = e.bar

    for (let i = e.cursor; i < end; i++) {
      const row = rows[i]

      // --- stop-loss / take-profit checks (SL first = conservative) ----------
      if (e.positions.length > 0) {
        const hit: { pos: Position; price: number; reason: 'tp' | 'sl' }[] = []
        for (const p of e.positions) {
          const reason = stopHit(p, row)
          if (reason) hit.push({ pos: p, price: hitPrice(p, reason), reason })
        }
        if (hit.length > 0) {
          const closedIds = new Set(hit.map((h) => h.pos.id))
          e.positions = e.positions.filter((p) => !closedIds.has(p.id))
          for (const h of hit) {
            const pnl = pnlFor(h.pos.side, h.pos.lots, h.pos.entry, h.price)
            e.balance += pnl
            e.history.unshift({
              ...h.pos,
              exit: h.price,
              exitTime: start + i,
              exitIndex: i,
              pnl,
              reason: h.reason,
            })
            pushToast(
              e,
              h.reason === 'tp' ? 'success' : 'error',
              `${h.reason === 'tp' ? 'TP' : 'SL'} hit · ${h.pos.side.toUpperCase()} ${h.pos.lots} @ ${h.price.toFixed(2)} · ${signedMoney(pnl)}`,
            )
          }
        }
      }

      // --- merge into the current timeframe candle ---------------------------
      const b = Math.floor((start + i) / tfSec) * tfSec
      if (!bar || bar.time !== b) {
        if (bar && chart) chart.updateBar(bar)
        bar = {
          time: b,
          open: row[1],
          high: row[2],
          low: row[3],
          close: row[4],
          volume: row[5],
        }
      } else {
        if (row[2] > bar.high) bar.high = row[2]
        if (row[3] < bar.low) bar.low = row[3]
        bar.close = row[4]
        bar.volume += row[5]
      }
      e.cursor = i + 1
    }

    e.bar = bar
    if (bar && chart) chart.updateBar(bar)
  }

  /** Rebuild the whole visible chart from the prefix [0, cursor) — used on tf change / seek / start. */
  const pendingBarsRef = React.useRef<Candle[] | null>(null)
  const rebuildChart = React.useCallback(() => {
    const e = engRef.current
    if (!e || !startedRef.current) return
    const bars = aggregatePrefix(e.rows, e.start, e.tf, e.cursor)
    e.bar = bars.length ? { ...bars[bars.length - 1] } : null
    if (chartRef.current) chartRef.current.setBars(bars)
    else pendingBarsRef.current = bars // chart still mounting (workspace loading screen)
  }, [chartRef])

  // Flush bars captured before the chart handle existed (full page reload:
  // resume runs while TradingChart is not yet mounted).
  React.useEffect(() => {
    const pending = pendingBarsRef.current
    if (pending && chartRef.current) {
      pendingBarsRef.current = null
      chartRef.current.setBars(pending)
    }
  })

  function markFinished(e: Engine): boolean {
    if (e.cursor >= e.total && !e.finished) {
      e.finished = true
      pushToast(e, 'info', 'End of data reached — replay complete')
      return true
    }
    return false
  }

  /* -------------------------------------------------------------- transport */
  const play = React.useCallback(() => {
    const e = engRef.current
    if (!e || !startedRef.current || playingRef.current || e.cursor >= e.total) return
    playingRef.current = true
    setPlaying(true)
    accRef.current = 0
    lastTsRef.current = performance.now()

    const frame = (ts: number) => {
      if (!playingRef.current) return
      const eng = engRef.current
      if (!eng) return
      const dt = Math.min((ts - lastTsRef.current) / 1000, 0.5)
      lastTsRef.current = ts
      accRef.current += dt * speedRef.current
      let n = Math.floor(accRef.current)
      if (n > 0) {
        accRef.current -= n
        if (n > 5000) n = 5000
        advanceInner(eng, n, true)
        if (eng.cursor - eng.lastSample >= EQUITY_SAMPLE_ROWS) {
          eng.lastSample = eng.cursor
          eng.equityHistory.push(equityOf(eng))
        }
        if (markFinished(eng)) {
          playingRef.current = false
          setPlaying(false)
          sync()
          return
        }
        if (ts - lastSyncRef.current >= UI_SYNC_MS) {
          lastSyncRef.current = ts
          sync()
        }
      }
      rafRef.current = requestAnimationFrame(frame)
    }
    rafRef.current = requestAnimationFrame(frame)
  }, [sync])

  const pause = React.useCallback(() => {
    playingRef.current = false
    setPlaying(false)
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
    rafRef.current = null
    sync()
    saveSession(true)
  }, [sync, saveSession])

  const step = React.useCallback(
    (n = 1) => {
      const e = engRef.current
      if (!e || !startedRef.current || playingRef.current) return
      advanceInner(e, n, true)
      markFinished(e)
      sync()
      saveSession(true)
    },
    [sync, saveSession],
  )

  const seek = React.useCallback(
    (target: number) => {
      const e = engRef.current
      if (!e || !startedRef.current || playingRef.current) return
      const t = Math.max(1, Math.min(Math.floor(target), e.total))
      if (t <= e.cursor) return // forward-only: the past can't be re-traded
      advanceInner(e, t - e.cursor, false)
      e.lastSample = e.cursor
      e.equityHistory.push(equityOf(e))
      markFinished(e)
      rebuildChart()
      sync()
      saveSession(true)
    },
    [rebuildChart, sync, saveSession],
  )

  /* ------------------------------------------------------------- session api */
  /** Begin a new backtest start; returns its id (for /session/{id}). */
  const start = React.useCallback(
    (balance: number): string | null => {
      const e = engRef.current
      if (!e || status !== 'ready' || !Number.isFinite(balance) || balance <= 0) return null
      if (playingRef.current) {
        playingRef.current = false
        if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
        rafRef.current = null
        setPlaying(false)
      }
      const id = newSessionId()
      const name = `Backtest start ${clockTime(Math.floor(Date.now() / 1000))}`
      e.tf = tfRef.current
      e.cursor = Math.min(1, e.total)
      e.balance = balance
      e.startBalance = balance
      e.positions = []
      e.history = []
      e.nextId = 1
      e.toasts = []
      e.finished = false
      e.bar = null
      e.equityHistory = [balance]
      e.lastSample = e.cursor
      activeIdRef.current = id
      activeNameRef.current = name
      setSessionName(name)
      startedRef.current = true
      pushToast(e, 'info', `Session started with ${money(balance)}`)
      rebuildChart()
      sync()
      saveSession(true)
      return id
    },
    [status, rebuildChart, sync, saveSession],
  )

  const restart = React.useCallback(() => {
    saveSession(true) // persist the final state before detaching
    playingRef.current = false
    setPlaying(false)
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
    rafRef.current = null
    const e = engRef.current
    startedRef.current = false
    if (e) {
      e.cursor = 0
      e.balance = 0
      e.startBalance = 0
      e.positions = []
      e.history = []
      e.toasts = []
      e.finished = false
      e.bar = null
      e.equityHistory = []
      e.lastSample = 0
    }
    chartRef.current?.setLines([])
    chartRef.current?.setBars([])
    setSnap(null)
    // the session itself stays in the /session list — only the engine detaches
    activeIdRef.current = null
    activeNameRef.current = null
    setSessionName(null)
  }, [chartRef, saveSession])

  const setTf = React.useCallback(
    (seconds: number) => {
      tfRef.current = seconds
      setTfState(seconds)
      const e = engRef.current
      if (!e || !startedRef.current) return
      e.tf = seconds
      rebuildChart()
      sync()
      saveSession(true)
    },
    [rebuildChart, sync, saveSession],
  )

  const setSpeed = React.useCallback(
    (n: number) => {
      speedRef.current = n
      setSpeedState(n)
      saveSession(true)
    },
    [saveSession],
  )

  const togglePlay = React.useCallback(() => {
    if (playingRef.current) pause()
    else play()
  }, [pause, play])

  /* ----------------------------------------------------------------- orders */
  const openOrder = React.useCallback(
    (args: OpenOrderArgs): { error: string | null } => {
      const e = engRef.current
      if (!e || !startedRef.current) return { error: 'Session not started' }
      if (e.cursor >= e.total) return { error: 'No more data — restart the session' }
      const { side, lots, tp, sl } = args
      if (!Number.isFinite(lots) || lots < MIN_LOTS || lots > MAX_LOTS) {
        return { error: `Lots must be between ${MIN_LOTS} and ${MAX_LOTS}` }
      }
      const bid = currentBid(e)
      const entry = openPrice(side, bid)
      if (tp !== null) {
        if (!Number.isFinite(tp)) return { error: 'Invalid take-profit price' }
        if (side === 'buy' && tp <= entry)
          return { error: 'Take-profit must be above the entry price for a buy' }
        if (side === 'sell' && tp >= entry)
          return { error: 'Take-profit must be below the entry price for a sell' }
      }
      if (sl !== null) {
        if (!Number.isFinite(sl)) return { error: 'Invalid stop-loss price' }
        if (side === 'buy' && sl >= entry)
          return { error: 'Stop-loss must be below the entry price for a buy' }
        if (side === 'sell' && sl <= entry)
          return { error: 'Stop-loss must be above the entry price for a sell' }
      }
      const pos: Position = {
        id: e.nextId++,
        side,
        lots,
        entry,
        tp,
        sl,
        entryTime: e.start + e.cursor - 1,
        entryIndex: e.cursor - 1,
      }
      e.positions = [...e.positions, pos]
      pushToast(
        e,
        'success',
        `${side === 'buy' ? 'Buy' : 'Sell'} ${lots.toFixed(2)} lots @ ${entry.toFixed(2)} opened`,
      )
      sync()
      saveSession(true)
      return { error: null }
    },
    [sync, saveSession],
  )

  const closePosition = React.useCallback(
    (id: number) => {
      const e = engRef.current
      if (!e || !startedRef.current) return
      const pos = e.positions.find((p) => p.id === id)
      if (!pos) return
      const exit = closePrice(pos.side, currentBid(e))
      const pnl = pnlFor(pos.side, pos.lots, pos.entry, exit)
      e.balance += pnl
      e.positions = e.positions.filter((p) => p.id !== id)
      e.history.unshift({
        ...pos,
        exit,
        exitTime: e.start + e.cursor - 1,
        exitIndex: e.cursor - 1,
        pnl,
        reason: 'manual',
      })
      e.equityHistory.push(e.balance)
      pushToast(
        e,
        pnl >= 0 ? 'success' : 'error',
        `Closed ${pos.side.toUpperCase()} ${pos.lots.toFixed(2)} @ ${exit.toFixed(2)} · ${signedMoney(pnl)}`,
      )
      sync()
      saveSession(true)
    },
    [sync, saveSession],
  )

  const closeAll = React.useCallback(() => {
    const e = engRef.current
    if (!e) return
    for (const p of [...e.positions]) closePosition(p.id)
  }, [closePosition])

  /* -------------------------------------------------------------- resume */
  /** Load a persisted session (by id, or the most recent one) into the engine. */
  const resume = React.useCallback(
    (id?: string): boolean => {
      const e = engRef.current
      if (!e || status !== 'ready') return false
      const s = id ? getSession(id) : (activeIdRef.current ? getSession(activeIdRef.current) : null)
      const target = s ?? null
      if (!target) return false
      if (target.cursor > e.total || target.cursor < 1) return false // dataset changed
      if (playingRef.current) {
        playingRef.current = false
        if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
        rafRef.current = null
        setPlaying(false)
      }
      tfRef.current = target.tf
      setTfState(target.tf)
      speedRef.current = target.speed
      setSpeedState(target.speed)
      e.tf = target.tf
      e.cursor = target.cursor
      e.balance = target.balance
      e.startBalance = target.startBalance
      e.positions = target.positions
      e.history = target.history
      e.nextId = target.nextId
      e.equityHistory = target.equityHistory.length > 0 ? target.equityHistory : [target.startBalance]
      e.lastSample = e.cursor
      e.finished = e.cursor >= e.total
      e.bar = null
      e.toasts = []
      activeIdRef.current = target.id
      activeNameRef.current = target.name
      setSessionName(target.name)
      startedRef.current = true
      lastSaveRef.current = performance.now()
      pushToast(
        e,
        'info',
        `${target.name} resumed · ${money(target.balance)} at candle ${target.cursor.toLocaleString('en-US')}`,
      )
      rebuildChart()
      sync()
      return true
    },
    [status, rebuildChart, sync],
  )

  /* ------------------------------------------------------- chart price lines */
  React.useEffect(() => {
    const positions = snap?.positions
    if (!positions) {
      chartRef.current?.setLines([])
      return
    }
    const lines = positions.flatMap((p) => {
      const base = [
        {
          id: `entry-${p.id}`,
          price: p.entry,
          color: '#3b82f6',
          title: `${p.side === 'buy' ? 'BUY' : 'SELL'} ${p.lots.toFixed(2)}`,
          dashed: true,
        },
      ]
      if (p.tp !== null)
        base.push({
          id: `tp-${p.id}`,
          price: p.tp,
          color: '#10b981',
          title: 'TP',
          dashed: false,
        })
      if (p.sl !== null)
        base.push({
          id: `sl-${p.id}`,
          price: p.sl,
          color: '#f43f5e',
          title: 'SL',
          dashed: false,
        })
      return base
    })
    chartRef.current?.setLines(lines)
  }, [snap?.positions, chartRef])

  /* ------------------------------------------------------- toast expiration */
  const toastKey = snap?.toasts.map((t) => t.id).join(',') ?? ''
  React.useEffect(() => {
    if (!toastKey) return
    const timer = window.setTimeout(() => {
      const e = engRef.current
      if (!e || e.toasts.length === 0) return
      e.toasts = e.toasts.slice(1)
      sync()
    }, 4400)
    return () => window.clearTimeout(timer)
  }, [toastKey, sync])

  /* -------------------------------------------- flush the save on page exit */
  React.useEffect(() => {
    const flush = () => saveSession(true)
    const onHidden = () => {
      if (document.visibilityState === 'hidden') saveSession(true)
    }
    window.addEventListener('beforeunload', flush)
    document.addEventListener('visibilitychange', onHidden)
    return () => {
      window.removeEventListener('beforeunload', flush)
      document.removeEventListener('visibilitychange', onHidden)
    }
  }, [saveSession])

  /* ------------------------------------------------------------------- cleanup */
  React.useEffect(
    () => () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
    },
    [],
  )

  const tfDef = TIMEFRAMES.find((t) => t.seconds === tf) ?? TIMEFRAMES[4]

  return {
    status,
    error,
    meta,
    total,
    snap,
    tf,
    tfLabel: tfDef.label,
    playing,
    speed,
    start,
    restart,
    setTf,
    setSpeed,
    play,
    pause,
    togglePlay,
    step,
    seek,
    openOrder,
    closePosition,
    closeAll,
    rebuildChart,
    sessionName,
    resume,
  }
}
