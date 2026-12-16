"use client"

/** Terminal header: symbol + live price + account chips, then timeframe & replay transport. */

import * as React from 'react'
import { Pause, Play, RotateCcw, SkipForward, PanelRight, List } from 'lucide-react'
import { ThemeToggle } from '@/components/ui/theme-toggle'
import { Logo } from '@/components/icons'
import { TIMEFRAMES } from '@/lib/types'
import { SPEEDS, type BacktestApi } from '@/hooks/useBacktest'
import { clockTime, money, price as fmtPrice, signedMoney } from '@/lib/format'
import { cn } from '@/lib/utils'

interface HeaderProps {
  bt: BacktestApi
  theme: 'dark' | 'light'
  onToggleTheme: () => void
  onRestart: () => void
  /** → /session (all saved backtest starts) */
  onSessions: () => void
  sidebarOpen: boolean
  onToggleSidebar: () => void
}

export function Header({
  bt,
  theme,
  onToggleTheme,
  onRestart,
  onSessions,
  sidebarOpen,
  onToggleSidebar,
}: HeaderProps) {
  const snap = bt.snap
  const meta = bt.meta
  const prevPriceRef = React.useRef<number>(NaN)

  React.useEffect(() => {
    if (snap) prevPriceRef.current = snap.currentPrice
  }, [snap?.currentPrice])

  const priceUp = snap
    ? !Number.isFinite(prevPriceRef.current) || snap.currentPrice >= prevPriceRef.current
    : true

  const iconBtn =
    'flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100'

  return (
    <header className="shrink-0 border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
      {/* row 1 — identity + account */}
      <div className="flex h-12 items-center gap-3 px-3">
        <Logo className="h-6 w-6 shrink-0" />
        <div className="flex shrink-0 items-baseline gap-2">
          <span className="text-sm font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            {meta?.symbol ?? 'XAUUSD.d'}
          </span>
          <span className="hidden text-[10px] uppercase tracking-wider text-zinc-400 sm:inline">
            Gold · 1s replay
          </span>
          {bt.sessionName ? (
            <span
              className="hidden max-w-40 truncate rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-500 dark:bg-zinc-900 dark:text-zinc-400 lg:inline"
              title={bt.sessionName}
            >
              {bt.sessionName}
            </span>
          ) : null}
        </div>

        {snap ? (
          <>
            <div className="flex shrink-0 items-baseline gap-1.5 rounded-md bg-zinc-100 px-2 py-1 dark:bg-zinc-900">
              <span
                className={cn(
                  'text-base font-bold tabular-nums leading-none',
                  priceUp ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500',
                )}
              >
                {fmtPrice(snap.currentPrice)}
              </span>
              <span className="text-[9px] font-semibold uppercase tracking-wider text-zinc-400">
                bid
              </span>
            </div>

            <div className="ml-auto flex shrink-0 items-center gap-3">
              <div className="hidden items-baseline gap-1.5 md:flex">
                <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-400">
                  Balance
                </span>
                <span className="text-sm font-bold tabular-nums text-amber-500">
                  {money(snap.balance)}
                </span>
              </div>
              <div className="hidden items-baseline gap-1.5 lg:flex">
                <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-400">
                  Equity
                </span>
                <span className="text-sm font-bold tabular-nums text-zinc-700 dark:text-zinc-200">
                  {money(snap.equity)}
                </span>
              </div>
              <span
                className={cn(
                  'rounded-md px-2 py-1 text-xs font-bold tabular-nums',
                  snap.netPnl >= 0
                    ? 'bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400'
                    : 'bg-red-500/10 text-red-500 dark:text-red-400',
                )}
                title="Net profit / loss (equity − starting balance)"
              >
                {signedMoney(snap.netPnl)}
              </span>

              <ThemeToggle dark={theme === 'dark'} onToggle={onToggleTheme} />
              <button
                type="button"
                className={iconBtn}
                onClick={onSessions}
                title="All sessions (backtest starts)"
              >
                <List className="h-4 w-4" />
              </button>
              <button type="button" className={iconBtn} onClick={onRestart} title="New session">
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                type="button"
                className={cn(iconBtn, sidebarOpen && 'bg-zinc-100 dark:bg-zinc-900')}
                onClick={onToggleSidebar}
                title="Toggle side panel"
                aria-pressed={sidebarOpen}
              >
                <PanelRight className="h-4 w-4" />
              </button>
            </div>
          </>
        ) : (
          <span className="ml-auto text-xs text-zinc-400">preparing session…</span>
        )}
      </div>

      {/* row 2 — timeframes + replay transport */}
      <div className="flex h-10 items-center gap-2 overflow-x-auto px-3">
        <div className="flex shrink-0 items-center gap-0.5" role="tablist" aria-label="Timeframe">
          {TIMEFRAMES.map((t) => (
            <button
              key={t.label}
              type="button"
              role="tab"
              aria-selected={bt.tf === t.seconds}
              onClick={() => bt.setTf(t.seconds)}
              className={cn(
                'rounded px-2 py-1 text-[11px] font-bold transition-colors',
                bt.tf === t.seconds
                  ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-600/30'
                  : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100',
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="h-5 w-px shrink-0 bg-zinc-200 dark:bg-zinc-800" aria-hidden />

        <button
          type="button"
          className={cn(iconBtn, 'shrink-0')}
          onClick={() => bt.step(1)}
          disabled={!snap || bt.playing}
          title="Step one candle (→)"
        >
          <SkipForward className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={bt.togglePlay}
          disabled={!snap}
          title="Play / pause (space)"
          className={cn(
            'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white transition-all disabled:opacity-40',
            bt.playing
              ? 'bg-amber-500 hover:bg-amber-400'
              : 'bg-emerald-600 hover:bg-emerald-500 hover:shadow-md hover:shadow-emerald-600/30',
          )}
        >
          {bt.playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="ml-0.5 h-3.5 w-3.5" />}
        </button>

        <select
          value={bt.speed}
          onChange={(e) => bt.setSpeed(Number(e.target.value))}
          disabled={!snap}
          title="Replay speed (candles per second)"
          aria-label="Replay speed"
          className="shrink-0 rounded-md border border-zinc-200 bg-zinc-50 px-1.5 py-1 text-[11px] font-semibold tabular-nums text-zinc-600 outline-none transition-colors hover:border-zinc-300 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
        >
          {SPEEDS.map((s) => (
            <option key={s} value={s}>
              {s}x
            </option>
          ))}
        </select>

        <input
          type="range"
          className="ff-slider min-w-24 flex-1"
          min={1}
          max={Math.max(bt.total, 2)}
          step={1}
          value={snap?.cursor ?? 1}
          disabled={!snap || bt.playing}
          onChange={(e) => bt.seek(Number(e.target.value))}
          aria-label="Replay position"
          title="Drag forward to skip ahead (forward only)"
        />

        {snap?.finished ? (
          <span className="shrink-0 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
            end of data
          </span>
        ) : null}

        <span className="shrink-0 text-[11px] tabular-nums text-zinc-400 dark:text-zinc-500">
          {snap ? clockTime(meta ? meta.start + snap.cursor - 1 : 0) : '--:--:--'} ·{' '}
          {snap ? snap.cursor.toLocaleString('en-US') : '0'}/
          {bt.total.toLocaleString('en-US')}
        </span>
      </div>
    </header>
  )
}

export default Header
