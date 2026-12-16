"use client"

/**
 * Workspace — the terminal: header, TradingView-style chart with toasts,
 * and the side panel (stats + expandable tabs + trade / positions / history).
 */

import * as React from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { StatCard, StatCardGroup } from '@/components/ui/stat-card'
import { ExpandableTabs } from '@/components/ui/expandable-tabs'
import { History as HistoryIcon, Wallet } from 'lucide-react'
import { TradingChart, type ChartHandle } from '@/components/chart/TradingChart'
import { Header } from '@/components/Header'
import { TradePanel } from '@/components/TradePanel'
import { PositionsPanel } from '@/components/PositionsPanel'
import { HistoryPanel } from '@/components/HistoryPanel'
import { CandleIcon } from '@/components/tab-icons'
import type { BacktestApi } from '@/hooks/useBacktest'
import type { Toast } from '@/lib/types'
import { money } from '@/lib/format'
import { navigate } from '@/lib/router'
import { cn } from '@/lib/utils'

interface WorkspaceProps {
  sessionId: string
  bt: BacktestApi
  chartRef: React.RefObject<ChartHandle | null>
  theme: 'dark' | 'light'
  onToggleTheme: () => void
  onRestart: () => void
  /** → /session (the list of all backtest starts) */
  onSessions: () => void
}

type TabId = 'trade' | 'positions' | 'history'

