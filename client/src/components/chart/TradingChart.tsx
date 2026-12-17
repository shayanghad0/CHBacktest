"use client"

/**
 * TradingView-style chart (lightweight-charts v5) with:
 *  - candles / bars / line / area / baseline series + volume overlay
 *  - crosshair with OHLC legend, UTC time scale, theme following the app
 *  - drawing tools (trend, ray, hline, rect, fib, arrow, text) with select,
 *    move, undo and per-session persistence
 *  - indicators: SMA / EMA / Bollinger on the main pane, RSI / MACD panes
 *  - price-scale modes (normal / log / %), fit-content, PNG screenshot
 *  - entry / TP / SL price lines for every open position
 *  - imperative handle (setBars / updateBar / setLines) so the replay engine
 *    can stream updates without React re-renders
 */

import * as React from 'react'
import {
  createChart,
  AreaSeries,
  BarSeries,
  BaselineSeries,
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
  ColorType,
  CrosshairMode,
  LineStyle,
  PriceScaleMode,
  type IChartApi,
  type IPaneApi,
  type IPriceLine,
  type ISeriesApi,
  type CandlestickData,
  type HistogramData,
  type LineData,
  type SeriesType,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts'
import { ChartToolbar } from './ChartToolbar'
import {
  DRAWING_COLORS,
  FIB_LEVELS,
  hitTestDrawing,
  loadChartObjects,
  MAX_DRAWINGS,
  newDrawingId,
  rayEnd,
  saveChartObjects,
  type ChartObjects,
  type ChartType,
  type Drawing,
  type DrawingTool,
  type Pt,
  type ScaleMode,
  type ShapeTool,
  type XY,
} from './drawings'
import {
  ALL_INDICATORS,
  INDICATOR_COLOR,
  INDICATOR_LABELS,
  INDICATOR_SUBS,
  computeAt,
  computeFull,
  isOscillator,
  primaryKey,
  valueAt,
  type Arrays,
  type IndicatorId,
} from './indicators'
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
  /** Session id — drawings / indicator settings persist per session. */
  sessionId?: string
}

type PriceSeriesApi = ISeriesApi<SeriesType>
type OscSeriesApi = ISeriesApi<SeriesType>

interface IndEntry {
  pane: IPaneApi<Time> | null
  series: OscSeriesApi[]
}

interface Geom {
  /** Pane top offset inside the root (0 unless oscillator panes exist). */
  paneTop: number
  paneH: number
  pw: number
}

interface Gesture {
  tool: ShapeTool
  from: Pt
  color: string
}

interface Drag {
  id: string
  sx: number
  sy: number
  orig: Pt[]
}

/** The dataset uses plain epoch seconds; lightweight-charts brands them as UTCTimestamp. */
const toTs = (t: number): UTCTimestamp => t as UTCTimestamp
const candleData = (b: Candle): CandlestickData<Time> => ({
  time: toTs(b.time),
  open: b.open,
  high: b.high,
  low: b.low,
  close: b.close,
})
const lineData = (b: Candle): LineData<Time> => ({ time: toTs(b.time), value: b.close })
const histData = (b: Candle, color: string): HistogramData<Time> => ({
  time: toTs(b.time),
  value: b.volume,
  color,
})
const histDataList = (bars: Candle[], theme: 'dark' | 'light') =>
  bars.map((b) => histData(b, volColor(b, theme)))

const priceData = (bars: Candle[], type: ChartType): unknown[] =>
  type === 'candles' || type === 'bars' ? bars.map(candleData) : bars.map(lineData)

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

type ThemeColors = (typeof THEME)[keyof typeof THEME]

function volColor(v: Candle, theme: 'dark' | 'light'): string {
  const t = THEME[theme]
  return v.close >= v.open ? t.volUp : t.volDown
}

function compactVolume(v: number): string {
  if (v >= 1e6) return `${(v / 1e6).toFixed(2)}M`
  if (v >= 1e3) return `${(v / 1e3).toFixed(1)}K`
  return String(v)
}

/** Binary search for the bar at an exact time (legend lookup). */
function findBar(bars: Candle[], time: number): Candle | null {
  let lo = 0
  let hi = bars.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const b = bars[mid]
    if (b.time === time) return b
    if (b.time < time) lo = mid + 1
    else hi = mid - 1
  }
  return null
}

