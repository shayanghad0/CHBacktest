"use client"

import { useState } from 'react'
import { BackgroundPaths } from '@/components/ui/background-paths'
import { ThemeToggle } from '@/components/ui/theme-toggle'
import { StartDialog } from '@/components/StartDialog'
import { Logo } from '@/components/icons'
import type { Meta } from '@/lib/types'

interface LandingProps {
  meta: Meta | null
  status: 'loading' | 'ready' | 'error'
  error: string | null
  theme: 'dark' | 'light'
  onToggleTheme: () => void
  onStart: (balance: number) => void
  /** → /session (all saved backtest starts) */
  onSessions: () => void
}

export function Landing({
  meta,
  status,
  error,
  theme,
  onToggleTheme,
  onStart,
  onSessions,
}: LandingProps) {
  const [dialogOpen, setDialogOpen] = useState(false)
  const loading = status === 'loading'

  const footer =
    status === 'error' ? (
      <p className="mx-auto max-w-xl rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2 text-sm text-red-600 dark:text-red-400">
        Failed to load the dataset: {error}
      </p>
    ) : (
      <p className="text-sm text-zinc-500 dark:text-zinc-400">
        {meta ? (
          <>
            <span className="font-medium text-zinc-700 dark:text-zinc-200">{meta.symbol}</span>
            {' · '}
            {meta.timeframe} OHLCV · {meta.candle_count.toLocaleString('en-US')} candles ·{' '}
            {meta.tick_count.toLocaleString('en-US')} ticks ·{' '}
            {loading ? 'loading json.gz…' : 'ready'}
          </>
        ) : (
          'loading dataset…'
        )}
      </p>
    )

  return (
    <div className="relative min-h-screen">
      <header className="absolute inset-x-0 top-0 z-30 flex items-center justify-between px-5 py-4">
        <div className="flex items-center gap-2.5">
          <Logo />
          <span className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            XAUUSD.d <span className="font-normal text-zinc-400">Backtest Terminal</span>
          </span>
        </div>
        <ThemeToggle dark={theme === 'dark'} onToggle={onToggleTheme} />
      </header>

      <BackgroundPaths
        title="XAUUSD Backtest"
        ctaLabel={loading ? 'Loading data…' : error ? 'Dataset error' : 'Start Backtesting'}
        onCta={() => {
          if (!loading && !error) setDialogOpen(true)
        }}
        secondaryCtaLabel="Sessions"
        onSecondaryCta={onSessions}
        footer={footer}
      />

      <footer className="absolute inset-x-0 bottom-0 z-20 flex items-center justify-center gap-4 px-5 py-3 text-[11px] text-zinc-400 dark:text-zinc-600">
        <span>TradingView-style chart</span>
        <span aria-hidden>·</span>
        <span>FX-Replay-style orders &amp; replay</span>
        <span aria-hidden>·</span>
        <span>11 timeframes · TP / SL · live balance</span>
      </footer>

      <StartDialog
        open={dialogOpen}
        loading={loading}
        error={status === 'error' ? error : null}
        onStart={onStart}
      />
    </div>
  )
}