function Toasts({ toasts }: { toasts: Toast[] }) {
  return (
    <div className="pointer-events-none absolute bottom-3 right-3 z-20 flex w-[19rem] flex-col gap-2">
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, x: 48 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 48 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className={cn(
              'rounded-lg border-l-4 bg-white/95 px-3 py-2 text-xs font-medium leading-snug shadow-lg backdrop-blur dark:bg-zinc-900/95',
              'text-zinc-700 dark:text-zinc-200',
              t.kind === 'success' && 'border-emerald-500',
              t.kind === 'error' && 'border-red-500',
              t.kind === 'info' && 'border-sky-500',
            )}
          >
            {t.text}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}

export function Workspace({
  sessionId,
  bt,
  chartRef,
  theme,
  onToggleTheme,
  onRestart,
  onSessions,
}: WorkspaceProps) {
  const snap = bt.snap
  const meta = bt.meta
  const [tab, setTab] = React.useState<TabId>('trade')
  const [sidebarOpen, setSidebarOpen] = React.useState(true)

  // Load this session's saved state into the engine as soon as data is ready.
  React.useEffect(() => {
    if (bt.status !== 'ready') return
    if (!bt.resume(sessionId)) navigate('/session') // deleted or invalid → the list
  }, [bt.status, bt.resume, sessionId])

  // Leaving the workspace: stop the replay and flush the session to storage.
  // `pause` is a stable useCallback, so capturing it once is safe (a [bt] dep
  // would re-run this on every render and pause playback mid-replay).
  const pause = bt.pause
  React.useEffect(() => () => pause(), [])

  // Keyboard transport: space = play/pause, → = single step.
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA'))
        return
      if (e.code === 'Space') {
        e.preventDefault()
        bt.togglePlay()
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        bt.step(1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [bt])

  if (!snap || !meta) {
    return (
      <div className="flex h-screen items-center justify-center text-sm text-zinc-400">
        Loading session…
      </div>
    )
  }

  const trades = snap.wins + snap.losses
  const startBalancePct =
    snap.startBalance > 0 ? (snap.equity - snap.startBalance) / snap.startBalance : 0

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-white text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <Header
        bt={bt}
        theme={theme}
        onToggleTheme={onToggleTheme}
        onRestart={onRestart}
        onSessions={onSessions}
        sidebarOpen={sidebarOpen}
        onToggleSidebar={() => setSidebarOpen((v) => !v)}
      />

      <div className="flex min-h-0 flex-1">
        {/* chart */}
        <main className="relative min-w-0 flex-1">
          <TradingChart
            ref={chartRef}
            symbol={meta.symbol}
            digits={meta.digits}
            tfLabel={bt.tfLabel}
            secondsVisible={bt.tf < 60}
            theme={theme}
            sessionId={sessionId}
          />
          <Toasts toasts={snap.toasts} />
          {snap.finished && snap.positions.length === 0 ? (
            <div className="pointer-events-none absolute left-1/2 top-3 z-10 -translate-x-1/2 rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-amber-600 backdrop-blur dark:text-amber-400">
              End of data — press restart to trade another session
            </div>
          ) : null}
        </main>

        {/* side panel */}
        {sidebarOpen ? (
          <aside className="flex w-[23rem] shrink-0 flex-col border-l border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950">
            {/* account stats */}
            <div className="border-b border-zinc-200 p-3 dark:border-zinc-800">
              <StatCardGroup>
                <StatCard
                  label="Equity"
                  value={snap.equity}
                  format="currency"
                  delta={{
                    value: startBalancePct,
                    label: 'vs start',
                  }}
                  trend={snap.equityHistory.slice(-60)}
                  goodDirection="up"
                />
                <StatCard
                  label="Floating P&L"
                  value={snap.floating}
                  format="currency"
                  delta={
                    snap.positions.length > 0
                      ? { value: snap.floating, format: 'currency', label: 'open' }
                      : undefined
                  }
                  goodDirection="up"
                  hint={`${snap.positions.length} open position${snap.positions.length === 1 ? '' : 's'}`}
                />
                <StatCard
                  label="Net profit"
                  value={snap.netPnl}
                  format="currency"
                  delta={
                    snap.netPnl !== 0
                      ? { value: snap.netPnl, format: 'currency', label: 'total' }
                      : undefined
                  }
                  goodDirection="up"
                  hint={`start ${money(snap.startBalance)}`}
                />
                <StatCard
                  label="Win rate"
                  value={trades > 0 ? snap.wins / trades : null}
                  format="percent"
                  goodDirection="up"
                  hint={`${snap.wins}W / ${snap.losses}L · ${trades} trade${trades === 1 ? '' : 's'}`}
                />
              </StatCardGroup>
            </div>

            {/* tabs */}
            <div className="px-3 py-2.5">
              <ExpandableTabs
                activeId={tab}
                onChange={(id) => setTab(id as TabId)}
                className="w-full"
                tabs={[
                  {
                    id: 'trade',
                    label: 'Trade',
                    icon: <CandleIcon className="h-4 w-4" />,
                  },
                  {
                    id: 'positions',
                    label: 'Positions',
                    icon: <Wallet className="h-4 w-4" />,
                    badge: snap.positions.length,
                    separator: true,
                  },
                  {
                    id: 'history',
                    label: 'History',
                    icon: <HistoryIcon className="h-4 w-4" />,
                    badge: snap.history.length,
                  },
                ]}
              />
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
              {tab === 'trade' ? <TradePanel bt={bt} onOpened={() => setTab('positions')} /> : null}
              {tab === 'positions' ? <PositionsPanel bt={bt} /> : null}
              {tab === 'history' ? <HistoryPanel bt={bt} /> : null}
            </div>
          </aside>
        ) : null}
      </div>

      {/* status bar */}
      <footer className="flex h-6 shrink-0 items-center justify-between gap-4 overflow-hidden border-t border-zinc-200 bg-white px-3 text-[10px] text-zinc-400 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-500">
        <div className="flex shrink-0 gap-3">
          <span className="font-medium text-zinc-500 dark:text-zinc-400">
            {bt.sessionName ?? 'session'}
          </span>
          <span>XAUUSD.d_1s.json.gz</span>
          <span className="hidden sm:inline">
            {meta.candle_count.toLocaleString('en-US')} candles ·{' '}
            {meta.tick_count.toLocaleString('en-US')} ticks
          </span>
          <span>spread 0.25</span>
          <span className="hidden md:inline">1 lot = 100 oz</span>
        </div>
        <div className="flex shrink-0 gap-3">
          <span className="hidden md:inline">space = play/pause · → = step</span>
          <span>simulated account — not financial advice</span>
        </div>
      </footer>
    </div>
  )
}

export default Workspace
