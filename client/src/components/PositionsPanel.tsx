"use client"

/** Open positions list with live floating P&L, TP/SL levels and manual close. */

import { X } from 'lucide-react'
import { BadgeDelta } from '@/components/ui/badge-delta'
import { SideBadge } from '@/components/icons'
import type { BacktestApi } from '@/hooks/useBacktest'
import { floatingPnl } from '@/lib/engine'
import { money, price as fmtPrice, clockTime } from '@/lib/format'
import { cn } from '@/lib/utils'

export function PositionsPanel({ bt }: { bt: BacktestApi }) {
  const snap = bt.snap
  if (!snap) return null

  const bid = snap.currentPrice
  const positions = snap.positions

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          Open positions
          <span className="ml-1.5 rounded bg-zinc-200 px-1.5 py-0.5 text-[10px] tabular-nums text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
            {positions.length}
          </span>
        </h3>
        {positions.length > 0 ? (
          <button
            type="button"
            onClick={bt.closeAll}
            className="rounded-md px-2 py-1 text-[11px] font-medium text-zinc-400 transition-colors hover:bg-red-500/10 hover:text-red-500 dark:text-zinc-500"
          >
            Close all
          </button>
        ) : null}
      </div>

      {positions.length === 0 ? (
        <div className="rounded-lg border border-dashed border-zinc-200 px-4 py-8 text-center text-xs text-zinc-400 dark:border-zinc-800 dark:text-zinc-500">
          No open positions.
          <br />
          Set your TP / SL and hit <span className="font-semibold">Buy</span> or{' '}
          <span className="font-semibold">Sell</span>.
        </div>
      ) : (
        <ul className="space-y-2">
          {positions.map((p) => {
            const pnl = floatingPnl(p, bid)
            const up = pnl >= 0
            return (
              <li
                key={p.id}
                className="rounded-lg border border-zinc-200 bg-white p-2.5 dark:border-zinc-800 dark:bg-zinc-900/60"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={cn(
                      'flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide',
                      p.side === 'buy' ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500 dark:text-red-400',
                    )}
                  >
                    <SideBadge side={p.side} />
                    {p.side} {p.lots.toFixed(2)}
                  </span>
                  <button
                    type="button"
                    aria-label={`Close ${p.side} ${p.lots} order`}
                    onClick={() => bt.closePosition(p.id)}
                    className="flex h-6 w-6 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-red-500/10 hover:text-red-500"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="mt-2 grid grid-cols-3 gap-1 text-[11px] tabular-nums">
                  <div>
                    <div className="text-zinc-400 dark:text-zinc-500">Entry</div>
                    <div className="font-semibold text-zinc-700 dark:text-zinc-200">
                      {fmtPrice(p.entry)}
                    </div>
                  </div>
                  <div>
                    <div className="text-zinc-400 dark:text-zinc-500">
                      {p.side === 'buy' ? 'Bid' : 'Ask'}
                    </div>
                    <div className="font-semibold text-zinc-700 dark:text-zinc-200">
                      {fmtPrice(p.side === 'buy' ? bid : bid + 0.25)}
                    </div>
                  </div>
                  <div>
                    <div className="text-zinc-400 dark:text-zinc-500">Open</div>
                    <div className="font-semibold text-zinc-700 dark:text-zinc-200">
                      {clockTime(p.entryTime)}
                    </div>
                  </div>
                </div>

                <div className="mt-2 flex items-center justify-between gap-2">
                  <div className="flex gap-2 text-[11px] tabular-nums">
                    <span className="text-emerald-600 dark:text-emerald-400">
                      TP {p.tp !== null ? fmtPrice(p.tp) : '—'}
                    </span>
                    <span className="text-red-500 dark:text-red-400">
                      SL {p.sl !== null ? fmtPrice(p.sl) : '—'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        'text-sm font-bold tabular-nums',
                        up ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500 dark:text-red-400',
                      )}
                    >
                      {money(pnl)}
                    </span>
                    <BadgeDelta
                      variant="solid"
                      deltaType={up ? 'increase' : 'decrease'}
                      iconStyle="line"
                      value={`${up ? '+' : ''}${pnl.toFixed(2)}`}
                    />
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

export default PositionsPanel
