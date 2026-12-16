"use client"

/**
 * Order ticket — the FX-Replay-style trade panel: side toggle, volume,
 * optional TP/SL with quick presets, risk/reward preview and execution.
 */

import * as React from 'react'
import { ArrowDownRight, ArrowUpRight, Minus, Plus, X } from 'lucide-react'
import type { BacktestApi } from '@/hooks/useBacktest'
import { MIN_LOTS, MAX_LOTS, SPREAD, moneyDistance, openPrice } from '@/lib/engine'
import { money } from '@/lib/format'
import { cn } from '@/lib/utils'

const TP_PRESETS = [1, 2, 5, 10]
const SL_PRESETS = [1, 2, 5, 10]
const LOT_PRESETS = [0.01, 0.1, 0.5, 1]

function Field({
  label,
  hint,
  children,
}: {
  label: string
  hint?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          {label}
        </span>
        {hint ? (
          <span className="text-[11px] tabular-nums text-zinc-400 dark:text-zinc-500">{hint}</span>
        ) : null}
      </div>
      {children}
    </div>
  )
}

const inputCls = cn(
  'w-full rounded-lg border px-3 py-2 text-sm font-medium tabular-nums outline-none transition-colors',
  'border-zinc-200 bg-zinc-50 text-zinc-900 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20',
  'dark:border-zinc-700 dark:bg-zinc-950/60 dark:text-zinc-100 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20',
)

const chipCls = cn(
  'rounded px-1.5 py-0.5 text-[11px] font-medium tabular-nums transition-colors',
  'bg-zinc-100 text-zinc-600 hover:bg-zinc-200',
  'dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700',
)

