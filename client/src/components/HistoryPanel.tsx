"use client"

/** Closed-trade history with reason tags (TP / SL / manual) and running totals. */

import { BadgeDelta } from '@/components/ui/badge-delta'
import { SideBadge } from '@/components/icons'
import type { BacktestApi } from '@/hooks/useBacktest'
import { money, price as fmtPrice, clockTime, fullTime } from '@/lib/format'
import { cn } from '@/lib/utils'

const REASON_TAG: Record<'tp' | 'sl' | 'manual', { label: string; cls: string }> = {
  tp: {
    label: 'TP',
    cls: 'bg-emerald-500/15 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400',
  },
  sl: { label: 'SL', cls: 'bg-red-500/15 text-red-500 dark:text-red-400' },
  manual: {
    label: 'CLOSED',
    cls: 'bg-zinc-500/15 text-zinc-500 dark:text-zinc-400',
  },
}

export function HistoryPanel({ bt }: { bt: BacktestApi }) {
  const snap = bt.snap
  if (!snap) return null

  const history = snap.history
  const net = history.reduce((sum, h) => sum + h.pnl, 0)

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          Trade history
          <span className="ml-1.5 rounded bg-zinc-200 px-1.5 py-0.5 text-[10px] tabular-nums text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
            {history.length}
          </span>
        </h3>
        {history.length > 0 ? (
          <BadgeDelta
            variant="solid"
            deltaType={net >= 0 ? 'increase' : 'decrease'}
            iconStyle="line"
            value={`${net >= 0 ? '+' : ''}${money(net)}`}
          />
        ) : null}
      </div>

      {history.length === 0 ? (
        <div className="rounded-lg border border-dashed border-zinc-200 px-4 py-8 text-center text-xs text-zinc-400 dark:border-zinc-800 dark:text-zinc-500">
          No closed trades yet.
          <br />
          Positions close automatically when price touches TP or SL.
        </div>
      ) : (
        <ul className="space-y-1.5">
          {history.map((h) => {
            const up = h.pnl >= 0
            const tag = REASON_TAG[h.reason]
            return (
              <li
                key={`${h.id}-${h.exitIndex}`}
                className="rounded-lg border border-zinc-200 bg-white p-2.5 dark:border-zinc-800 dark:bg-zinc-900/60"
                title={fullTime(h.exitTime)}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={cn(
                      'flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide',
                      h.side === 'buy' ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500 dark:text-red-400',
                    )}
                  >
                    <SideBadge side={h.side} />
                    {h.side} {h.lots.toFixed(2)}
                  </span>
                  <span
                    className={cn(
                      'rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wide',
                      tag.cls,
                    )}
                  >
                    {tag.label}
                  </span>
                </div>

                <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] tabular-nums">
                  <span className="text-zinc-500 dark:text-zinc-400">
                    {fmtPrice(h.entry)} <span className="text-zinc-300 dark:text-zinc-600">→</span>{' '}
                    <span className="font-semibold text-zinc-700 dark:text-zinc-200">
                      {fmtPrice(h.exit)}
                    </span>
                  </span>
                  <span className="text-zinc-400 dark:text-zinc-500">{clockTime(h.exitTime)}</span>
                </div>

                <div className="mt-1.5 flex items-center justify-end gap-2">
                  <BadgeDelta
                    variant="outline"
                    deltaType={up ? 'increase' : 'decrease'}
                    iconStyle="filled"
                    value={`${up ? '+' : ''}${h.pnl.toFixed(2)}`}
                  />
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

export default HistoryPanel
