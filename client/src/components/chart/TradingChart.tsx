"use client"

/**
 * TradingView-style candlestick chart (lightweight-charts v5) with:
 *  - candles + volume overlay, crosshair, UTC time scale, theme following the app
 *  - a TV-style OHLC legend that follows the crosshair (falls back to the live bar)
 *  - imperative handle (setBars / updateBar / setLines) so the replay engine can
 *    stream updates without React re-renders
 *  - entry / TP / SL price lines for every open position
 */

import * as React from 'react'
import {
  createChart,
  CandlestickSeries,
  HistogramSeries,
  LineStyle,
  CrosshairMode,
  ColorType,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type CandlestickData,
  type HistogramData,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts'
import type { Candle } from '@/lib/types'
import { cn } from '@/lib/utils'

export interface ChartLine {
  id: string
  price: number
  color: string
  title: string
  dashed?: boolean
}

export interface ChartHandle {
  /** Replace all bars (mount, timeframe switch, seek, restart). */
  setBars(bars: Candle[]): void
  /** Append / refresh the most recent bar during replay. */
  updateBar(bar: Candle): void
  /** Diff the drawn entry/TP/SL price lines against the wanted set. */
  setLines(lines: ChartLine[]): void
}

interface TradingChartProps {
  symbol: string
  digits: number
  tfLabel: string
  secondsVisible: boolean
  theme: 'dark' | 'light'
}

type CandleSeriesApi = ISeriesApi<'Candlestick'>
type HistSeriesApi = ISeriesApi<'Histogram'>

/** The dataset uses plain epoch seconds; lightweight-charts brands them as UTCTimestamp. */
const toTs = (t: number): UTCTimestamp => t as UTCTimestamp
const candleData = (b: Candle): CandlestickData<Time> => ({
  time: toTs(b.time),
  open: b.open,
  high: b.high,
  low: b.low,
  close: b.close,
})
const histData = (b: Candle, color: string): HistogramData<Time> => ({
  time: toTs(b.time),
  value: b.volume,
  color,
})
const histDataList = (bars: Candle[], theme: 'dark' | 'light') =>
  bars.map((b) => histData(b, volColor(b, theme)))

const THEME = {
  dark: {
    bg: '#0b0e14',
    text: '#9aa4b2',
    grid: '#141922',
    border: '#1f2430',
    cross: '#414958',
    up: '#26a69a',
    down: '#ef5350',
    volUp: 'rgba(38, 166, 154, 0.45)',
    volDown: 'rgba(239, 83, 80, 0.45)',
    panel: 'bg-[#0b0e14]/85',
    label: 'text-zinc-400',
    strong: 'text-zinc-100',
  },
  light: {
    bg: '#ffffff',
    text: '#6b7280',
    grid: '#eef1f5',
    border: '#e2e6ec',
    cross: '#9ca3af',
    up: '#26a69a',
    down: '#ef5350',
    volUp: 'rgba(38, 166, 154, 0.35)',
    volDown: 'rgba(239, 83, 80, 0.35)',
    panel: 'bg-white/85',
    label: 'text-zinc-500',
    strong: 'text-zinc-900',
  },
} as const

function volColor(v: Candle, theme: 'dark' | 'light'): string {
  const t = THEME[theme]
  return v.close >= v.open ? t.volUp : t.volDown
}

function compactVolume(v: number): string {
  if (v >= 1e6) return `${(v / 1e6).toFixed(2)}M`
  if (v >= 1e3) return `${(v / 1e3).toFixed(1)}K`
  return String(v)
}

interface LegendState {
  time: number | null
  open: number
  high: number
  low: number
  close: number
  volume: number
  hovered: boolean
}

export const TradingChart = React.forwardRef<ChartHandle, TradingChartProps>(
  function TradingChart({ symbol, digits, tfLabel, secondsVisible, theme }, ref) {
    const containerRef = React.useRef<HTMLDivElement | null>(null)
    const chartRef = React.useRef<IChartApi | null>(null)
    const candleRef = React.useRef<CandleSeriesApi | null>(null)
    const volRef = React.useRef<HistSeriesApi | null>(null)
    const linesRef = React.useRef(
      new Map<string, { line: IPriceLine; price: number }>(),
    )
    const lastBarRef = React.useRef<Candle | null>(null)
    const barsRef = React.useRef<Candle[]>([])
    const themeRef = React.useRef(theme)

    const [legend, setLegend] = React.useState<LegendState | null>(null)

    const fmt = (v: number) => (Number.isFinite(v) ? v.toFixed(digits) : '—')

    /* ------------------------------------------------------------------ create */
    React.useEffect(() => {
      const el = containerRef.current
      if (!el) return
      const t = THEME[themeRef.current]

      const chart = createChart(el, {
        autoSize: true,
        layout: {
          background: { type: ColorType.Solid, color: t.bg },
          textColor: t.text,
          fontSize: 11,
          fontFamily:
            'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
        },
        grid: {
          vertLines: { color: t.grid },
          horzLines: { color: t.grid },
        },
        crosshair: {
          mode: CrosshairMode.Normal,
          vertLine: { color: t.cross, labelBackgroundColor: t.cross },
          horzLine: { color: t.cross, labelBackgroundColor: t.cross },
        },
        rightPriceScale: {
          borderColor: t.border,
          scaleMargins: { top: 0.08, bottom: 0.26 },
        },
        timeScale: {
          borderColor: t.border,
          timeVisible: true,
          secondsVisible,
          rightOffset: 8,
          barSpacing: 7,
          minBarSpacing: 0.3,
        },
      })

      const candle = chart.addSeries(CandlestickSeries, {
        upColor: t.up,
        downColor: t.down,
        wickUpColor: t.up,
        wickDownColor: t.down,
        borderVisible: false,
        priceFormat: { type: 'price', precision: digits, minMove: 10 ** -digits },
      })

      const vol = chart.addSeries(HistogramSeries, {
        priceFormat: { type: 'volume' },
        priceScaleId: '',
        lastValueVisible: false,
        priceLineVisible: false,
        color: t.volUp,
      })
      chart.priceScale('').applyOptions({ scaleMargins: { top: 0.79, bottom: 0 } })

      chart.subscribeCrosshairMove((param) => {
        if (param.time && candleRef.current) {
          const c = param.seriesData.get(candleRef.current) as
            | CandlestickData<Time>
            | undefined
          if (c) {
            const v = param.seriesData.get(volRef.current as HistSeriesApi) as
              | HistogramData<Time>
              | undefined
            const time = param.time as number
            setLegend((prev) =>
              prev && prev.time === time && prev.hovered
                ? prev
                : {
                    time,
                    open: c.open,
                    high: c.high,
                    low: c.low,
                    close: c.close,
                    volume: v?.value ?? 0,
                    hovered: true,
                  },
            )
            return
          }
        }
        const last = lastBarRef.current
        setLegend((prev) => {
          if (!last) return prev && !prev.hovered ? prev : null
          if (
            prev &&
            !prev.hovered &&
            prev.time === last.time &&
            prev.close === last.close
          )
            return prev
          return {
            time: last.time,
            open: last.open,
            high: last.high,
            low: last.low,
            close: last.close,
            volume: last.volume,
            hovered: false,
          }
        })
      })

      chartRef.current = chart
      candleRef.current = candle
      volRef.current = vol

      // restore data if the engine already pushed bars before (re)mount
      if (barsRef.current.length) {
        candle.setData(barsRef.current.map(candleData))
        vol.setData(histDataList(barsRef.current, themeRef.current))
      }

      return () => {
        chart.remove()
        chartRef.current = null
        candleRef.current = null
        volRef.current = null
        linesRef.current.clear()
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    /* ------------------------------------------------------------------- theme */
    React.useEffect(() => {
      themeRef.current = theme
      const chart = chartRef.current
      const candle = candleRef.current
      const vol = volRef.current
      if (!chart || !candle || !vol) return
      const t = THEME[theme]
      chart.applyOptions({
        layout: {
          background: { type: ColorType.Solid, color: t.bg },
          textColor: t.text,
        },
        grid: { vertLines: { color: t.grid }, horzLines: { color: t.grid } },
        crosshair: {
          vertLine: { color: t.cross, labelBackgroundColor: t.cross },
          horzLine: { color: t.cross, labelBackgroundColor: t.cross },
        },
        rightPriceScale: { borderColor: t.border },
        timeScale: { borderColor: t.border },
      })
      candle.applyOptions({
        upColor: t.up,
        downColor: t.down,
        wickUpColor: t.up,
        wickDownColor: t.down,
      })
      // repaint volume colors for the stored bars
      if (barsRef.current.length) {
        vol.setData(histDataList(barsRef.current, theme))
      }
    }, [theme])

    /* ------------------------------------------------------- seconds visible */
    React.useEffect(() => {
      chartRef.current?.applyOptions({
        timeScale: { secondsVisible, timeVisible: true },
      })
    }, [secondsVisible])

    /* ---------------------------------------------------------- imperative API */
    const pushLegendFromBar = React.useCallback((b: Candle, hovered: boolean) => {
      setLegend((prev) => {
        if (prev && prev.hovered !== hovered) return prev // keep crosshair legend
        if (prev && !prev.hovered && prev.time === b.time && prev.close === b.close)
          return prev
        return {
          time: b.time,
          open: b.open,
          high: b.high,
          low: b.low,
          close: b.close,
          volume: b.volume,
          hovered,
        }
      })
    }, [])

    React.useImperativeHandle(
      ref,
      (): ChartHandle => ({
        setBars(bars: Candle[]) {
          barsRef.current = bars
          const candle = candleRef.current
          const vol = volRef.current
          if (!candle || !vol) return
          candle.setData(bars.map(candleData))
          vol.setData(histDataList(bars, themeRef.current))
          lastBarRef.current = bars.length ? bars[bars.length - 1] : null
          if (lastBarRef.current) pushLegendFromBar(lastBarRef.current, false)
          else setLegend(null)
        },
        updateBar(bar: Candle) {
          barsRef.current = barsRef.current.length
            ? [...barsRef.current.slice(0, -1), bar]
            : [bar]
          lastBarRef.current = bar
          const candle = candleRef.current
          const vol = volRef.current
          if (candle) candle.update(candleData(bar))
          if (vol) vol.update(histData(bar, volColor(bar, themeRef.current)))
          pushLegendFromBar(bar, false)
        },
        setLines(lines: ChartLine[]) {
          const candle = candleRef.current
          if (!candle) return
          const map = linesRef.current
          const wanted = new Map(lines.map((l) => [l.id, l]))

          for (const [id, entry] of [...map]) {
            if (!wanted.has(id)) {
              candle.removePriceLine(entry.line)
              map.delete(id)
            }
          }
          for (const [id, l] of wanted) {
            const existing = map.get(id)
            if (existing && existing.price === l.price) continue
            if (existing) {
              candle.removePriceLine(existing.line)
              map.delete(id)
            }
            const line = candle.createPriceLine({
              price: l.price,
              color: l.color,
              lineWidth: 1,
              lineStyle: l.dashed ? LineStyle.Dashed : LineStyle.Solid,
              axisLabelVisible: true,
              title: l.title,
            })
            map.set(id, { line, price: l.price })
          }
        },
      }),
      [pushLegendFromBar],
    )

    /* ------------------------------------------------------------------ legend */
    const dirUp = legend ? legend.close >= legend.open : true
    const change = legend ? legend.close - legend.open : 0
    const changePct = legend && legend.open ? change / legend.open : 0
    const t = THEME[theme]

    return (
      <div className="relative h-full w-full overflow-hidden">
        <div ref={containerRef} className="absolute inset-0" />
        {legend ? (
          <div
            className={cn(
              'pointer-events-none absolute left-2 top-2 z-10 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-2 py-1 font-mono text-[11px] backdrop-blur-sm',
              t.panel,
            )}
          >
            <span className={cn('font-sans font-semibold tracking-wide', t.strong)}>
              {symbol}
            </span>
            <span className={t.label}>{tfLabel}</span>
            <span className={t.label}>
              O <span style={{ color: dirUp ? t.up : t.down }}>{fmt(legend.open)}</span>
            </span>
            <span className={t.label}>
              H <span style={{ color: dirUp ? t.up : t.down }}>{fmt(legend.high)}</span>
            </span>
            <span className={t.label}>
              L <span style={{ color: dirUp ? t.up : t.down }}>{fmt(legend.low)}</span>
            </span>
            <span className={t.label}>
              C <span style={{ color: dirUp ? t.up : t.down }}>{fmt(legend.close)}</span>
            </span>
            <span
              style={{ color: change >= 0 ? t.up : t.down }}
              className="tabular-nums"
            >
              {change >= 0 ? '+' : ''}
              {change.toFixed(digits)} ({changePct >= 0 ? '+' : ''}
              {(changePct * 100).toFixed(3)}%)
            </span>
            <span className={t.label}>Vol {compactVolume(legend.volume)}</span>
          </div>
        ) : null}
      </div>
    )
  },
)

export default TradingChart
