"use client"

/**
 * Start dialog — asks for the starting balance before the chart opens.
 * Built on SpotlightCard + HoverButton from the component kit.
 */

import * as React from 'react'
import { SpotlightCard } from '@/components/ui/spotlight-card'
import { HoverButton } from '@/components/ui/hover-button'
import { cn } from '@/lib/utils'

const PRESETS = [1000, 5000, 10000, 50000]

interface StartDialogProps {
  open: boolean
  loading: boolean
  error: string | null
  onStart: (balance: number) => void
}

export function StartDialog({ open, loading, error, onStart }: StartDialogProps) {
  const [value, setValue] = React.useState('10000')
  const inputRef = React.useRef<HTMLInputElement>(null)

  React.useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 60)
    }
  }, [open])

  if (!open) return null

  const balance = Number(value.replace(/,/g, ''))
  const valid = Number.isFinite(balance) && balance > 0

  const submit = () => {
    if (valid && !loading) onStart(balance)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Start backtest"
      onKeyDown={(e) => {
        if (e.key === 'Escape') e.stopPropagation()
        if (e.key === 'Enter') submit()
      }}
    >
      <SpotlightCard glow="gold" size="lg" className="w-full max-w-md">
        <div className="space-y-5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.25em] text-amber-500">
              Step 1 of 1
            </p>
            <h2 className="mt-1 text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
              Set your starting balance
            </h2>
            <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400">
              The terminal replays the recorded XAUUSD.d 1s candles candle by candle. Your
              balance, equity and floating P&amp;L update live on every timeframe as TP / SL hit.
            </p>
          </div>

          <div>
            <label
              htmlFor="start-balance"
              className="mb-1.5 block text-xs font-medium text-zinc-500 dark:text-zinc-400"
            >
              Starting balance (USD)
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-zinc-400">
                $
              </span>
              <input
                id="start-balance"
                ref={inputRef}
                type="number"
                min="1"
                step="100"
                inputMode="decimal"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                className={cn(
                  'w-full rounded-lg border bg-zinc-100 py-2.5 pl-7 pr-3 text-lg font-semibold tabular-nums text-zinc-900 outline-none transition-colors',
                  'border-zinc-300 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/30',
                  'dark:border-zinc-700 dark:bg-zinc-950/60 dark:text-zinc-50',
                  'dark:focus:border-amber-400 dark:focus:ring-amber-400/20',
                )}
              />
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {PRESETS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setValue(String(p))}
                  className={cn(
                    'rounded-md px-2.5 py-1 text-xs font-medium tabular-nums transition-colors',
                    'bg-zinc-200 text-zinc-600 hover:bg-zinc-300',
                    'dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700',
                    balance === p &&
                      'bg-amber-500 text-white hover:bg-amber-500 dark:bg-amber-500 dark:text-white',
                  )}
                >
                  ${p.toLocaleString('en-US')}
                </button>
              ))}
            </div>
          </div>

          {error ? <p className="text-xs text-red-500">{error}</p> : null}

          <HoverButton onClick={submit} disabled={!valid || loading} className="w-full py-3.5">
            {loading ? 'Loading market data…' : 'Start backtesting'}
          </HoverButton>

          <p className="text-center text-[11px] leading-relaxed text-zinc-400 dark:text-zinc-500">
            Spread 0.25 · 1 lot = 100 oz XAUUSD · simulated fills, no real money
          </p>
        </div>
      </SpotlightCard>
    </div>
  )
}