/** Build the price series for the active chart type. */
function makePriceSeries(
  chart: IChartApi,
  type: ChartType,
  t: ThemeColors,
  digits: number,
  bars: Candle[],
): PriceSeriesApi {
  const priceFormat = { type: 'price' as const, precision: digits, minMove: 10 ** -digits }
  let s: ISeriesApi<SeriesType>
  switch (type) {
    case 'bars':
      s = chart.addSeries(BarSeries, { upColor: t.up, downColor: t.down, priceFormat })
      break
    case 'line':
      s = chart.addSeries(LineSeries, {
        color: '#2962ff',
        lineWidth: 2,
        priceFormat,
        priceLineVisible: false,
      })
      break
    case 'area':
      s = chart.addSeries(AreaSeries, {
        lineColor: '#2962ff',
        topColor: 'rgba(41,98,255,0.25)',
        bottomColor: 'rgba(41,98,255,0.02)',
        lineWidth: 2,
        priceFormat,
        priceLineVisible: false,
      })
      break
    case 'baseline':
      s = chart.addSeries(BaselineSeries, {
        baseValue: { type: 'price', price: bars.length ? bars[0].close : 0 },
        topLineColor: '#26a69a',
        topFillColor1: 'rgba(38,166,154,0.28)',
        topFillColor2: 'rgba(38,166,154,0.05)',
        bottomLineColor: '#ef5350',
        bottomFillColor1: 'rgba(239,83,80,0.05)',
        bottomFillColor2: 'rgba(239,83,80,0.28)',
        lineWidth: 2,
        priceFormat,
      })
      break
    default:
      s = chart.addSeries(CandlestickSeries, {
        upColor: t.up,
        downColor: t.down,
        wickUpColor: t.up,
        wickDownColor: t.down,
        borderVisible: false,
        priceFormat,
      })
  }
  return s as unknown as PriceSeriesApi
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
  function TradingChart({ symbol, digits, tfLabel, secondsVisible, theme, sessionId }, ref) {
    const rootRef = React.useRef<HTMLDivElement | null>(null)
    const containerRef = React.useRef<HTMLDivElement | null>(null)
    const chartRef = React.useRef<IChartApi | null>(null)
    const priceSeriesRef = React.useRef<PriceSeriesApi | null>(null)
    const volRef = React.useRef<ISeriesApi<'Histogram'> | null>(null)
    const linesRef = React.useRef(new Map<string, { line: IPriceLine; price: number }>())
    const wantedLinesRef = React.useRef(new Map<string, ChartLine>())
    const lastBarRef = React.useRef<Candle | null>(null)
    const barsRef = React.useRef<Candle[]>([])
    const themeRef = React.useRef(theme)
    const tickRafRef = React.useRef<number | null>(null)

    const activeIndRef = React.useRef(new Map<IndicatorId, IndEntry>())
    const indStateRef = React.useRef(new Map<IndicatorId, { arrays: Arrays; lastTime: number | null }>())

    // gesture / drag are transient — kept in refs so the once-attached
    // pointer listeners always see the live values
    const gestureRef = React.useRef<Gesture | null>(null)
    const dragRef = React.useRef<Drag | null>(null)

    const initial = React.useMemo(() => loadChartObjects(sessionId), [sessionId])

    const [legend, setLegend] = React.useState<LegendState | null>(null)
    const [, setTick] = React.useState(0)
    const [tool, setTool] = React.useState<DrawingTool>('cursor')
    const [color, setColor] = React.useState<string>(DRAWING_COLORS[0])
    const [drawings, setDrawings] = React.useState<Drawing[]>(() => initial?.drawings ?? [])
    const [selectedId, setSelectedId] = React.useState<string | null>(null)
    const [chartType, setChartType] = React.useState<ChartType>(() => initial?.chartType ?? 'candles')
    const [indicators, setIndicators] = React.useState<Partial<Record<IndicatorId, boolean>>>(
      () => initial?.indicators ?? {},
    )
    const [scaleMode, setScaleMode] = React.useState<ScaleMode>(() => initial?.scaleMode ?? 'normal')
    const [draft, setDraft] = React.useState<Gesture & { to: Pt } | null>(null)
    const [textEdit, setTextEdit] = React.useState<{ id: string; value: string } | null>(null)

    const chartTypeRef = React.useRef(chartType)
    const seriesTypeRef = React.useRef(chartType)

    // mirrors of state for the once-attached listeners / effects
    const toolRef = React.useRef(tool)
    const drawingsRef = React.useRef(drawings)
    const selectedRef = React.useRef(selectedId)
    const colorRef = React.useRef(color)
    const textEditRef = React.useRef(textEdit)
    React.useEffect(() => {
      toolRef.current = tool
      drawingsRef.current = drawings
      selectedRef.current = selectedId
      colorRef.current = color
      textEditRef.current = textEdit
    }, [tool, drawings, selectedId, color, textEdit])

    const fmt = (v: number) => (Number.isFinite(v) ? v.toFixed(digits) : '—')

    /* ---------------------------------------------------------------- geometry */
    const getGeom = React.useCallback((): Geom => {
      const root = rootRef.current
      let paneTop = 0
      let paneH = root?.clientHeight ?? 0
      let pw = root?.clientWidth ?? 0
      const chart = chartRef.current
      if (chart && root) {
        try {
          const el = chart.panes()[0]?.getHTMLElement()
          if (el) {
            const pr = el.getBoundingClientRect()
            const rr = root.getBoundingClientRect()
            if (pr.height > 0) {
              paneTop = pr.top - rr.top
              paneH = pr.height
              pw = pr.width || pw
            }
          }
        } catch {
          /* panes not ready yet — fall back to the full root */
        }
      }
      return { paneTop, paneH, pw }
    }, [])

    const toScreen = React.useCallback((p: Pt): XY | null => {
      const chart = chartRef.current
      const ps = priceSeriesRef.current
      if (!chart || !ps) return null
      const x = chart.timeScale().timeToCoordinate(toTs(p.time))
      const y = ps.priceToCoordinate(p.price)
      if (x == null || y == null) return null
      return { x, y }
    }, [])

    const fromScreen = React.useCallback((x: number, y: number): Pt | null => {
      const chart = chartRef.current
      const ps = priceSeriesRef.current
      if (!chart || !ps) return null
      const ts = chart.timeScale()
      let time = ts.coordinateToTime(x) as number | null
      if (time == null) {
        // early in a session there may be only a few bars — the coordinate can
        // fall outside their range; snap to the nearest bar via logical index
        const logical = ts.coordinateToLogical(x)
        const bars = barsRef.current
        if (logical == null || bars.length === 0) return null
        const idx = Math.max(0, Math.min(bars.length - 1, Math.round(logical)))
        time = bars[idx].time
      }
      const price = ps.coordinateToPrice(y)
      if (price == null) return null
      return { time, price }
    }, [])

    const bumpTick = React.useCallback(() => {
      if (tickRafRef.current !== null) return
      tickRafRef.current = requestAnimationFrame(() => {
        tickRafRef.current = null
        setTick((t) => t + 1)
      })
    }, [])

    /* ---------------------------------------------------------- geometry sync */
    // lightweight-charts has no price-range subscription: wheeling or dragging
    // the price scale changes the mapping without firing any chart event, so
    // the SVG overlay would stay frozen in screen space. After every scale
    // interaction a short-lived sampler compares a geometry signature and
    // re-renders the overlay for as long as the mapping keeps moving.
    const geomRafRef = React.useRef<number | null>(null)

    const geomSignature = React.useCallback((): string => {
      const chart = chartRef.current
      const ps = priceSeriesRef.current
      if (!chart || !ps) return ''
      const { paneH } = getGeom()
      const at = (y: number) => {
        const p = ps.coordinateToPrice(y)
        return p == null ? 'n' : p.toFixed(4)
      }
      const mid = Math.max(2, Math.round(paneH / 2))
      const bot = Math.max(3, paneH - 1)
      const range = chart.timeScale().getVisibleLogicalRange()
      return `${at(1)}|${at(mid)}|${at(bot)}|${range ? `${range.from.toFixed(3)}:${range.to.toFixed(3)}` : ''}`
    }, [getGeom])

    const ensureGeomSync = React.useCallback(() => {
      if (geomRafRef.current !== null) return
      let sig = geomSignature()
      let stable = 0
      let frames = 0
      const step = () => {
        frames++
        const next = geomSignature()
        if (next !== sig) {
          sig = next
          stable = 0
          bumpTick()
        } else if (++stable > 10 || frames > 900) {
          // mapping settled — stop sampling until the next interaction
          geomRafRef.current = null
          return
        }
        geomRafRef.current = requestAnimationFrame(step)
      }
      geomRafRef.current = requestAnimationFrame(step)
    }, [geomSignature, bumpTick])

    /* ------------------------------------------------------------- indicators */
    function setDataForIndicator(id: IndicatorId, state: { arrays: Arrays }, bars: Candle[], entry: IndEntry): void {
      const subs = INDICATOR_SUBS[id]
      subs.forEach((sub, idx) => {
        const data: unknown[] = []
        for (let i = 0; i < bars.length; i++) {
          const v = state.arrays[sub.key]?.[i]
          if (v == null || !Number.isFinite(v)) continue
          const time = toTs(bars[i].time)
          data.push(
            sub.kind === 'hist'
              ? { time, value: v, color: v >= 0 ? '#26a69a' : '#ef5350' }
              : { time, value: v },
          )
        }
        entry.series[idx]?.setData(data as never)
      })
    }

    function syncIndicator(id: IndicatorId, bars: Candle[], entry: IndEntry): void {
      const state = indStateRef.current.get(id)
      if (!state) return
      const n = bars.length
      if (n === 0) {
        state.arrays = {}
        state.lastTime = null
        setDataForIndicator(id, state, bars, entry)
        return
      }
      const lastTime = bars[n - 1].time
      const len = state.arrays[primaryKey(id)]?.length ?? 0
      const canRefresh = state.lastTime !== null && lastTime === state.lastTime && len === n
      const canAppend = state.lastTime !== null && lastTime > state.lastTime && len === n - 1
      if (!canRefresh && !canAppend) {
        // out of sync (seek without setBars) — resync from scratch
        state.arrays = computeFull(id, bars)
        state.lastTime = lastTime
        setDataForIndicator(id, state, bars, entry)
        return
      }
      computeAt(id, state.arrays, bars, n - 1)
      state.lastTime = lastTime
      const vals = valueAt(id, state.arrays, n - 1)
      const time = toTs(lastTime)
      INDICATOR_SUBS[id].forEach((sub, idx) => {
        const v = vals[sub.key]
        if (v == null || !Number.isFinite(v)) return
        const s = entry.series[idx]
        if (!s) return
        s.update(
          (sub.kind === 'hist'
            ? { time, value: v, color: v >= 0 ? '#26a69a' : '#ef5350' }
            : { time, value: v }) as never,
        )
      })
    }

    function createIndicator(id: IndicatorId): void {
      const chart = chartRef.current
      if (!chart || activeIndRef.current.has(id)) return
      const subs = INDICATOR_SUBS[id]
      let pane: IPaneApi<Time> | null = null
      let paneIndex: number | undefined
      if (isOscillator(id)) {
        pane = chart.addPane()
        pane.setHeight(115)
        paneIndex = pane.paneIndex()
      }
      const series = subs.map((sub) => {
        const common = { priceLineVisible: false, lastValueVisible: false, title: sub.title }
        if (sub.kind === 'hist') {
          const opts = {
            ...common,
            color: '#26a69a',
            priceFormat: { type: 'price' as const, precision: 2, minMove: 0.01 },
          }
          return (
            paneIndex != null
              ? chart.addSeries(HistogramSeries, opts, paneIndex)
              : chart.addSeries(HistogramSeries, opts)
          ) as unknown as OscSeriesApi
        }
        const opts = {
          ...common,
          color: sub.color,
          lineWidth: sub.width,
          crosshairMarkerVisible: false,
          ...(id === 'rsi'
            ? {
                priceFormat: { type: 'price' as const, precision: 1, minMove: 0.1 },
                autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 100 } }),
              }
            : {}),
        }
        return (
          paneIndex != null ? chart.addSeries(LineSeries, opts, paneIndex) : chart.addSeries(LineSeries, opts)
        ) as unknown as OscSeriesApi
      })

      if (id === 'rsi') {
        const s = series[0]
        s.createPriceLine({
          price: 70,
          color: '#7e57c2',
          lineStyle: LineStyle.Dashed,
          lineWidth: 1,
          axisLabelVisible: true,
          title: '70',
        })
        s.createPriceLine({
          price: 30,
          color: '#7e57c2',
          lineStyle: LineStyle.Dashed,
          lineWidth: 1,
          axisLabelVisible: true,
          title: '30',
        })
      }

      const bars = barsRef.current
      const state = {
        arrays: computeFull(id, bars),
        lastTime: bars.length ? bars[bars.length - 1].time : null,
      }
      indStateRef.current.set(id, state)
      activeIndRef.current.set(id, { pane, series })
      setDataForIndicator(id, state, bars, { pane, series })
      bumpTick()
    }

    function removeIndicator(id: IndicatorId): void {
      const chart = chartRef.current
      const entry = activeIndRef.current.get(id)
      if (entry && chart) {
        if (entry.pane) {
          try {
            chart.removePane(entry.pane.paneIndex())
          } catch {
            /* pane already gone */
          }
        }
        for (const s of entry.series) {
          try {
            chart.removeSeries(s)
          } catch {
            /* series removed with the pane */
          }
        }
      }
      activeIndRef.current.delete(id)
      indStateRef.current.delete(id)
      bumpTick()
    }

    const toggleIndicator = React.useCallback((id: IndicatorId) => {
      setIndicators((prev) => ({ ...prev, [id]: !prev[id] }))
    }, [])

    /* ---------------------------------------------------------------- create */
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

      const type = chartTypeRef.current
      seriesTypeRef.current = type
      const price = makePriceSeries(chart, type, t, digits, barsRef.current)

      const vol = chart.addSeries(HistogramSeries, {
        priceFormat: { type: 'volume' },
        priceScaleId: '',
        lastValueVisible: false,
        priceLineVisible: false,
        color: t.volUp,
      })
      chart.priceScale('').applyOptions({ scaleMargins: { top: 0.79, bottom: 0 } })

      chart.subscribeCrosshairMove((param) => {
        if (param.time) {
          const b = findBar(barsRef.current, param.time as number)
          if (b) {
            setLegend((prev) =>
              prev && prev.time === b.time && prev.hovered
                ? prev
                : {
                    time: b.time,
                    open: b.open,
                    high: b.high,
                    low: b.low,
                    close: b.close,
                    volume: b.volume,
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

      chart.timeScale().subscribeVisibleLogicalRangeChange(bumpTick)

      const ro = new ResizeObserver(() => bumpTick())
      ro.observe(el)

      chartRef.current = chart
      priceSeriesRef.current = price
      volRef.current = vol

      // restore data if the engine already pushed bars before (re)mount
      if (barsRef.current.length) {
        price.setData(priceData(barsRef.current, type) as never)
        vol.setData(histDataList(barsRef.current, themeRef.current))
      }

      const root = rootRef.current
      root?.addEventListener('pointerdown', onRootDown, true)
      window.addEventListener('pointermove', onWinMove)
      window.addEventListener('pointerup', onWinUp)

      // scale interactions (wheel zoom, axis drag, double-click reset) do not
      // emit chart events — watch the geometry while they happen
      const onGeomActivity = () => ensureGeomSync()
      const onGeomDrag = (e: PointerEvent) => {
        if (e.buttons !== 0) ensureGeomSync()
      }
      el.addEventListener('wheel', onGeomActivity, { passive: true, capture: true })
      el.addEventListener('dblclick', onGeomActivity, true)
      window.addEventListener('pointerdown', onGeomActivity, true)
      window.addEventListener('pointermove', onGeomDrag, true)

      bumpTick()

      return () => {
        ro.disconnect()
        root?.removeEventListener('pointerdown', onRootDown, true)
        window.removeEventListener('pointermove', onWinMove)
        window.removeEventListener('pointerup', onWinUp)
        el.removeEventListener('wheel', onGeomActivity, true)
        el.removeEventListener('dblclick', onGeomActivity, true)
        window.removeEventListener('pointerdown', onGeomActivity, true)
        window.removeEventListener('pointermove', onGeomDrag, true)
        if (geomRafRef.current !== null) {
          cancelAnimationFrame(geomRafRef.current)
          geomRafRef.current = null
        }
        chart.remove()
        chartRef.current = null
        priceSeriesRef.current = null
        volRef.current = null
        linesRef.current.clear()
        activeIndRef.current.clear()
        indStateRef.current.clear()
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    /* ----------------------------------------------------------------- theme */
    React.useEffect(() => {
      themeRef.current = theme
      const chart = chartRef.current
      if (!chart) return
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
      const ps = priceSeriesRef.current
      if (ps && (seriesTypeRef.current === 'candles' || seriesTypeRef.current === 'bars')) {
        ps.applyOptions({ upColor: t.up, downColor: t.down, wickUpColor: t.up, wickDownColor: t.down } as never)
      }
      if (barsRef.current.length) {
        volRef.current?.setData(histDataList(barsRef.current, theme))
      }
      bumpTick()
    }, [theme, bumpTick])

    /* ------------------------------------------------------- seconds visible */
    React.useEffect(() => {
      chartRef.current?.applyOptions({
        timeScale: { secondsVisible, timeVisible: true },
      })
      bumpTick()
    }, [secondsVisible, bumpTick])

    /* ---------------------------------------------------------- price scale */
    React.useEffect(() => {
      const chart = chartRef.current
      if (!chart) return
      const mode =
        scaleMode === 'log'
          ? PriceScaleMode.Logarithmic
          : scaleMode === 'percent'
            ? PriceScaleMode.Percentage
            : PriceScaleMode.Normal
      chart.priceScale('right').applyOptions({ mode })
      bumpTick()
    }, [scaleMode, bumpTick])

    /* ------------------------------------------------------------ chart type */
    React.useEffect(() => {
      chartTypeRef.current = chartType
      const chart = chartRef.current
      if (!chart || seriesTypeRef.current === chartType) return
      const old = priceSeriesRef.current
      if (old) {
        try {
          chart.removeSeries(old)
        } catch {
          /* already gone */
        }
      }
      linesRef.current.clear()
      const t = THEME[themeRef.current]
      const next = makePriceSeries(chart, chartType, t, digits, barsRef.current)
      priceSeriesRef.current = next
      seriesTypeRef.current = chartType
      if (barsRef.current.length) {
        next.setData(priceData(barsRef.current, chartType) as never)
        if (chartType === 'baseline') {
          next.applyOptions({
            baseValue: { type: 'price', price: barsRef.current[0].close },
          } as never)
        }
      }
      // recreate entry / TP / SL lines on the fresh series
      for (const l of wantedLinesRef.current.values()) {
        const line = next.createPriceLine({
          price: l.price,
          color: l.color,
          lineWidth: 1,
          lineStyle: l.dashed ? LineStyle.Dashed : LineStyle.Solid,
          axisLabelVisible: true,
          title: l.title,
        })
        linesRef.current.set(l.id, { line, price: l.price })
      }
      // re-add main-pane indicators so they stay above the new price series
      for (const id of ALL_INDICATORS) {
        if (!isOscillator(id) && activeIndRef.current.has(id)) {
          removeIndicator(id)
          createIndicator(id)
        }
      }
      bumpTick()
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [chartType, bumpTick])

    /* ------------------------------------------------------------ indicators */
    React.useEffect(() => {
      if (!chartRef.current) return
      for (const id of ALL_INDICATORS) {
        const on = !!indicators[id]
        if (on && !activeIndRef.current.has(id)) createIndicator(id)
        else if (!on && activeIndRef.current.has(id)) removeIndicator(id)
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [indicators])

    /* ----------------------------------------------------------- persistence */
    React.useEffect(() => {
      const t = window.setTimeout(() => {
        const objects: ChartObjects = { v: 1, drawings, indicators, chartType, scaleMode }
        saveChartObjects(sessionId, objects)
      }, 400)
      return () => window.clearTimeout(t)
    }, [sessionId, drawings, indicators, chartType, scaleMode])

    /* ------------------------------------------------------------ drawing ops */
    const pushDrawing = React.useCallback((d: Drawing) => {
      setDrawings((prev) =>
        prev.length >= MAX_DRAWINGS ? [...prev.slice(-(MAX_DRAWINGS - 1)), d] : [...prev, d],
      )
    }, [])

    const undo = React.useCallback(() => setDrawings((prev) => prev.slice(0, -1)), [])

    const deleteSelected = React.useCallback(() => {
      const id = selectedRef.current
      if (!id) return
      setDrawings((prev) => prev.filter((d) => d.id !== id))
      setSelectedId(null)
    }, [])

    const clearDrawings = React.useCallback(() => {
      setDrawings([])
      setSelectedId(null)
    }, [])

    const findHit = React.useCallback(
      (x: number, y: number, geom: Geom): Drawing | null => {
        const list = drawingsRef.current
        for (let i = list.length - 1; i >= 0; i--) {
          if (hitTestDrawing(list[i], x, y, toScreen, geom.pw, geom.paneH)) return list[i]
        }
        return null
      },
      [toScreen],
    )

    const translatePoints = React.useCallback(
      (orig: Pt[], dx: number, dy: number): Pt[] =>
        orig.map((p) => {
          const s = toScreen(p)
          if (!s) return p
          return fromScreen(s.x + dx, s.y + dy) ?? p
        }),
      [toScreen, fromScreen],
    )

    /* -------------------------------------------------------- pointer handling */
    const onRootDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null
      if (target?.closest('[data-chart-ui]')) return
      if (textEditRef.current) return
      const root = rootRef.current
      if (!root) return
      // the price/time axes are not part of the drawing canvas — a click there
      // belongs to the chart's own scale handling, never to a drawing tool
      const chart = chartRef.current
      if (chart && target) {
        try {
          const row = chart.panes()[0]?.getHTMLElement() as HTMLTableRowElement | null
          const paneCell = row && typeof row.cells !== 'undefined' ? row.cells[1] : null
          if (paneCell && !paneCell.contains(target)) return
        } catch {
          /* panes not ready yet — fall through */
        }
      }
      const geom = getGeom()
      const rr = root.getBoundingClientRect()
      const x = e.clientX - rr.left
      const y = e.clientY - rr.top - geom.paneTop

      const activeTool = toolRef.current
      if (activeTool !== 'cursor') {
        e.preventDefault()
        e.stopPropagation()
        const pt = fromScreen(x, y)
        if (!pt) return
        if (activeTool === 'hline') {
          pushDrawing({ id: newDrawingId(), tool: 'hline', points: [pt], color: colorRef.current })
          return
        }
        if (activeTool === 'text') {
          const d: Drawing = { id: newDrawingId(), tool: 'text', points: [pt], color: colorRef.current, text: '' }
          pushDrawing(d)
          setTextEdit({ id: d.id, value: '' })
          setTool('cursor')
          return
        }
        gestureRef.current = { tool: activeTool, from: pt, color: colorRef.current }
        setDraft({ tool: activeTool, from: pt, to: pt, color: colorRef.current })
        return
      }

      const hit = findHit(x, y, geom)
      if (hit) {
        e.preventDefault()
        e.stopPropagation()
        setSelectedId(hit.id)
        dragRef.current = {
          id: hit.id,
          sx: x,
          sy: y,
          orig: hit.points.map((p) => ({ ...p })),
        }
      } else {
        setSelectedId(null)
      }
    }

    const onWinMove = (e: PointerEvent) => {
      const g = gestureRef.current
      const dr = dragRef.current
      if (!g && !dr) return
      const root = rootRef.current
      if (!root) return
      const geom = getGeom()
      const rr = root.getBoundingClientRect()
      const x = e.clientX - rr.left
      const y = e.clientY - rr.top - geom.paneTop

      if (g) {
        const pt = fromScreen(x, y)
        if (pt) setDraft((prev) => (prev ? { ...prev, to: pt } : { tool: g.tool, from: g.from, to: pt, color: g.color }))
        return
      }
      if (!dr) return
      const dx = x - dr.sx
      const dy = y - dr.sy
      if (dx === 0 && dy === 0) return
      setDrawings((prev) =>
        prev.map((d) => (d.id === dr.id ? { ...d, points: translatePoints(dr.orig, dx, dy) } : d)),
      )
    }

    const onWinUp = (e: PointerEvent) => {
      const g = gestureRef.current
      if (g) {
        gestureRef.current = null
        const root = rootRef.current
        if (root) {
          const geom = getGeom()
          const rr = root.getBoundingClientRect()
          const pt = fromScreen(e.clientX - rr.left, e.clientY - rr.top - geom.paneTop)
          if (pt) {
            const a = toScreen(g.from)
            const b = toScreen(pt)
            const dist = a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0
            if (dist > 4) {
              pushDrawing({ id: newDrawingId(), tool: g.tool, points: [g.from, pt], color: g.color })
            }
          }
        }
        setDraft(null)
      }
      dragRef.current = null
    }

    /* --------------------------------------------------------------- keyboard */
    React.useEffect(() => {
      const onKey = (e: KeyboardEvent) => {
        const el = e.target as HTMLElement | null
        if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return
        const key = e.key.toLowerCase()
        if ((e.ctrlKey || e.metaKey) && key === 'z') {
          e.preventDefault()
          undo()
          return
        }
        if (e.key === 'Escape') {
          gestureRef.current = null
          setDraft(null)
          setSelectedId(null)
          setTool('cursor')
          return
        }
        if ((e.key === 'Delete' || e.key === 'Backspace') && selectedRef.current) {
          e.preventDefault()
          deleteSelected()
        }
      }
      window.addEventListener('keydown', onKey)
      return () => window.removeEventListener('keydown', onKey)
    }, [undo, deleteSelected])

    /* ------------------------------------------------------------------ misc */
    const fitChart = React.useCallback(() => {
      chartRef.current?.timeScale().fitContent()
      ensureGeomSync()
    }, [ensureGeomSync])

    const screenshot = React.useCallback(() => {
      const canvas = chartRef.current?.takeScreenshot(false, false)
      if (!canvas) return
      const a = document.createElement('a')
      a.href = canvas.toDataURL('image/png')
      a.download = `xauusd-chart-${new Date().toISOString().replace(/[:.]/g, '-')}.png`
      a.click()
    }, [])

    const commitTextEdit = () => {
      const te = textEdit
      if (!te) return
      const value = te.value.trim()
      setDrawings((prev) =>
        prev.flatMap((d) => (d.id !== te.id ? [d] : value ? [{ ...d, text: value }] : [])),
      )
      setTextEdit(null)
    }

    /* ------------------------------------------------------- imperative API */
    const pushLegendFromBar = React.useCallback((b: Candle, hovered: boolean) => {
      setLegend((prev) => {
        if (prev && prev.hovered !== hovered) return prev // keep crosshair legend
        if (prev && !hovered && prev.time === b.time && prev.close === b.close) return prev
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
          const ps = priceSeriesRef.current
          const vol = volRef.current
          if (!ps || !vol) return
          const type = chartTypeRef.current
          ps.setData(priceData(bars, type) as never)
          if (type === 'baseline') {
            ps.applyOptions({
              baseValue: { type: 'price', price: bars.length ? bars[0].close : 0 },
            } as never)
          }
          vol.setData(histDataList(bars, themeRef.current))
          lastBarRef.current = bars.length ? bars[bars.length - 1] : null
          if (lastBarRef.current) pushLegendFromBar(lastBarRef.current, false)
          else setLegend(null)
          for (const id of ALL_INDICATORS) {
            const entry = activeIndRef.current.get(id)
            const state = indStateRef.current.get(id)
            if (!entry || !state) continue
            state.arrays = computeFull(id, bars)
            state.lastTime = bars.length ? bars[bars.length - 1].time : null
            setDataForIndicator(id, state, bars, entry)
          }
          bumpTick()
        },
        updateBar(bar: Candle) {
          const bars = barsRef.current
          if (!bars.length) bars.push(bar)
          else {
            const last = bars[bars.length - 1]
            if (bar.time > last.time) bars.push(bar)
            else bars[bars.length - 1] = bar
          }
          lastBarRef.current = bar
          const ps = priceSeriesRef.current
          const vol = volRef.current
          const type = chartTypeRef.current
          if (ps) {
            ps.update(
              (type === 'candles' || type === 'bars' ? candleData(bar) : lineData(bar)) as never,
            )
          }
          if (vol) vol.update(histData(bar, volColor(bar, themeRef.current)))
          pushLegendFromBar(bar, false)
          for (const id of ALL_INDICATORS) {
            const entry = activeIndRef.current.get(id)
            if (entry) syncIndicator(id, bars, entry)
          }
          bumpTick()
        },
        setLines(lines: ChartLine[]) {
          wantedLinesRef.current = new Map(lines.map((l) => [l.id, l]))
          const ps = priceSeriesRef.current
          if (!ps) return
          const map = linesRef.current
          const wanted = wantedLinesRef.current
          for (const [id, entry] of [...map]) {
            if (!wanted.has(id)) {
              try {
                ps.removePriceLine(entry.line)
              } catch {
                /* line already detached */
              }
              map.delete(id)
            }
          }
          for (const [id, l] of wanted) {
            const existing = map.get(id)
            if (existing && existing.price === l.price) continue
            if (existing) {
              try {
                ps.removePriceLine(existing.line)
              } catch {
                /* line already detached */
              }
              map.delete(id)
            }
            const line = ps.createPriceLine({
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
      [pushLegendFromBar, bumpTick],
    )

    /* ----------------------------------------------------------------- render */
    const geom = getGeom()
    const t = THEME[theme]
    const dirUp = legend ? legend.close >= legend.open : true
    const change = legend ? legend.close - legend.open : 0
    const changePct = legend && legend.open ? change / legend.open : 0
    const activeIds = ALL_INDICATORS.filter((id) => indicators[id])
    const hasSelection = !!selectedId && drawings.some((d) => d.id === selectedId)

    const handles = (pts: XY[], d: Drawing) =>
      selectedId === d.id
        ? pts.map((p, i) => (
            <circle key={`h${i}`} cx={p.x} cy={p.y} r={4} fill="#fff" stroke={d.color} strokeWidth={2} />
          ))
        : null

    const renderShape = (d: Drawing, isDraft = false): React.ReactNode => {
      const p0 = toScreen(d.points[0])
      if (!p0) return null
      const dash = isDraft ? { strokeDasharray: '6 4' } : {}
      const stroke = {
        stroke: d.color,
        strokeWidth: 2,
        fill: 'none',
        strokeLinecap: 'round' as const,
        strokeLinejoin: 'round' as const,
        ...dash,
      }
      const key = isDraft ? 'draft' : d.id

      switch (d.tool) {
        case 'hline':
          return (
            <g key={key}>
              <line x1={0} y1={p0.y} x2={geom.pw} y2={p0.y} {...stroke} />
              {handles([p0], d)}
            </g>
          )

        case 'trend':
        case 'arrow': {
          const p1 = toScreen(d.points[1])
          if (!p1) return null
          if (d.tool === 'trend') {
            return (
              <g key={key}>
                <line x1={p0.x} y1={p0.y} x2={p1.x} y2={p1.y} {...stroke} />
                {handles([p0, p1], d)}
              </g>
            )
          }
          const ang = Math.atan2(p1.y - p0.y, p1.x - p0.x)
          const len = 11
          const a1 = { x: p1.x - len * Math.cos(ang - 0.42), y: p1.y - len * Math.sin(ang - 0.42) }
          const a2 = { x: p1.x - len * Math.cos(ang + 0.42), y: p1.y - len * Math.sin(ang + 0.42) }
          return (
            <g key={key}>
              <line x1={p0.x} y1={p0.y} x2={p1.x} y2={p1.y} {...stroke} />
              <path d={`M${a1.x},${a1.y} L${p1.x},${p1.y} L${a2.x},${a2.y}`} {...stroke} />
              {handles([p0, p1], d)}
            </g>
          )
        }

        case 'ray': {
          const p1 = toScreen(d.points[1])
          if (!p1) return null
          const end = rayEnd(p0, p1, geom.pw, geom.paneH)
          return (
            <g key={key}>
              <line x1={p0.x} y1={p0.y} x2={end.x} y2={end.y} {...stroke} />
              {handles([p0], d)}
            </g>
          )
        }

        case 'rect': {
          const p1 = toScreen(d.points[1])
          if (!p1) return null
          const x = Math.min(p0.x, p1.x)
          const y = Math.min(p0.y, p1.y)
          const w = Math.abs(p1.x - p0.x)
          const h = Math.abs(p1.y - p0.y)
          return (
            <g key={key}>
              <rect x={x} y={y} width={w} height={h} fill={d.color} fillOpacity={0.07} stroke={d.color} strokeWidth={2} {...dash} />
              {handles([p0, p1], d)}
            </g>
          )
        }

        case 'fib': {
          const p1 = toScreen(d.points[1])
          if (!p1) return null
          const xa = Math.min(p0.x, p1.x)
          const xb = Math.max(p0.x, p1.x)
          return (
            <g key={key}>
              {FIB_LEVELS.map((lv) => {
                const y = p0.y + (p1.y - p0.y) * lv
                return (
                  <g key={lv}>
                    <line x1={xa} y1={y} x2={xb} y2={y} stroke={d.color} strokeWidth={1} fill="none" {...dash} />
                    <text
                      x={xb + 6}
                      y={y + 3.5}
                      fontSize={9.5}
                      fontWeight={600}
                      fill={d.color}
                      stroke={t.bg}
                      strokeWidth={2.5}
                      paintOrder="stroke"
                    >
                      {lv.toFixed(3)}
                    </text>
                  </g>
                )
              })}
              {handles([p0, p1], d)}
            </g>
          )
        }

        case 'text': {
          const label = d.text || ''
          if (!label) return null
          return (
            <g key={key}>
              <text
                x={p0.x}
                y={p0.y}
                fontSize={12.5}
                fontWeight={600}
                fill={d.color}
                stroke={t.bg}
                strokeWidth={3}
                paintOrder="stroke"
              >
                {label}
              </text>
              {handles([p0], d)}
            </g>
          )
        }
      }
    }

    const textPos = (() => {
      if (!textEdit) return null
      const d = drawings.find((x) => x.id === textEdit.id)
      if (!d) return null
      const s = toScreen(d.points[0])
      return s ? { left: s.x, top: s.y + geom.paneTop - 4 } : null
    })()

    return (
      <div
        ref={rootRef}
        className={cn('relative h-full w-full overflow-hidden', tool !== 'cursor' && 'cursor-crosshair')}
      >
        <div ref={containerRef} className="absolute inset-0" />

        {/* drawing layer */}
        <svg
          className="pointer-events-none absolute left-0 right-0 z-10"
          style={{ top: geom.paneTop, height: geom.paneH, width: '100%' }}
        >
          {drawings.map((d) => renderShape(d))}
          {draft
            ? renderShape({ id: 'draft', tool: draft.tool, points: [draft.from, draft.to], color: draft.color }, true)
            : null}
        </svg>

        {/* inline text-note editor */}
        {textEdit && textPos ? (
          <textarea
            data-chart-ui
            autoFocus
            value={textEdit.value}
            onChange={(e) => setTextEdit({ ...textEdit, value: e.target.value })}
            onBlur={commitTextEdit}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                commitTextEdit()
              } else if (e.key === 'Escape') {
                e.preventDefault()
                commitTextEdit()
              }
            }}
            placeholder="Text note"
            rows={2}
            className="absolute z-30 w-40 resize-none rounded-md border border-blue-500/70 bg-white/95 px-1.5 py-1 font-sans text-xs text-zinc-800 shadow-lg outline-none dark:bg-zinc-900/95 dark:text-zinc-100"
            style={textPos}
          />
        ) : null}

        {/* legend + indicator chips */}
        {legend || activeIds.length > 0 ? (
          <div
            className={cn(
              'pointer-events-none absolute left-14 top-2 z-10 flex flex-col gap-1 rounded-md px-2 py-1 font-mono text-[11px] backdrop-blur-sm',
              t.panel,
            )}
          >
            {legend ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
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
            {activeIds.length > 0 ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-zinc-500/20 pt-1">
                {activeIds.map((id) => (
                  <span
                    key={id}
                    style={{ color: INDICATOR_COLOR[id] }}
                    className="font-sans text-[10px] font-semibold tracking-wide"
                  >
                    {INDICATOR_LABELS[id]}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        <ChartToolbar
          tool={tool}
          onTool={setTool}
          color={color}
          onColor={setColor}
          onUndo={undo}
          onDeleteSelected={deleteSelected}
          onClear={clearDrawings}
          hasSelection={hasSelection}
          chartType={chartType}
          onChartType={setChartType}
          indicators={indicators}
          onToggleIndicator={toggleIndicator}
          scaleMode={scaleMode}
          onScaleMode={setScaleMode}
          onFit={fitChart}
          onScreenshot={screenshot}
        />
      </div>
    )
  },
)

export default TradingChart