export function TradePanel({
  bt,
  onOpened,
}: {
  bt: BacktestApi
  /** Called after a successful fill so the workspace can jump to the Positions tab. */
  onOpened?: () => void
}) {
  const snap = bt.snap
  const [side, setSide] = React.useState<'buy' | 'sell'>('buy')
  const [lotsStr, setLotsStr] = React.useState('0.10')
  const [tpStr, setTpStr] = React.useState('')
  const [slStr, setSlStr] = React.useState('')
  const [error, setError] = React.useState<string | null>(null)

  if (!snap) return null

  const bid = snap.currentPrice
  const ask = bid + SPREAD
  const ref = side === 'buy' ? ask : bid
  const lots = Number(lotsStr)
  const entry = openPrice(side, bid)
  const tp = tpStr.trim() === '' ? null : Number(tpStr)
  const sl = slStr.trim() === '' ? null : Number(slStr)

  const change = (fn: () => void) => {
    setError(null)
    fn()
  }

  const stepLots = (dir: number) => {
    change(() => {
      const next = Math.min(MAX_LOTS, Math.max(MIN_LOTS, (Number.isFinite(lots) ? lots : 0.1) + dir * 0.01))
      setLotsStr(next.toFixed(2))
    })
  }

  const submit = () => {
    if (!snap || snap.finished) return
    const res = bt.openOrder({ side, lots, tp, sl })
    if (res.error) {
      setError(res.error)
    } else {
      setError(null)
      onOpened?.()
    }
  }

  const reward = tp !== null && Number.isFinite(tp) ? moneyDistance(lots, entry, tp) : null
  const risk = sl !== null && Number.isFinite(sl) ? moneyDistance(lots, entry, sl) : null
  const rr = reward !== null && risk !== null && risk > 0 ? reward / risk : null

  return (
    <div className="space-y-3.5">
      {/* side toggle */}
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Order side">
        <button
          type="button"
          role="radio"
          aria-checked={side === 'sell'}
          onClick={() => change(() => setSide('sell'))}
          className={cn(
            'flex items-center justify-center gap-1.5 rounded-lg border py-2.5 text-sm font-bold transition-all',
            side === 'sell'
              ? 'border-red-500 bg-red-500 text-white shadow-md shadow-red-500/25'
              : 'border-zinc-200 bg-zinc-50 text-zinc-500 hover:border-red-400 hover:text-red-500 dark:border-zinc-700 dark:bg-zinc-950/60 dark:text-zinc-400 dark:hover:border-red-500 dark:hover:text-red-400',
          )}
        >
          <ArrowDownRight className="h-4 w-4" strokeWidth={2.5} />
          Sell {bid.toFixed(2)}
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={side === 'buy'}
          onClick={() => change(() => setSide('buy'))}
          className={cn(
            'flex items-center justify-center gap-1.5 rounded-lg border py-2.5 text-sm font-bold transition-all',
            side === 'buy'
              ? 'border-emerald-500 bg-emerald-600 text-white shadow-md shadow-emerald-500/25'
              : 'border-zinc-200 bg-zinc-50 text-zinc-500 hover:border-emerald-400 hover:text-emerald-600 dark:border-zinc-700 dark:bg-zinc-950/60 dark:text-zinc-400 dark:hover:border-emerald-500 dark:hover:text-emerald-400',
          )}
        >
          <ArrowUpRight className="h-4 w-4" strokeWidth={2.5} />
          Buy {ask.toFixed(2)}
        </button>
      </div>

      {/* volume */}
      <Field label="Volume (lots)" hint={`min ${MIN_LOTS} · max ${MAX_LOTS}`}>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Decrease volume"
            onClick={() => stepLots(-1)}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-200 text-zinc-500 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <input
            type="number"
            min={MIN_LOTS}
            max={MAX_LOTS}
            step={0.01}
            value={lotsStr}
            onChange={(e) => change(() => setLotsStr(e.target.value))}
            className={cn(inputCls, 'text-center')}
            aria-label="Lots"
          />
          <button
            type="button"
            aria-label="Increase volume"
            onClick={() => stepLots(1)}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-200 text-zinc-500 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="mt-1.5 flex gap-1.5">
          {LOT_PRESETS.map((p) => (
            <button key={p} type="button" onClick={() => change(() => setLotsStr(p.toFixed(2)))} className={chipCls}>
              {p.toFixed(2)}
            </button>
          ))}
        </div>
      </Field>

      {/* take profit */}
      <Field label="Take profit" hint={tp !== null && Number.isFinite(tp) ? `+${money(reward ?? 0)} if hit` : 'optional'}>
        <div className="flex items-center gap-1.5">
          <input
            type="number"
            step={0.01}
            placeholder="—"
            value={tpStr}
            onChange={(e) => change(() => setTpStr(e.target.value))}
            className={inputCls}
            aria-label="Take profit price"
          />
          {tpStr ? (
            <button
              type="button"
              aria-label="Clear take profit"
              onClick={() => change(() => setTpStr(''))}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-200 text-zinc-400 transition-colors hover:text-zinc-700 dark:border-zinc-700 dark:hover:text-zinc-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
        <div className="mt-1.5 flex gap-1.5">
          {TP_PRESETS.map((d) => (
            <button
              key={d}
              type="button"
              className={chipCls}
              onClick={() => change(() => setTpStr((side === 'buy' ? ref + d : ref - d).toFixed(2)))}
            >
              {side === 'buy' ? '+' : '−'}${d}
            </button>
          ))}
        </div>
      </Field>

      {/* stop loss */}
      <Field label="Stop loss" hint={sl !== null && Number.isFinite(sl) ? `−${money(risk ?? 0)} if hit` : 'optional'}>
        <div className="flex items-center gap-1.5">
          <input
            type="number"
            step={0.01}
            placeholder="—"
            value={slStr}
            onChange={(e) => change(() => setSlStr(e.target.value))}
            className={inputCls}
            aria-label="Stop loss price"
          />
          {slStr ? (
            <button
              type="button"
              aria-label="Clear stop loss"
              onClick={() => change(() => setSlStr(''))}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-200 text-zinc-400 transition-colors hover:text-zinc-700 dark:border-zinc-700 dark:hover:text-zinc-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
        <div className="mt-1.5 flex gap-1.5">
          {SL_PRESETS.map((d) => (
            <button
              key={d}
              type="button"
              className={chipCls}
              onClick={() => change(() => setSlStr((side === 'buy' ? ref - d : ref + d).toFixed(2)))}
            >
              {side === 'buy' ? '−' : '+'}${d}
            </button>
          ))}
        </div>
      </Field>

      {/* risk / reward preview */}
      {reward !== null || risk !== null ? (
        <div className="flex items-center justify-between rounded-lg border border-dashed border-zinc-200 px-3 py-2 text-[11px] tabular-nums text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
          <span>
            Risk <span className="font-semibold text-red-500">{risk !== null ? money(risk) : '—'}</span>
          </span>
          <span>
            Reward <span className="font-semibold text-emerald-500">{reward !== null ? money(reward) : '—'}</span>
          </span>
          <span>
            R:R{' '}
            <span className="font-semibold text-zinc-700 dark:text-zinc-200">
              {rr !== null ? `1:${rr.toFixed(2)}` : '—'}
            </span>
          </span>
        </div>
      ) : null}

      {error ? (
        <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-600 dark:text-red-400">
          {error}
        </p>
      ) : null}

      {/* execute */}
      <button
        type="button"
        onClick={submit}
        disabled={!snap || snap.finished}
        className={cn(
          'w-full rounded-lg py-3 text-sm font-bold text-white transition-all disabled:cursor-not-allowed disabled:opacity-50',
          side === 'buy'
            ? 'bg-emerald-600 hover:bg-emerald-500 shadow-md shadow-emerald-600/20'
            : 'bg-red-600 hover:bg-red-500 shadow-md shadow-red-600/20',
        )}
      >
        {side === 'buy' ? 'Buy' : 'Sell'} {Number.isFinite(lots) ? lots.toFixed(2) : '—'} lots @{' '}
        {entry.toFixed(2)}
      </button>

      <p className="text-center text-[11px] tabular-nums text-zinc-400 dark:text-zinc-500">
        Spread {SPREAD.toFixed(2)} · bid {bid.toFixed(2)} / ask {ask.toFixed(2)} · 1 lot = 100 oz
      </p>
    </div>
  )
}

export default TradePanel
