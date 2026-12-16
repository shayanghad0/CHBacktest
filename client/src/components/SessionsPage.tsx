"use client"

/**
 * /session — every saved backtest start ("session"), newest first.
 * Open one → /session/{id} (the backtest workspace), or delete it.
 */

import * as React from 'react'
import { ArrowLeft, Play, Trash2 } from 'lucide-react'
import { ThemeToggle } from '@/components/ui/theme-toggle'
import { BadgeDelta } from '@/components/ui/badge-delta'
import { Logo } from '@/components/icons'
import { clearSessions, deleteSession, listSessions } from '@/lib/sessions'
import { navigate } from '@/lib/router'
import { money, fullTime } from '@/lib/format'
import { TIMEFRAMES, type Meta, type SavedSession } from '@/lib/types'
import { cn } from '@/lib/utils'

interface SessionsPageProps {
  meta: Meta | null
  total: number
  theme: 'dark' | 'light'
  onToggleTheme: () => void
}

function tfLabel(seconds: number): string {
  return TIMEFRAMES.find((t) => t.seconds === seconds)?.label ?? `${seconds}s`
}

export function SessionsPage({ meta, total, theme, onToggleTheme }: SessionsPageProps) {
  const [sessions, setSessions] = React.useState<SavedSession[]>(() => listSessions())

  const refresh = () => setSessions(listSessions())

  const remove = (id: string) => {
    deleteSession(id)
    refresh()
  }

  const removeAll = () => {
    clearSessions()
    refresh()
  }

  const iconBtn =
    'flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100'

  return (
    <div className="min-h-screen bg-white text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      {/* header */}
      <header className="sticky top-0 z-20 border-b border-zinc-200 bg-white/90 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/90">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-3 px-4">
          <button type="button" className={iconBtn} onClick={() => navigate('/')} title="Back to start">
            <ArrowLeft className="h-4 w-4" />
          </button>
          <Logo className="h-6 w-6" />
          <div className="flex items-baseline gap-2">
            <h1 className="text-sm font-bold tracking-tight">Sessions</h1>
            <span className="text-[11px] uppercase tracking-wider text-zinc-400">
              backtest starts
            </span>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden text-[11px] tabular-nums text-zinc-400 sm:inline">
              {sessions.length} saved
            </span>
            <ThemeToggle dark={theme === 'dark'} onToggle={onToggleTheme} />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Each session is a backtest start — balance, open positions, TP/SL and history are
            kept automatically. Pick one to continue where you left off.
          </p>
          <div className="flex shrink-0 gap-2">
            {sessions.length > 0 ? (
              <button
                type="button"
                onClick={removeAll}
                className="rounded-lg border border-zinc-200 px-3 py-2 text-xs font-medium text-zinc-500 transition-colors hover:border-red-400 hover:text-red-500 dark:border-zinc-800 dark:text-zinc-400"
              >
                Delete all
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => navigate('/')}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm shadow-emerald-600/25 transition-colors hover:bg-emerald-500"
            >
              + New backtest
            </button>
          </div>
        </div>

        {sessions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-300 px-6 py-16 text-center dark:border-zinc-800">
            <p className="text-sm font-semibold text-zinc-600 dark:text-zinc-300">
              No sessions yet
            </p>
            <p className="mt-1 text-xs text-zinc-400 dark:text-zinc-500">
              Start a backtest and it will be saved here automatically.
            </p>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="mt-4 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white shadow-sm shadow-emerald-600/25 transition-colors hover:bg-emerald-500"
            >
              Start Backtesting
            </button>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {sessions.map((s) => {
              const net = s.balance - s.startBalance
              const pctProgress = total > 0 ? Math.min(1, s.cursor / total) : 0
              const wins = s.history.filter((h) => h.pnl >= 0).length
              const losses = s.history.length - wins
              return (
                <li
                  key={s.id}
                  className="group rounded-xl border border-zinc-200 bg-white p-4 transition-shadow hover:shadow-md dark:border-zinc-800 dark:bg-zinc-900/60"
                >
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                    {/* identity */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-bold">{s.name}</span>
                        <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">
                          {tfLabel(s.tf)}
                        </span>
                        {s.positions.length > 0 ? (
                          <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-bold text-sky-600 dark:text-sky-400">
                            {s.positions.length} open
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 truncate text-[11px] tabular-nums text-zinc-400 dark:text-zinc-500">
                        {fullTime(Math.floor(s.savedAt / 1000))} · {s.symbol} · candle{' '}
                        {s.cursor.toLocaleString('en-US')}
                        {total > 0 ? ` / ${total.toLocaleString('en-US')}` : ''}
                      </p>
                      {/* progress */}
                      <div className="mt-2 h-1 w-full max-w-56 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                        <div
                          className="h-full rounded-full bg-emerald-500 transition-all"
                          style={{ width: `${(pctProgress * 100).toFixed(1)}%` }}
                        />
                      </div>
                    </div>

                    {/* numbers */}
                    <div className="grid grid-cols-3 gap-x-5 text-right text-[11px] tabular-nums">
                      <div>
                        <div className="text-zinc-400 dark:text-zinc-500">Balance</div>
                        <div className="text-sm font-bold text-zinc-700 dark:text-zinc-200">
                          {money(s.balance)}
                        </div>
                      </div>
                      <div>
                        <div className="text-zinc-400 dark:text-zinc-500">Net</div>
                        <div className="flex justify-end">
                          <BadgeDelta
                            variant="solid"
                            deltaType={net > 0 ? 'increase' : net < 0 ? 'decrease' : 'neutral'}
                            iconStyle="line"
                            value={`${net >= 0 ? '+' : ''}${net.toFixed(2)}`}
                          />
                        </div>
                      </div>
                      <div>
                        <div className="text-zinc-400 dark:text-zinc-500">Trades</div>
                        <div className="text-sm font-bold text-zinc-700 dark:text-zinc-200">
                          {s.history.length}
                          <span className="ml-1 text-[10px] font-medium text-zinc-400">
                            {wins}W/{losses}L
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* actions */}
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => navigate(`/session/${encodeURIComponent(s.id)}`)}
                        className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm shadow-emerald-600/25 transition-colors hover:bg-emerald-500"
                      >
                        <Play className="h-3.5 w-3.5" fill="currentColor" strokeWidth={0} />
                        Open
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${s.name}`}
                        onClick={() => remove(s.id)}
                        className={cn(iconBtn, 'text-zinc-400 hover:!bg-red-500/10 hover:!text-red-500')}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        )}

        <p className="mt-6 text-center text-[11px] text-zinc-400 dark:text-zinc-600">
          Sessions are stored in this browser (localStorage) · {meta?.symbol ?? 'XAUUSD.d'} ·{' '}
          {meta?.candle_count.toLocaleString('en-US')} candles
        </p>
      </main>
    </div>
  )
}

export default SessionsPage
