"use client"

/**
 * TradingView-style chart (lightweight-charts v5) with:
 *  - candles / bars / line / area / baseline / Heikin Ashi series + volume overlay
 *  - crosshair with OHLC legend, UTC time scale, theme following the app
 *  - drawing tools (trend, ray, extended line, h/v/cross line, rect, ellipse,
 *    fib, arrow, brush, text, measure, long/short position, price alert) with
 *    select, move, undo / redo, magnet snap and per-session persistence
 *  - indicators: SMA / EMA / Bollinger / VWAP / SuperTrend on the main pane,
 *    RSI / MACD / ATR / Stochastic panes
 *  - price-scale modes (normal / log / %), fit-content, PNG screenshot
 *  - session bands (Asia / London / NY), visible-range volume profile,
 *    object tree, chart templates, hotkeys
 *  - entry / TP / SL price lines for every open position
 *  - imperative handle (setBars / updateBar / setLines) so the replay engine
 *    can stream updates without React re-renders
 */

import * as React from 'react'
import {
  createChart,
  createSeriesMarkers,
  AreaSeries,
  BarSeries,
  BaselineSeries,
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
  ColorType,
  CrosshairMode,
  LineStyle,
  LineType,
  PriceScaleMode,
  type IChartApi,
  type IPaneApi,
  type IPriceLine,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type CandlestickData,
  type HistogramData,
  type LineData,
  type Logical,
  type SeriesMarker,
  type SeriesType,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts'
import { ChartToolbar, type TemplateInfo } from './ChartToolbar'
import {
  DEFAULT_DISPLAY,
  DRAWING_COLORS,
  FIB_LEVELS,
  ONE_POINT_TOOLS,
  SCALE_LABELS,
  TOOL_LABELS,
  hitTestDrawing,
  lineEnds,
  loadChartObjects,
  MAX_DRAWINGS,
  newDrawingId,
  rayEnd,
  saveChartObjects,
  type ChartObjects,
  type ChartType,
  type DisplaySettings,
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
  INDICATOR_PARAMS,
  INDICATOR_SUBS,
  IND_COLOR_PALETTE,
  computeAt,
  computeFull,
  indicatorLabel,
  isOscillator,
  primaryKey,
  resolveParams,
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
  /** Freehand points for the brush tool. */
  pts?: Pt[]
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

/** Colors per-bar styles need (hollow bodies, column bars). */
interface PriceColors {
  up: string
  down: string
  bg: string
}

/** One hollow candle: rising bars outline the chart background, falling solid. */
const hollowBar = (b: Candle, c: PriceColors): CandlestickData<Time> => {
  const up = b.close >= b.open
  return {
    ...candleData(b),
    color: up ? c.bg : c.down,
    borderColor: up ? c.up : c.down,
    wickColor: up ? c.up : c.down,
  }
}

const priceData = (bars: Candle[], type: ChartType, c: PriceColors): unknown[] => {
  switch (type) {
    case 'candles':
    case 'bars':
      return bars.map(candleData)
    case 'heikinashi':
      return haBars(bars).map(candleData)
    case 'hollow':
      return bars.map((b) => hollowBar(b, c))
    case 'columns':
      return bars.map((b) => ({
        time: toTs(b.time),
        value: b.close,
        color: b.close >= b.open ? c.up : c.down,
      }))
    default:
      return bars.map(lineData)
  }
}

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

/** CandleLab-style monochrome preset (black chart, white / gray candles). */
const MONO_PALETTE = {
  upColor: '#f6f6f6',
  downColor: '#68686b',
  bgColor: '#101010',
  gridColor: '#1e1e1e',
} as const

/** Resolve display overrides against the active theme (mono lives in the fields). */
function resolveColors(
  d: DisplaySettings,
  theme: 'dark' | 'light',
): PriceColors & { grid: string } {
  const t = THEME[theme]
  return {
    up: d.upColor ?? t.up,
    down: d.downColor ?? t.down,
    bg: d.bgColor ?? t.bg,
    grid: d.gridColor ?? t.grid,
  }
}

/** Bottom-footer quick ranges (label, tooltip title, span in days). */
const FOOTER_RANGES = [
  { label: '1D', title: 'Range 1D', days: 1 },
  { label: '5D', title: 'Range 5D', days: 5 },
  { label: '1M', title: 'Range 1M', days: 30 },
  { label: '3M', title: 'Range 3M', days: 90 },
  { label: 'All', title: 'Range All', days: null },
] as const

/** Settings-dialog color-picker rows (settings key + label). */
const DISPLAY_COLOR_FIELDS = [
  ['upColor', 'Up candles'],
  ['downColor', 'Down candles'],
  ['bgColor', 'Chart background'],
  ['gridColor', 'Grid color'],
  ['drawingColor', 'New drawings'],
] as const

/** Settings-dialog checkbox rows (settings key + label). */
const DISPLAY_TOGGLE_FIELDS = [
  ['wicks', 'Candle wicks'],
  ['volume', 'Volume'],
  ['grid', 'Grid lines'],
  ['crosshair', 'Crosshair'],
  ['priceLine', 'Last price line'],
  ['space', 'Space after last bar'],
  ['keepTool', 'Keep drawing tool active'],
] as const

/** Live UTC clock for the footer (isolated state → no chart re-renders). */
function UtcClock() {
  const [now, setNow] = React.useState(() => new Date())
  React.useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(id)
  }, [])
  const p = (n: number) => String(n).padStart(2, '0')
  return (
    <span title="UTC clock" className="tabular-nums">
      {p(now.getUTCHours())}:{p(now.getUTCMinutes())}:{p(now.getUTCSeconds())} UTC
    </span>
  )
}

function compactVolume(v: number): string {
  if (v >= 1e6) return `${(v / 1e6).toFixed(2)}M`
  if (v >= 1e3) return `${(v / 1e3).toFixed(1)}K`
  return String(v)
}

/** `YYYY-MM-DD HH:MM:SS` from epoch seconds (UTC, matching the chart axis). */
function fmtStamp(t: number): string {
  return Number.isFinite(t) && t > 0 ? new Date(t * 1000).toISOString().replace('T', ' ').slice(0, 19) : '—'
}

/** Data-window value: 2 decimals for normal readings, 4 for tiny oscillator parts. */
function fmtInd(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '—'
  return v.toFixed(Math.abs(v) >= 1 ? 2 : 4)
}

/** One row in the chart's right-click context menu. */
function CtxItem({
  onClick,
  danger,
  children,
}: {
  onClick: () => void
  danger?: boolean
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'block w-full px-3 py-1.5 text-left text-xs transition-colors',
        danger
          ? 'text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/15'
          : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800',
      )}
    >
      {children}
    </button>
  )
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

/** Index of the bar nearest to `time` (clamped to the series bounds). */
function barIndex(bars: Candle[], time: number): number {
  let lo = 0
  let hi = bars.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (bars[mid].time === time) return mid
    if (bars[mid].time < time) lo = mid + 1
    else hi = mid - 1
  }
  return Math.max(0, Math.min(bars.length - 1, lo < bars.length ? lo : hi))
}

/**
 * Seconds between bars (median of the recent gaps) — lets us extrapolate a
 * time past the last bar so a drawing can sit in the shift zone: the click
 * and the renderer share this scale, so a point round-trips to the pixel.
 */
function secPerBar(bars: Candle[]): number {
  if (bars.length < 2) return 60
  const gaps: number[] = []
  for (let i = Math.max(1, bars.length - 20); i < bars.length; i++) {
    const g = bars[i].time - bars[i - 1].time
    if (g > 0) gaps.push(g)
  }
  if (!gaps.length) return 60
  gaps.sort((a, b) => a - b)
  return gaps[gaps.length >> 1]
}

/**
 * Logical index for any timestamp. `timeToCoordinate` only resolves exact bar
 * times and only up to the last bar, so a drawing placed in the shift zone —
 * and one the replay has since grown past — resolves by interpolating between
 * the bracketing bars (or extrapolating past the ends at the recent spacing).
 */
function timeToLogical(bars: Candle[], t: number): number | null {
  if (bars.length === 0) return null
  const lastI = bars.length - 1
  if (t > bars[lastI].time) return lastI + (t - bars[lastI].time) / secPerBar(bars)
  let lo = 0
  let hi = bars.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (bars[mid].time < t) lo = mid + 1
    else hi = mid
  }
  if (lo < bars.length && bars[lo].time === t) return lo
  if (lo === 0) return -(bars[0].time - t) / secPerBar(bars)
  const a = lo - 1
  const span = bars[lo].time - bars[a].time
  return span > 0 ? a + (t - bars[a].time) / span : a
}

/** One Heikin Ashi bar from a raw bar and the previous HA bar. */
function haOne(bar: Candle, prev: Candle | null): Candle {
  const hc = (bar.open + bar.high + bar.low + bar.close) / 4
  const ho = prev ? (prev.open + prev.close) / 2 : (bar.open + bar.close) / 2
  return {
    time: bar.time,
    open: ho,
    high: Math.max(bar.high, ho, hc),
    low: Math.min(bar.low, ho, hc),
    close: hc,
    volume: bar.volume,
  }
}

/** Full Heikin Ashi transform of a bar series. */
function haBars(bars: Candle[]): Candle[] {
  const out: Candle[] = []
  for (let i = 0; i < bars.length; i++) out.push(haOne(bars[i], out[i - 1] ?? null))
  return out
}

/** UTC session windows (TradingView's default session coloring). */
const SESSION_DEFS = [
  { name: 'Asia', from: 0, to: 6, fill: 'rgba(99,102,241,0.07)', label: '#818cf8' },
  { name: 'London', from: 6, to: 13, fill: 'rgba(59,130,246,0.08)', label: '#60a5fa' },
  { name: 'New York', from: 13, to: 21, fill: 'rgba(16,185,129,0.08)', label: '#34d399' },
] as const

function sessionIndex(time: number): number {
  const h = (((time % 86400) + 86400) % 86400) / 3600
  for (let i = 0; i < SESSION_DEFS.length; i++) {
    const s = SESSION_DEFS[i]
    if (h >= s.from && h < s.to) return i
  }
  return -1
}

/** Single-letter hotkeys for every drawing tool (TradingView style). */
const TOOL_KEYS: Record<string, DrawingTool> = {
  v: 'cursor',
  t: 'trend',
  r: 'ray',
  e: 'eline',
  h: 'hline',
  u: 'vline',
  x: 'cross',
  b: 'rect',
  o: 'ellipse',
  f: 'fib',
  a: 'arrow',
  p: 'brush',
  n: 'text',
  m: 'measure',
  l: 'longpos',
  s: 'shortpos',
  k: 'alert',
}

/* ------------------------------------------------------------- templates */
const TPL_KEY = 'xauusd-chart-templates-v1'

interface StoredTemplate {
  id: string
  name: string
  objects: {
    drawings: Drawing[]
    indicators: Partial<Record<IndicatorId, boolean>>
    chartType: ChartType
    scaleMode: ScaleMode
  }
}

function loadTemplates(): StoredTemplate[] {
  try {
    const raw = window.localStorage.getItem(TPL_KEY)
    if (!raw) return []
    const list = JSON.parse(raw) as StoredTemplate[]
    return Array.isArray(list) ? list.filter((t) => t && typeof t.name === 'string') : []
  } catch {
    return []
  }
}

function persistTemplates(list: StoredTemplate[]): void {
  try {
    window.localStorage.setItem(TPL_KEY, JSON.stringify(list))
  } catch {
    /* storage full / unavailable */
  }
}

/** Build the price series for the active chart type. */
function makePriceSeries(
  chart: IChartApi,
  type: ChartType,
  c: PriceColors,
  digits: number,
  bars: Candle[],
  getBars?: () => Candle[],
): PriceSeriesApi {
  const priceFormat = { type: 'price' as const, precision: digits, minMove: 10 ** -digits }
  let s: ISeriesApi<SeriesType>
  switch (type) {
    case 'bars':
      s = chart.addSeries(BarSeries, { upColor: c.up, downColor: c.down, priceFormat })
      break
    case 'line':
      s = chart.addSeries(LineSeries, {
        color: '#2962ff',
        lineWidth: 2,
        priceFormat,
        priceLineVisible: false,
      })
      break
    case 'step':
      s = chart.addSeries(LineSeries, {
        color: '#2962ff',
        lineWidth: 2,
        lineType: LineType.WithSteps,
        priceFormat,
        priceLineVisible: false,
      })
      break
    case 'points':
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
    case 'columns':
      // close-price histogram: bars rise from the bottom of the pane, so the
      // scale is pinned to the close range and a base of 0 clips below it
      s = chart.addSeries(HistogramSeries, {
        color: c.up,
        priceFormat,
        base: 0,
        autoscaleInfoProvider: () => {
          const bs = getBars ? getBars() : bars
          if (!bs.length) return null
          let lo = Infinity
          let hi = -Infinity
          for (const b of bs) {
            if (b.close < lo) lo = b.close
            if (b.close > hi) hi = b.close
          }
          return { priceRange: { minValue: lo, maxValue: hi } }
        },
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
    case 'hollow':
      s = chart.addSeries(CandlestickSeries, {
        upColor: c.bg,
        downColor: c.down,
        wickUpColor: c.up,
        wickDownColor: c.down,
        borderVisible: true,
        borderColor: c.up,
        priceFormat,
      })
      break
    default:
      s = chart.addSeries(CandlestickSeries, {
        upColor: c.up,
        downColor: c.down,
        wickUpColor: c.up,
        wickDownColor: c.down,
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
    const markersApiRef = React.useRef<ISeriesMarkersPluginApi<Time> | null>(null)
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
    const redoRef = React.useRef<Drawing[]>([])
    const draggingRef = React.useRef(false)

    const initial = React.useMemo(() => loadChartObjects(sessionId), [sessionId])

    const [legend, setLegend] = React.useState<LegendState | null>(null)
    const [tick, setTick] = React.useState(0)
    const [tool, setTool] = React.useState<DrawingTool>('cursor')
    const [color, setColor] = React.useState<string>(
      () => initial?.display?.drawingColor ?? DRAWING_COLORS[0],
    )
    const [drawings, setDrawings] = React.useState<Drawing[]>(() => initial?.drawings ?? [])
    const [selectedId, setSelectedId] = React.useState<string | null>(null)
    const [chartType, setChartType] = React.useState<ChartType>(() => initial?.chartType ?? 'candles')
    const [indicators, setIndicators] = React.useState<Partial<Record<IndicatorId, boolean>>>(
      () => initial?.indicators ?? {},
    )
    const [indParams, setIndParams] = React.useState<Partial<Record<IndicatorId, Record<string, number>>>>(
      () => initial?.indParams ?? {},
    )
    const [indColors, setIndColors] = React.useState<Partial<Record<IndicatorId, string>>>(
      () => initial?.indColors ?? {},
    )
    const [indSettings, setIndSettings] = React.useState<IndicatorId | null>(null)
    const [scaleMode, setScaleMode] = React.useState<ScaleMode>(() => initial?.scaleMode ?? 'normal')
    const [disp, setDisp] = React.useState<DisplaySettings>(
      () => initial?.display ?? { ...DEFAULT_DISPLAY },
    )
    const [dispOpen, setDispOpen] = React.useState(false)
    const [draft, setDraft] = React.useState<Gesture & { to: Pt } | null>(null)
    const [textEdit, setTextEdit] = React.useState<{ id: string; value: string } | null>(null)
    const [magnet, setMagnet] = React.useState(() => initial?.magnet === true)
    const [sessions, setSessions] = React.useState(() => initial?.sessions === true)
    const [vprofile, setVprofile] = React.useState(() => initial?.vprofile === true)
    const [showTree, setShowTree] = React.useState(false)
    const [redoCount, setRedoCount] = React.useState(0)
    const [alertHit, setAlertHit] = React.useState<{ price: number; dir: 'up' | 'down' } | null>(null)
    const [templates, setTemplates] = React.useState<StoredTemplate[]>(() => loadTemplates())
    const [ctx, setCtx] = React.useState<{ x: number; y: number; price: number; time: number } | null>(null)

    const chartTypeRef = React.useRef(chartType)
    const seriesTypeRef = React.useRef(chartType)
    const haRef = React.useRef<Candle[]>([])

    // mirrors of state for the once-attached listeners / effects
    const toolRef = React.useRef(tool)
    const drawingsRef = React.useRef(drawings)
    const selectedRef = React.useRef(selectedId)
    const colorRef = React.useRef(color)
    const textEditRef = React.useRef(textEdit)
    const magnetRef = React.useRef(magnet)
    const dispRef = React.useRef(disp)
    const indParamsRef = React.useRef(indParams)
    const indColorsRef = React.useRef(indColors)
    React.useEffect(() => {
      toolRef.current = tool
      drawingsRef.current = drawings
      selectedRef.current = selectedId
      colorRef.current = color
      textEditRef.current = textEdit
      magnetRef.current = magnet
      dispRef.current = disp
      indParamsRef.current = indParams
      indColorsRef.current = indColors
    }, [tool, drawings, selectedId, color, textEdit, magnet, disp, indParams, indColors])

    const fmt = (v: number) => (Number.isFinite(v) ? v.toFixed(digits) : '—')

    /** Live indicator label built from the session's settings (`SMA 50`, …). */
    const indLabel = (id: IndicatorId) => indicatorLabel(id, indParams[id])
    /** Live indicator color — session override falls back to the default. */
    const indColor = (id: IndicatorId) => indColors[id] ?? INDICATOR_COLOR[id]
    /** Resolved parameters for compute paths (reads the mirror ref, safe in callbacks). */
    const indParamsFor = (id: IndicatorId) => resolveParams(id, indParamsRef.current[id])

    /** Resolved display colors for the current settings + theme. */
    const rd = React.useMemo(() => resolveColors(disp, theme), [disp, theme])
    /** Resolved colors right now — safe inside the once-attached handlers. */
    const colorsNow = React.useCallback(
      () => resolveColors(dispRef.current, themeRef.current),
      [],
    )

    /** Refresh the "line with markers" dots (capped so huge datasets stay fast). */
    const syncMarkers = React.useCallback(() => {
      const api = markersApiRef.current
      if (!api) return
      const bars = barsRef.current
      const stride = Math.max(1, Math.ceil(bars.length / 4000))
      const markers: SeriesMarker<Time>[] = []
      for (let i = 0; i < bars.length; i += stride) {
        markers.push({
          time: toTs(bars[i].time),
          position: 'inBar',
          color: '#2962ff',
          shape: 'circle',
          size: 4,
        })
      }
      api.setMarkers(markers)
    }, [])

    /* ---------------------------------------------------------------- geometry */
    const getGeom = React.useCallback((): Geom => {
      const root = rootRef.current
      let paneTop = 0
      let paneH = root?.clientHeight ?? 0
      let pw = root?.clientWidth ?? 0
      const chart = chartRef.current
      if (chart && root) {
        try {
          // The price scale is a sibling cell in lightweight-charts' table
          // layout, so the pane row spans the full container width; the time
          // scale's width is the true plot width — drawings and the overlay
          // must stop at the price scale, not draw over it.
          const w = chart.timeScale().width()
          if (w > 0) pw = w
          const el = chart.panes()[0]?.getHTMLElement()
          if (el) {
            const pr = el.getBoundingClientRect()
            const rr = root.getBoundingClientRect()
            if (pr.height > 0) {
              paneTop = pr.top - rr.top
              paneH = pr.height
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
      const ts = chart.timeScale()
      let x: number | null = ts.timeToCoordinate(toTs(p.time))
      if (x == null) {
        // Off-grid or future timestamps (a shift-zone point, or one the replay
        // has grown past) have no bar of their own: resolve the logical index
        // by interpolation and map it through integer anchors — the API's
        // logicalToCoordinate rejects fractional indexes (returns 0).
        const logical = timeToLogical(barsRef.current, p.time)
        if (logical == null) return null
        const lo = Math.floor(logical)
        const x0 = ts.logicalToCoordinate(lo as Logical)
        if (x0 == null) return null
        if (logical === lo) x = x0
        else {
          const x1 = ts.logicalToCoordinate((lo + 1) as Logical)
          x = x1 == null ? x0 : x0 + (logical - lo) * (x1 - x0)
        }
      }
      const y = ps.priceToCoordinate(p.price)
      if (x == null || y == null) return null
      return { x, y }
    }, [])

    const fromScreen = React.useCallback((x: number, y: number): Pt | null => {
      const chart = chartRef.current
      const ps = priceSeriesRef.current
      if (!chart || !ps) return null
      const ts = chart.timeScale()
      // positions over the price scale sit past the plot — clamp to the plot
      // edge so a point is never placed where the overlay clips it away
      const g = getGeom()
      x = Math.max(0, Math.min(g.pw, x))
      let time = ts.coordinateToTime(x) as number | null
      if (time == null) {
        // early in a session there may be only a few bars — the coordinate can
        // fall outside their range; snap to the nearest bar via logical index.
        // Right of the last bar (the shift zone) there is no bar to snap to:
        // keep the click's own time so drawings extend into the future.
        const logical = ts.coordinateToLogical(x)
        const bars = barsRef.current
        if (logical == null || bars.length === 0) return null
        const last = bars.length - 1
        if (logical > last) {
          time = bars[last].time + Math.round((logical - last) * secPerBar(bars))
        } else {
          const idx = Math.max(0, Math.min(last, Math.round(logical)))
          time = bars[idx].time
        }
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

    /* --------------------------------------------------------------- magnet */
    // Snap a point to the nearest bar's open/high/low/close when magnet mode
    // is on (within ~7 px vertically), TradingView's magnet behavior.
    const snapPt = React.useCallback(
      (p: Pt): Pt => {
        if (!magnetRef.current) return p
        const bars = barsRef.current
        const ps = priceSeriesRef.current
        if (!bars.length || !ps) return p
        // the shift zone has no OHLC to snap against — keep the placed time
        if (p.time > bars[bars.length - 1].time) return p
        const s = toScreen(p)
        if (!s) return p
        const b = bars[barIndex(bars, p.time)]
        let best: number | null = null
        let bestD = 7
        for (const price of [b.open, b.high, b.low, b.close]) {
          const y = ps.priceToCoordinate(price)
          if (y == null) continue
          const d = Math.abs(y - s.y)
          if (d < bestD) {
            bestD = d
            best = price
          }
        }
        return best != null ? { time: b.time, price: best } : p
      },
      [toScreen],
    )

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
        state.arrays = computeFull(id, bars, indParamsFor(id))
        state.lastTime = lastTime
        setDataForIndicator(id, state, bars, entry)
        return
      }
      computeAt(id, state.arrays, bars, n - 1, indParamsFor(id))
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
      const primary = primaryKey(id)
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
          // the session color override applies to the indicator's primary line
          color: sub.key === primary ? (indColorsRef.current[id] ?? sub.color) : sub.color,
          lineWidth: sub.width,
          crosshairMarkerVisible: false,
          ...(id === 'rsi' || id === 'stoch'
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

      if (id === 'rsi' || id === 'stoch') {
        const s = series[0]
        const top = id === 'rsi' ? 70 : 80
        const bottom = id === 'rsi' ? 30 : 20
        const col = id === 'rsi' ? '#7e57c2' : '#2962ff'
        s.createPriceLine({
          price: top,
          color: col,
          lineStyle: LineStyle.Dashed,
          lineWidth: 1,
          axisLabelVisible: true,
          title: String(top),
        })
        s.createPriceLine({
          price: bottom,
          color: col,
          lineStyle: LineStyle.Dashed,
          lineWidth: 1,
          axisLabelVisible: true,
          title: String(bottom),
        })
      }

      const bars = barsRef.current
      const state = {
        arrays: computeFull(id, bars, indParamsFor(id)),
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
      haRef.current = type === 'heikinashi' ? haBars(barsRef.current) : []
      const price = makePriceSeries(chart, type, colorsNow(), digits, barsRef.current, () => barsRef.current)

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
      // test hooks: let the E2E suite read zoom / pan / series state directly
      const hooks = window as unknown as {
        __xauChart?: unknown
        __xauSeries?: unknown
        __xauSeriesMarkers?: unknown
      }
      hooks.__xauChart = chart
      hooks.__xauSeries = price
      hooks.__xauSeriesMarkers = null

      // restore data if the engine already pushed bars before (re)mount
      if (barsRef.current.length) {
        price.setData(priceData(barsRef.current, type, colorsNow()) as never)
        vol.setData(histDataList(barsRef.current, themeRef.current))
      }
      if (type === 'points') {
        markersApiRef.current = createSeriesMarkers(price as ISeriesApi<'Line'>, [])
        syncMarkers()
      }
      hooks.__xauSeriesMarkers = markersApiRef.current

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
        try {
          markersApiRef.current?.detach()
        } catch {
          /* plugin already gone with the series */
        }
        markersApiRef.current = null
        volRef.current = null
        const w = window as unknown as { __xauChart?: unknown; __xauSeries?: unknown; __xauSeriesMarkers?: unknown }
        if (w.__xauChart === chart) w.__xauChart = undefined
        if (w.__xauSeries === price) w.__xauSeries = undefined
        if (w.__xauSeriesMarkers) w.__xauSeriesMarkers = undefined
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
      if (
        ps &&
        (seriesTypeRef.current === 'candles' ||
          seriesTypeRef.current === 'bars' ||
          seriesTypeRef.current === 'heikinashi')
      ) {
        ps.applyOptions({ upColor: t.up, downColor: t.down, wickUpColor: t.up, wickDownColor: t.down } as never)
      }
      if (barsRef.current.length) {
        volRef.current?.setData(histDataList(barsRef.current, theme))
      }
      bumpTick()
    }, [theme, bumpTick])

    /* ------------------------------------------------------ display settings */
    React.useEffect(() => {
      const chart = chartRef.current
      if (!chart) return
      const t = THEME[theme]
      chart.applyOptions({
        layout: {
          background: { type: ColorType.Solid, color: rd.bg },
          textColor: t.text,
        },
        grid: {
          vertLines: { color: rd.grid, visible: disp.grid },
          horzLines: { color: rd.grid, visible: disp.grid },
        },
        crosshair: {
          vertLine: { visible: disp.crosshair, color: t.cross, labelBackgroundColor: t.cross },
          horzLine: { visible: disp.crosshair, color: t.cross, labelBackgroundColor: t.cross },
        },
        rightPriceScale: { borderColor: t.border },
        timeScale: { borderColor: t.border, rightOffset: disp.space ? 8 : 0 },
      })
      const ps = priceSeriesRef.current
      if (ps) {
        const st = seriesTypeRef.current
        if (st === 'candles' || st === 'heikinashi' || st === 'hollow') {
          ps.applyOptions({
            upColor: st === 'hollow' ? rd.bg : rd.up,
            downColor: rd.down,
            wickUpColor: rd.up,
            wickDownColor: rd.down,
            wickVisible: disp.wicks,
            borderVisible: st === 'hollow',
            borderColor: rd.up,
          } as never)
        } else if (st === 'bars') {
          ps.applyOptions({ upColor: rd.up, downColor: rd.down } as never)
        }
        // dashed last-price line + colored axis tag (CandleLab / TradingView)
        ps.applyOptions({
          priceLineVisible: disp.priceLine,
          priceLineStyle: LineStyle.Dashed,
        } as never)
        // hollow / columns bake the colors into the data — refresh on change
        if ((st === 'hollow' || st === 'columns') && barsRef.current.length) {
          ps.setData(priceData(barsRef.current, st, rd) as never)
        }
      }
      volRef.current?.applyOptions({ visible: disp.volume })
      bumpTick()
    }, [rd, disp, theme, bumpTick])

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
          markersApiRef.current?.detach()
        } catch {
          /* plugin already gone */
        }
        markersApiRef.current = null
        try {
          chart.removeSeries(old)
        } catch {
          /* already gone */
        }
      }
      linesRef.current.clear()
      const next = makePriceSeries(
        chart,
        chartType,
        colorsNow(),
        digits,
        barsRef.current,
        () => barsRef.current,
      )
      priceSeriesRef.current = next
      seriesTypeRef.current = chartType
      haRef.current = chartType === 'heikinashi' ? haBars(barsRef.current) : []
      if (barsRef.current.length) {
        next.setData(priceData(barsRef.current, chartType, colorsNow()) as never)
        if (chartType === 'baseline') {
          next.applyOptions({
            baseValue: { type: 'price', price: barsRef.current[0].close },
          } as never)
        }
      }
      if (chartType === 'points') {
        markersApiRef.current = createSeriesMarkers(next as ISeriesApi<'Line'>, [])
        syncMarkers()
      }
      // test hooks: expose the active price series to the E2E suite
      const hooks = window as unknown as { __xauSeries?: unknown; __xauSeriesMarkers?: unknown }
      hooks.__xauSeries = next
      hooks.__xauSeriesMarkers = markersApiRef.current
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

    /* recompute active indicators when their settings change */
    React.useEffect(() => {
      if (!chartRef.current) return
      const bars = barsRef.current
      for (const id of ALL_INDICATORS) {
        const entry = activeIndRef.current.get(id)
        const state = indStateRef.current.get(id)
        if (!entry || !state) continue
        state.arrays = computeFull(id, bars, resolveParams(id, indParams[id]))
        state.lastTime = bars.length ? bars[bars.length - 1].time : null
        setDataForIndicator(id, state, bars, entry)
      }
      bumpTick()
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [indParams])

    /* repaint the primary line when the session color override changes */
    React.useEffect(() => {
      for (const id of ALL_INDICATORS) {
        const entry = activeIndRef.current.get(id)
        if (!entry) continue
        const subs = INDICATOR_SUBS[id]
        const pi = subs.findIndex((s) => s.key === primaryKey(id))
        if (pi < 0 || subs[pi].kind !== 'line') continue
        entry.series[pi]?.applyOptions({ color: indColors[id] ?? subs[pi].color })
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [indColors])

    /* ----------------------------------------------------------- persistence */
    React.useEffect(() => {
      const t = window.setTimeout(() => {
        const objects: ChartObjects = {
          v: 1,
          drawings,
          indicators,
          indParams,
          indColors,
          chartType,
          scaleMode,
          magnet,
          sessions,
          vprofile,
          display: disp,
        }
        saveChartObjects(sessionId, objects)
      }, 400)
      return () => window.clearTimeout(t)
    }, [
      sessionId,
      drawings,
      indicators,
      indParams,
      indColors,
      chartType,
      scaleMode,
      magnet,
      sessions,
      vprofile,
      disp,
    ])

    /* --------------------------------------------------------------- alerts */
    React.useEffect(() => {
      if (!alertHit) return
      const t = window.setTimeout(() => setAlertHit(null), 4500)
      return () => window.clearTimeout(t)
    }, [alertHit])

    /* ------------------------------------------------------------ drawing ops */
    const clearRedo = React.useCallback(() => {
      if (redoRef.current.length) {
        redoRef.current = []
        setRedoCount(0)
      }
    }, [])

    const pushDrawing = React.useCallback(
      (d: Drawing) => {
        clearRedo()
        setDrawings((prev) =>
          prev.length >= MAX_DRAWINGS ? [...prev.slice(-(MAX_DRAWINGS - 1)), d] : [...prev, d],
        )
      },
      [clearRedo],
    )

    const undo = React.useCallback(() => {
      const prev = drawingsRef.current
      if (!prev.length) return
      redoRef.current = [...redoRef.current, prev[prev.length - 1]]
      setRedoCount(redoRef.current.length)
      setDrawings(prev.slice(0, -1))
    }, [])

    const redo = React.useCallback(() => {
      const stack = redoRef.current
      if (!stack.length) return
      const d = stack[stack.length - 1]
      redoRef.current = stack.slice(0, -1)
      setRedoCount(redoRef.current.length)
      setDrawings((prev) => [...prev, d])
    }, [])

    const deleteSelected = React.useCallback(() => {
      const id = selectedRef.current
      if (!id) return
      clearRedo()
      setDrawings((prev) => prev.filter((d) => d.id !== id))
      setSelectedId(null)
    }, [clearRedo])

    const clearDrawings = React.useCallback(() => {
      clearRedo()
      setDrawings([])
      setSelectedId(null)
    }, [clearRedo])

    const toggleHidden = React.useCallback((id: string) => {
      setDrawings((prev) => prev.map((d) => (d.id === id ? { ...d, hidden: !d.hidden } : d)))
    }, [])

    /** Apply a property-bar edit (color / width / lock) to one drawing. */
    const patchDrawing = React.useCallback((id: string, patch: Partial<Drawing>) => {
      setDrawings((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)))
    }, [])

    /** Duplicate the selected drawing in place (TradingView clone). */
    const cloneSelected = React.useCallback(() => {
      const src = drawingsRef.current.find((d) => d.id === selectedRef.current)
      if (!src) return
      clearRedo()
      const copy: Drawing = {
        ...src,
        id: newDrawingId(),
        points: src.points.map((p) => ({ ...p })),
        locked: false,
      }
      pushDrawing(copy)
      setSelectedId(copy.id)
    }, [clearRedo, pushDrawing])

    const findHit = React.useCallback(
      (x: number, y: number, geom: Geom): Drawing | null => {
        const list = drawingsRef.current
        for (let i = list.length - 1; i >= 0; i--) {
          const d = list[i]
          if (d.hidden) continue
          if (hitTestDrawing(d, x, y, toScreen, geom.pw, geom.paneH)) return d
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
          return snapPt(fromScreen(s.x + dx, s.y + dy) ?? p)
        }),
      [toScreen, fromScreen, snapPt],
    )

    /* -------------------------------------------------------- pointer handling */
    const onRootDown = (e: PointerEvent) => {
      if (e.button !== 0) return // right/middle clicks belong to the context menu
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
        const raw = fromScreen(x, y)
        if (!raw) return
        const pt = snapPt(raw)
        if (ONE_POINT_TOOLS.has(activeTool)) {
          pushDrawing({ id: newDrawingId(), tool: activeTool, points: [pt], color: colorRef.current })
          if (!dispRef.current.keepTool) setTool('cursor')
          return
        }
        if (activeTool === 'text') {
          const d: Drawing = { id: newDrawingId(), tool: 'text', points: [pt], color: colorRef.current, text: '' }
          pushDrawing(d)
          setTextEdit({ id: d.id, value: '' })
          if (!dispRef.current.keepTool) setTool('cursor')
          return
        }
        if (activeTool === 'brush') {
          gestureRef.current = { tool: 'brush', from: pt, color: colorRef.current, pts: [pt] }
          setDraft({ tool: 'brush', from: pt, to: pt, color: colorRef.current, pts: [pt] })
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
        // locked drawings select but never drag (TradingView lock behavior)
        if (!hit.locked) {
          dragRef.current = {
            id: hit.id,
            sx: x,
            sy: y,
            orig: hit.points.map((p) => ({ ...p })),
          }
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
        const raw = fromScreen(x, y)
        if (!raw) return
        const pt = snapPt(raw)
        if (g.tool === 'brush') {
          const pts = g.pts ?? [g.from]
          const last = pts[pts.length - 1]
          const a = toScreen(last)
          const b = toScreen(pt)
          if (a && b && Math.hypot(a.x - b.x, a.y - b.y) >= 4) {
            g.pts = [...pts, pt]
            setDraft({ tool: g.tool, from: g.from, to: pt, color: g.color, pts: g.pts })
          } else {
            setDraft((prev) => (prev ? { ...prev, to: pt } : prev))
          }
          return
        }
        setDraft((prev) =>
          prev ? { ...prev, to: pt } : { tool: g.tool, from: g.from, to: pt, color: g.color },
        )
        return
      }
      if (!dr) return
      const dx = x - dr.sx
      const dy = y - dr.sy
      if (dx === 0 && dy === 0) return
      draggingRef.current = true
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
          const raw = fromScreen(e.clientX - rr.left, e.clientY - rr.top - geom.paneTop)
          if (g.tool === 'brush') {
            const pts = g.pts ?? [g.from]
            if (pts.length >= 3) {
              pushDrawing({ id: newDrawingId(), tool: 'brush', points: pts, color: g.color })
              if (!dispRef.current.keepTool) setTool('cursor')
            }
          } else if (raw) {
            const pt = snapPt(raw)
            const a = toScreen(g.from)
            const b = toScreen(pt)
            const dist = a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0
            if (dist > 4) {
              pushDrawing({ id: newDrawingId(), tool: g.tool, points: [g.from, pt], color: g.color })
              if (!dispRef.current.keepTool) setTool('cursor')
            }
          }
        }
        setDraft(null)
      }
      if (dragRef.current && draggingRef.current) clearRedo()
      draggingRef.current = false
      dragRef.current = null
    }

    /* ------------------------------------------------------------------ misc */
    const fitChart = React.useCallback(() => {
      chartRef.current?.timeScale().fitContent()
      ensureGeomSync()
    }, [ensureGeomSync])

    /** Quick range buttons: `null` fits everything, N shows the last N days. */
    const setRange = React.useCallback(
      (days: number | null) => {
        const chart = chartRef.current
        const bars = barsRef.current
        if (!chart || !bars.length) return
        const ts = chart.timeScale()
        if (days == null) {
          ts.fitContent()
        } else {
          const cutoff = bars[bars.length - 1].time - days * 86400
          let lo = 0
          let hi = bars.length - 1
          let idx = bars.length - 1
          while (lo <= hi) {
            const mid = (lo + hi) >> 1
            if (bars[mid].time >= cutoff) {
              idx = mid
              hi = mid - 1
            } else lo = mid + 1
          }
          ts.setVisibleLogicalRange({ from: idx, to: bars.length - 1 + 8 })
        }
        ensureGeomSync()
      },
      [ensureGeomSync],
    )

    /** Right-click context menu (TradingView) — opens at the pointer. */
    const onRootContext = (e: React.MouseEvent) => {
      const target = e.target as HTMLElement | null
      if (target?.closest('[data-chart-ui]')) return
      e.preventDefault()
      const root = rootRef.current
      if (!root) return
      const rr = root.getBoundingClientRect()
      const pt = fromScreen(e.clientX - rr.left, e.clientY - rr.top)
      setCtx({
        x: e.clientX,
        y: e.clientY,
        price: pt?.price ?? lastBarRef.current?.close ?? 0,
        time: pt?.time ?? lastBarRef.current?.time ?? 0,
      })
    }

    /** Add a 1-point drawing at the context-menu position. */
    const ctxAdd = (tool: Drawing['tool']) => {
      if (!ctx) return
      if (ctx.time > 0 && ctx.price > 0) {
        pushDrawing({
          id: newDrawingId(),
          tool,
          points: [{ time: ctx.time, price: ctx.price }],
          color: colorRef.current,
        })
      }
      setCtx(null)
    }

    const screenshot = React.useCallback(() => {
      const canvas = chartRef.current?.takeScreenshot(false, false)
      if (!canvas) return
      const a = document.createElement('a')
      a.href = canvas.toDataURL('image/png')
      a.download = `xauusd-chart-${new Date().toISOString().replace(/[:.]/g, '-')}.png`
      a.click()
    }, [])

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
        if ((e.ctrlKey || e.metaKey) && key === 'y') {
          e.preventDefault()
          redo()
          return
        }
        if ((e.ctrlKey || e.metaKey) && key === 's') {
          e.preventDefault()
          screenshot()
          return
        }
        if (e.key === 'Escape') {
          gestureRef.current = null
          setDraft(null)
          setSelectedId(null)
          setTool('cursor')
          setCtx(null)
          setIndSettings(null)
          setDispOpen(false)
          return
        }
        if ((e.key === 'Delete' || e.key === 'Backspace') && selectedRef.current) {
          e.preventDefault()
          deleteSelected()
          return
        }
        if (!e.ctrlKey && !e.metaKey && !e.altKey) {
          const t = TOOL_KEYS[key]
          if (t) {
            e.preventDefault()
            setTool(t)
          }
        }
      }
      window.addEventListener('keydown', onKey)
      return () => window.removeEventListener('keydown', onKey)
    }, [undo, redo, deleteSelected, screenshot])

    const commitTextEdit = () => {
      const te = textEdit
      if (!te) return
      const value = te.value.trim()
      setDrawings((prev) =>
        prev.flatMap((d) => (d.id !== te.id ? [d] : value ? [{ ...d, text: value }] : [])),
      )
      setTextEdit(null)
    }

    /* ------------------------------------------------------------- templates */
    const saveTemplate = () => {
      const name = window.prompt('Template name', `Layout ${templates.length + 1}`)
      if (!name || !name.trim()) return
      const tpl: StoredTemplate = {
        id: `tpl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        name: name.trim(),
        objects: {
          drawings: drawingsRef.current.map((d) => ({ ...d })),
          indicators: { ...indicators },
          chartType,
          scaleMode,
        },
      }
      const next = [...templates, tpl]
      setTemplates(next)
      persistTemplates(next)
    }

    const applyTemplate = (id: string) => {
      const tpl = templates.find((x) => x.id === id)
      if (!tpl) return
      clearRedo()
      setDrawings(tpl.objects.drawings.map((d) => ({ ...d })))
      setIndicators({ ...tpl.objects.indicators })
      setChartType(tpl.objects.chartType)
      setScaleMode(tpl.objects.scaleMode)
      setSelectedId(null)
    }

    const deleteTemplate = (id: string) => {
      const next = templates.filter((x) => x.id !== id)
      setTemplates(next)
      persistTemplates(next)
    }

    /* ------------------------------------------------------- chart settings */
    /** Apply / remove the monochrome preset (snapshot → restore palette). */
    const setMono = (on: boolean) =>
      setDisp((d) =>
        on
          ? {
              ...d,
              mono: true,
              priorPalette: {
                upColor: d.upColor,
                downColor: d.downColor,
                bgColor: d.bgColor,
                gridColor: d.gridColor,
                volume: d.volume,
              },
              ...MONO_PALETTE,
              volume: false,
            }
          : {
              ...d,
              mono: false,
              upColor: d.priorPalette?.upColor,
              downColor: d.priorPalette?.downColor,
              bgColor: d.priorPalette?.bgColor,
              gridColor: d.priorPalette?.gridColor,
              volume: d.priorPalette?.volume ?? d.volume,
              priorPalette: undefined,
            },
      )

    /** Current value for a settings color input (resolved against the theme). */
    const displayColor = (k: (typeof DISPLAY_COLOR_FIELDS)[number][0]): string => {
      if (k === 'drawingColor') return disp.drawingColor ?? DRAWING_COLORS[0]
      if (k === 'upColor') return rd.up
      if (k === 'downColor') return rd.down
      if (k === 'bgColor') return rd.bg
      return rd.grid
    }

    const setDisplayColor = (k: (typeof DISPLAY_COLOR_FIELDS)[number][0], v: string) => {
      setDisp((d) => ({ ...d, [k]: v }))
      if (k === 'drawingColor') setColor(v)
    }

    const toggleDisplay = (k: (typeof DISPLAY_TOGGLE_FIELDS)[number][0]) =>
      setDisp((d) => ({ ...d, [k]: !d[k] }))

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
          haRef.current = chartTypeRef.current === 'heikinashi' ? haBars(bars) : []
          const ps = priceSeriesRef.current
          const vol = volRef.current
          if (!ps || !vol) return
          const type = chartTypeRef.current
          ps.setData(priceData(bars, type, colorsNow()) as never)
          if (type === 'baseline') {
            ps.applyOptions({
              baseValue: { type: 'price', price: bars.length ? bars[0].close : 0 },
            } as never)
          }
          if (type === 'points') syncMarkers()
          vol.setData(histDataList(bars, themeRef.current))
          lastBarRef.current = bars.length ? bars[bars.length - 1] : null
          if (lastBarRef.current) pushLegendFromBar(lastBarRef.current, false)
          else setLegend(null)
          for (const id of ALL_INDICATORS) {
            const entry = activeIndRef.current.get(id)
            const state = indStateRef.current.get(id)
            if (!entry || !state) continue
            state.arrays = computeFull(id, bars, indParamsFor(id))
            state.lastTime = bars.length ? bars[bars.length - 1].time : null
            setDataForIndicator(id, state, bars, entry)
          }
          bumpTick()
        },
        updateBar(bar: Candle) {
          const bars = barsRef.current
          const barsLenBefore = bars.length
          const prevClose = barsLenBefore ? bars[barsLenBefore - 1].close : null
          let appended = false
          if (!barsLenBefore) {
            bars.push(bar)
            appended = true
          } else {
            const last = bars[barsLenBefore - 1]
            if (bar.time > last.time) {
              bars.push(bar)
              appended = true
            } else {
              bars[barsLenBefore - 1] = bar
            }
          }
          lastBarRef.current = bar

          // price alerts: fire when the close crosses a drawn alert level
          if (prevClose != null) {
            for (const d of drawingsRef.current) {
              if (d.tool !== 'alert' || d.hidden) continue
              const price = d.points[0].price
              if (
                (prevClose < price && bar.close >= price) ||
                (prevClose > price && bar.close <= price)
              ) {
                setAlertHit({ price, dir: bar.close >= price ? 'up' : 'down' })
                break
              }
            }
          }

          const ps = priceSeriesRef.current
          const vol = volRef.current
          const type = chartTypeRef.current
          if (ps) {
            let data: unknown
            if (type === 'heikinashi') {
              let ha = haRef.current
              if (ha.length !== barsLenBefore) {
                ha = haBars(bars)
                haRef.current = ha
              } else if (appended) {
                ha.push(haOne(bar, ha[ha.length - 1] ?? null))
              } else if (ha.length) {
                ha[ha.length - 1] = haOne(bar, ha[ha.length - 2] ?? null)
              }
              data = ha.length ? candleData(ha[ha.length - 1]) : candleData(bar)
            } else if (type === 'hollow') {
              data = hollowBar(bar, colorsNow())
            } else if (type === 'columns') {
              const c = colorsNow()
              data = {
                time: toTs(bar.time),
                value: bar.close,
                color: bar.close >= bar.open ? c.up : c.down,
              }
            } else {
              data = type === 'candles' || type === 'bars' ? candleData(bar) : lineData(bar)
            }
            ps.update(data as never)
            if (type === 'points') syncMarkers()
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
    const selectedDrawing = selectedId ? (drawings.find((d) => d.id === selectedId) ?? null) : null
    // data window: indicator values at the crosshair / last-bar index
    const legendIdx =
      legend?.time != null && barsRef.current.length ? barIndex(barsRef.current, legend.time) : -1

    const handles = (pts: XY[], d: Drawing) =>
      selectedId === d.id
        ? pts.map((p, i) => (
            <circle key={`h${i}`} cx={p.x} cy={p.y} r={4} fill="#fff" stroke={d.color} strokeWidth={2} />
          ))
        : null

    /** Price → y in pane coordinates (null when off-scale). */
    const yOf = (price: number): number | null =>
      priceSeriesRef.current?.priceToCoordinate(price) ?? null

    /* --------------------------------------- session bands + volume profile */
    const visibleFrom = (() => {
      const chart = chartRef.current
      const bars = barsRef.current
      if (!chart || !bars.length) return null
      const r = chart.timeScale().getVisibleLogicalRange()
      if (!r) return null
      const from = Math.max(0, Math.floor(r.from))
      const to = Math.min(bars.length - 1, Math.ceil(r.to))
      return to >= from ? { from, to } : null
    })()
    const vrFrom = visibleFrom?.from ?? -1
    const vrTo = visibleFrom?.to ?? -1

    // Sampling keeps both overlays bounded (~3k iterations) even when the
    // whole series is visible after fit-content.
    const SAMPLE = 3000

    const sessionBands = React.useMemo(() => {
      if (!sessions || vrFrom < 0) return []
      const chart = chartRef.current
      const bars = barsRef.current
      if (!chart) return []
      const ts = chart.timeScale()
      const n = vrTo - vrFrom + 1
      const step = Math.max(1, Math.ceil(n / SAMPLE))
      const runs: { key: string; sess: number; i0: number; i1: number }[] = []
      let spacing = 8
      let prevX: number | null = null
      for (let i = vrFrom; i <= vrTo; i += step) {
        const x = ts.timeToCoordinate(toTs(bars[i].time))
        if (x == null) continue
        if (prevX != null) spacing = Math.abs(x - prevX) / step
        prevX = x
        const s = sessionIndex(bars[i].time)
        const day = Math.floor(bars[i].time / 86400)
        const key = `${day}:${s}`
        const last = runs[runs.length - 1]
        if (last && last.key === key) last.i1 = i
        else runs.push({ key, sess: s, i0: i, i1: i })
      }
      const half = spacing / 2
      const out: { x0: number; x1: number; fill: string; label: string; labelColor: string }[] = []
      for (const r of runs) {
        if (r.sess < 0) continue
        const xa = ts.timeToCoordinate(toTs(bars[r.i0].time))
        const xb = ts.timeToCoordinate(toTs(bars[r.i1].time))
        if (xa == null || xb == null) continue
        const def = SESSION_DEFS[r.sess]
        const x0 = xa - half
        const x1 = xb + half + (step > 1 ? spacing * (step - 1) : 0)
        out.push({
          x0,
          x1,
          fill: def.fill,
          label: x1 - x0 > 52 ? def.name : '',
          labelColor: def.label,
        })
      }
      return out
    }, [sessions, tick, vrFrom, vrTo, geom.pw, geom.paneH])

    const volProfile = React.useMemo(() => {
      if (!vprofile || vrFrom < 0) return []
      const bars = barsRef.current
      const ps = priceSeriesRef.current
      if (!ps) return []
      const n = vrTo - vrFrom + 1
      const step = Math.max(1, Math.ceil(n / SAMPLE))
      let lo = Infinity
      let hi = -Infinity
      for (let i = vrFrom; i <= vrTo; i += step) {
        const b = bars[i]
        if (b.low < lo) lo = b.low
        if (b.high > hi) hi = b.high
      }
      if (!(hi > lo)) return []
      const N = 24
      const span = (hi - lo) / N
      const buckets = new Array<number>(N).fill(0)
      for (let i = vrFrom; i <= vrTo; i += step) {
        const b = bars[i]
        const a = Math.max(0, Math.min(N - 1, Math.floor((b.low - lo) / span)))
        const z = Math.max(0, Math.min(N - 1, Math.floor((b.high - lo) / span)))
        const share = (b.volume * step) / (z - a + 1)
        for (let k = a; k <= z; k++) buckets[k] += share
      }
      let maxV = 0
      for (const v of buckets) if (v > maxV) maxV = v
      if (!(maxV > 0)) return []
      const maxW = Math.min(170, geom.pw * 0.22)
      const out: { y: number; w: number; h: number }[] = []
      for (let i = 0; i < N; i++) {
        if (!buckets[i]) continue
        const y = ps.priceToCoordinate(lo + (i + 0.5) * span)
        if (y == null) continue
        out.push({
          y,
          w: (buckets[i] / maxV) * maxW,
          h: Math.max(2, geom.paneH / N + 1),
        })
      }
      return out
    }, [vprofile, tick, vrFrom, vrTo, geom.pw, geom.paneH])

    const renderShape = (d: Drawing, isDraft = false): React.ReactNode => {
      const p0 = toScreen(d.points[0])
      if (!p0) return null
      const dash = isDraft ? { strokeDasharray: '6 4' } : {}
      const stroke = {
        stroke: d.color,
        strokeWidth: d.width ?? 2,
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

        case 'vline':
          return (
            <g key={key}>
              <line x1={p0.x} y1={0} x2={p0.x} y2={geom.paneH} {...stroke} />
              {handles([p0], d)}
            </g>
          )

        case 'cross':
          return (
            <g key={key}>
              <line x1={0} y1={p0.y} x2={geom.pw} y2={p0.y} {...stroke} />
              <line x1={p0.x} y1={0} x2={p0.x} y2={geom.paneH} {...stroke} />
              {handles([p0], d)}
            </g>
          )

        case 'eline': {
          const p1 = toScreen(d.points[1])
          if (!p1) return null
          const [a, b] = lineEnds(p0, p1, geom.pw, geom.paneH)
          return (
            <g key={key}>
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} {...stroke} />
              {handles([p0, p1], d)}
            </g>
          )
        }

        case 'ellipse': {
          const p1 = toScreen(d.points[1])
          if (!p1) return null
          return (
            <g key={key}>
              <ellipse
                cx={(p0.x + p1.x) / 2}
                cy={(p0.y + p1.y) / 2}
                rx={Math.abs(p1.x - p0.x) / 2}
                ry={Math.abs(p1.y - p0.y) / 2}
                {...stroke}
              />
              {handles([p0, p1], d)}
            </g>
          )
        }

        case 'brush': {
          const pts = d.points
            .map((p) => toScreen(p))
            .filter((p): p is XY => p !== null)
          if (pts.length < 2) return null
          const path = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ')
          return (
            <g key={key}>
              <path d={path} {...stroke} />
            </g>
          )
        }

        case 'measure': {
          const p1 = toScreen(d.points[1])
          if (!p1) return null
          const bars = barsRef.current
          const i1 = barIndex(bars, d.points[0].time)
          const i2 = barIndex(bars, d.points[1].time)
          const nBars = Math.abs(i2 - i1)
          const dp = d.points[1].price - d.points[0].price
          const pct = d.points[0].price ? (dp / d.points[0].price) * 100 : 0
          const sign = dp >= 0 ? '+' : ''
          const label = `${sign}${dp.toFixed(digits)} (${sign}${pct.toFixed(2)}%) · ${nBars} bars`
          const mx = (p0.x + p1.x) / 2
          const my = (p0.y + p1.y) / 2
          return (
            <g key={key}>
              <line
                x1={p0.x}
                y1={p0.y}
                x2={p1.x}
                y2={p1.y}
                stroke={d.color}
                strokeWidth={d.width ?? 2}
                strokeDasharray="5 3"
                fill="none"
              />
              <rect
                x={mx - 6}
                y={my - 22}
                width={label.length * 5.6 + 12}
                height={15}
                rx={3}
                fill={t.bg}
                fillOpacity={0.85}
                stroke={d.color}
                strokeWidth={1}
              />
              <text x={mx} y={my - 11} fontSize={10} fontWeight={600} fill={d.color} textAnchor="middle">
                {label}
              </text>
              {handles([p0, p1], d)}
            </g>
          )
        }

        case 'longpos':
        case 'shortpos': {
          const p1 = toScreen(d.points[1])
          if (!p1) return null
          const long = d.tool === 'longpos'
          const entry = d.points[0].price
          const second = d.points[1].price
          let stop: number
          let target: number
          if (long) {
            if (second < entry) {
              stop = second
              target = entry + 2 * (entry - stop)
            } else {
              target = second
              stop = entry - 2 * (target - entry)
            }
          } else {
            if (second > entry) {
              stop = second
              target = entry - 2 * (stop - entry)
            } else {
              target = second
              stop = entry + 2 * (entry - target)
            }
          }
          const yS = yOf(stop)
          const yT = yOf(target)
          if (yS == null || yT == null) return null
          const x = Math.min(p0.x, p1.x)
          const w = Math.max(10, Math.abs(p1.x - p0.x))
          const yE = p0.y
          const profitY0 = Math.min(yE, yT)
          const profitY1 = Math.max(yE, yT)
          const lossY0 = Math.min(yE, yS)
          const lossY1 = Math.max(yE, yS)
          const pctT = entry ? ((target - entry) / entry) * 100 : 0
          const pctS = entry ? ((stop - entry) / entry) * 100 : 0
          const sign = (v: number) => (v >= 0 ? '+' : '')
          return (
            <g key={key}>
              <rect
                x={x}
                y={profitY0}
                width={w}
                height={Math.max(1, profitY1 - profitY0)}
                fill="#26a69a"
                fillOpacity={0.12}
                stroke="#26a69a"
                strokeWidth={1}
                {...dash}
              />
              <rect
                x={x}
                y={lossY0}
                width={w}
                height={Math.max(1, lossY1 - lossY0)}
                fill="#ef5350"
                fillOpacity={0.12}
                stroke="#ef5350"
                strokeWidth={1}
                {...dash}
              />
              <line x1={x} y1={yE} x2={x + w} y2={yE} stroke={d.color} strokeWidth={1.5} />
              <text x={x + 5} y={Math.min(profitY1, lossY0) - 4} fontSize={9.5} fontWeight={600} fill="#26a69a" stroke={t.bg} strokeWidth={2.5} paintOrder="stroke">
                {`TP ${target.toFixed(digits)} (${sign(pctT)}${pctT.toFixed(2)}%)`}
              </text>
              <text x={x + 5} y={Math.max(profitY0, lossY1) + 11} fontSize={9.5} fontWeight={600} fill="#ef5350" stroke={t.bg} strokeWidth={2.5} paintOrder="stroke">
                {`SL ${stop.toFixed(digits)} (${sign(pctS)}${pctS.toFixed(2)}%)`}
              </text>
              <text x={x + w / 2} y={yE - 4} fontSize={9.5} fontWeight={700} fill={d.color} textAnchor="middle" stroke={t.bg} strokeWidth={2.5} paintOrder="stroke">
                {`${long ? 'Long' : 'Short'} · R:R 1:2`}
              </text>
              {handles([p0, p1], d)}
            </g>
          )
        }

        case 'alert': {
          const price = d.points[0].price
          return (
            <g key={key}>
              <line
                x1={0}
                y1={p0.y}
                x2={geom.pw}
                y2={p0.y}
                stroke={d.color}
                strokeWidth={2}
                strokeDasharray="9 5"
                fill="none"
              />
              <path
                d={`M2,${p0.y - 6} L14,${p0.y} L2,${p0.y + 6} Z`}
                fill={d.color}
                fillOpacity={0.9}
              />
              <text
                x={18}
                y={p0.y - 5}
                fontSize={9.5}
                fontWeight={700}
                fill={d.color}
                stroke={t.bg}
                strokeWidth={2.5}
                paintOrder="stroke"
              >
                {`Alert ${fmt(price)}`}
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
      <div className="flex h-full w-full flex-col overflow-hidden">
        <div
          ref={rootRef}
          onContextMenu={onRootContext}
          className={cn('relative min-h-0 flex-1 overflow-hidden', tool !== 'cursor' && 'cursor-crosshair')}
        >
        <div ref={containerRef} className="absolute inset-0" />

        {/* symbol + interval watermark (TradingView) */}
        <div
          className="chart-watermark pointer-events-none absolute left-16 top-20 z-[5] select-none font-sans leading-none"
          aria-hidden="true"
        >
          <div
            className="text-[42px] font-bold tracking-tight"
            style={{ color: t.text, opacity: 0.16 }}
          >
            {symbol}
          </div>
          <div
            className="mt-1.5 text-[22px] font-semibold tracking-wide"
            style={{ color: t.text, opacity: 0.13 }}
          >
            {tfLabel}
          </div>
        </div>

        {/* drawing layer — clipped to the plot so shift-zone shapes stop at
            the price scale instead of drawing over it */}
        <svg
          className="pointer-events-none absolute left-0 z-10"
          style={{ top: geom.paneTop, height: geom.paneH, width: geom.pw }}
        >
          {sessionBands.map((b, i) => (
            <g key={`sb${i}`}>
              <rect x={b.x0} y={0} width={Math.max(0, b.x1 - b.x0)} height={geom.paneH} fill={b.fill} />
              {b.label ? (
                <text x={b.x0 + 4} y={11} fontSize={9} fontWeight={700} fill={b.labelColor}>
                  {b.label}
                </text>
              ) : null}
            </g>
          ))}
          {volProfile.map((b, i) => (
            <rect
              key={`vp${i}`}
              x={geom.pw - b.w}
              y={b.y - b.h / 2}
              width={b.w}
              height={b.h}
              fill="rgba(41,98,255,0.22)"
              stroke="rgba(41,98,255,0.45)"
              strokeWidth={0.5}
            />
          ))}
          {drawings.map((d) => (d.hidden ? null : renderShape(d)))}
          {draft
            ? renderShape(
                {
                  id: 'draft',
                  tool: draft.tool,
                  points: draft.pts ?? [draft.from, draft.to],
                  color: draft.color,
                },
                true,
              )
            : null}
        </svg>

        {/* price-alert toast */}
        {alertHit ? (
          <div
            data-chart-ui
            className={cn(
              'absolute left-1/2 top-11 z-40 flex -translate-x-1/2 items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold shadow-xl backdrop-blur',
              alertHit.dir === 'up'
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                : 'border-red-500/50 bg-red-500/15 text-red-600 dark:text-red-400',
            )}
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
              <path d="M6 16v-5a6 6 0 0112 0v5l2 2H4z" />
              <path d="M10 21h4" />
            </svg>
            {`Alert: ${symbol} crossed ${fmt(alertHit.price)} (${alertHit.dir === 'up' ? 'above' : 'below'})`}
          </div>
        ) : null}

        {/* object tree */}
        {showTree ? (
          <div
            data-chart-ui
            className={cn(
              'object-tree absolute right-1.5 top-11 z-30 w-60 overflow-hidden rounded-lg border shadow-xl backdrop-blur',
              'border-zinc-200 bg-white/95 dark:border-zinc-700 dark:bg-zinc-900/95',
            )}
          >
            <div className="flex items-center justify-between border-b border-zinc-200 px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
              Object tree
              <button
                type="button"
                title="Close object tree"
                aria-label="Close object tree"
                onClick={() => setShowTree(false)}
                className="flex h-4 w-4 items-center justify-center rounded text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              >
                <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round">
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto px-1 py-1">
              <div className="px-2 pb-1 text-[10px] font-bold uppercase text-zinc-400 dark:text-zinc-500">
                Indicators
              </div>
              {activeIds.length === 0 ? (
                <div className="px-2 pb-1.5 text-[11px] text-zinc-400">None</div>
              ) : (
                activeIds.map((id) => (
                  <div
                    key={id}
                    className="flex items-center gap-1 rounded px-2 py-1 text-xs text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
                  >
                    <button
                      type="button"
                      onClick={() => toggleIndicator(id)}
                      className="flex flex-1 items-center gap-2 truncate text-left"
                    >
                      <span className="h-0.5 w-4 shrink-0 rounded-full" style={{ backgroundColor: indColor(id) }} />
                      <span className="flex-1 truncate">{indLabel(id)}</span>
                      <span className="text-[10px] text-zinc-400">on</span>
                    </button>
                    <button
                      type="button"
                      title="Indicator settings"
                      aria-label="Indicator settings"
                      onClick={() => setIndSettings(id)}
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-zinc-400 hover:bg-zinc-200 hover:text-zinc-700 dark:hover:bg-zinc-700 dark:hover:text-zinc-200"
                    >
                      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="3" />
                        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.08a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                      </svg>
                    </button>
                  </div>
                ))
              )}
              <div className="mt-1.5 border-t border-zinc-200 px-2 pb-1 pt-1.5 text-[10px] font-bold uppercase text-zinc-400 dark:border-zinc-700 dark:text-zinc-500">
                Drawings ({drawings.length})
              </div>
              {drawings.length === 0 ? (
                <div className="px-2 pb-1.5 text-[11px] text-zinc-400">None</div>
              ) : (
                [...drawings].reverse().map((d) => (
                  <div
                    key={d.id}
                    className={cn(
                      'group flex items-center gap-1.5 rounded px-2 py-1 text-xs',
                      selectedId === d.id
                        ? 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300'
                        : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800',
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedId(d.id)}
                      className="flex flex-1 items-center gap-2 truncate text-left"
                    >
                      <span className="h-2.5 w-2.5 shrink-0 rounded-sm border" style={{ borderColor: d.color, backgroundColor: d.color }} />
                      <span className="truncate">
                        {d.tool === 'text' && d.text ? `"${d.text}"` : TOOL_LABELS[d.tool]}
                      </span>
                    </button>
                    <button
                      type="button"
                      title={d.hidden ? 'Show' : 'Hide'}
                      aria-label={d.hidden ? 'Show drawing' : 'Hide drawing'}
                      onClick={() => toggleHidden(d.id)}
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-zinc-400 hover:bg-zinc-200 hover:text-zinc-700 dark:hover:bg-zinc-700 dark:hover:text-zinc-200"
                    >
                      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={1.8}>
                        <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z" />
                        <circle cx="12" cy="12" r="2.5" />
                        {d.hidden ? <path d="M4 20L20 4" /> : null}
                      </svg>
                    </button>
                    <button
                      type="button"
                      title="Delete"
                      aria-label="Delete drawing"
                      onClick={() => {
                        clearRedo()
                        setDrawings((prev) => prev.filter((x) => x.id !== d.id))
                        if (selectedId === d.id) setSelectedId(null)
                      }}
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-zinc-400 hover:bg-red-100 hover:text-red-600 dark:hover:bg-red-500/20 dark:hover:text-red-400"
                    >
                      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round">
                        <path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13" />
                      </svg>
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        ) : null}

        {/* selected-drawing property bar (TradingView) */}
        {selectedDrawing ? (
          <div
            data-chart-ui
            className="chart-props absolute left-1/2 top-11 z-30 flex -translate-x-1/2 items-center gap-1 rounded-lg border border-zinc-200/80 bg-white/90 px-1.5 py-1 shadow-sm backdrop-blur dark:border-zinc-700/70 dark:bg-zinc-900/90"
          >
            {DRAWING_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                title={`Color ${c}`}
                aria-label={`Drawing color ${c}`}
                onClick={() => patchDrawing(selectedDrawing.id, { color: c })}
                className={cn(
                  'h-4 w-4 shrink-0 rounded-full border-2 transition-transform hover:scale-110',
                  selectedDrawing.color === c
                    ? 'border-zinc-800 scale-110 dark:border-zinc-100'
                    : 'border-transparent',
                )}
                style={{ backgroundColor: c }}
              />
            ))}
            <div className="mx-1 h-5 w-px bg-zinc-200 dark:bg-zinc-700" />
            {[1, 2, 3, 4].map((w) => (
              <button
                key={w}
                type="button"
                title={`Line width ${w}`}
                aria-label={`Line width ${w}`}
                onClick={() => patchDrawing(selectedDrawing.id, { width: w })}
                className={cn(
                  'flex h-6 w-6 shrink-0 items-center justify-center rounded-md transition-colors',
                  'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800',
                  (selectedDrawing.width ?? 2) === w &&
                    'bg-blue-600 text-white hover:bg-blue-500 dark:bg-blue-600 dark:hover:bg-blue-500',
                )}
              >
                <span className="block rounded-full bg-current" style={{ width: 13, height: w + 1 }} />
              </button>
            ))}
            <div className="mx-1 h-5 w-px bg-zinc-200 dark:bg-zinc-700" />
            <button
              type="button"
              title="Lock drawing"
              aria-label="Lock drawing"
              aria-pressed={selectedDrawing.locked === true}
              onClick={() => patchDrawing(selectedDrawing.id, { locked: selectedDrawing.locked !== true })}
              className={cn(
                'flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors',
                'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800',
                selectedDrawing.locked === true &&
                  'bg-blue-600 text-white hover:bg-blue-500 dark:bg-blue-600 dark:hover:bg-blue-500',
              )}
            >
              <svg viewBox="0 0 24 24" className="h-[17px] w-[17px]" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round">
                <rect x="5" y="11" width="14" height="9" rx="1.5" />
                <path d="M8 11V8a4 4 0 018 0v3" />
                {selectedDrawing.locked === true ? <path d="M12 14.5v2.5" /> : null}
              </svg>
            </button>
            <button
              type="button"
              title="Clone drawing"
              aria-label="Clone drawing"
              onClick={cloneSelected}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-zinc-600 transition-colors hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
            >
              <svg viewBox="0 0 24 24" className="h-[17px] w-[17px]" fill="none" stroke="currentColor" strokeWidth={1.7}>
                <rect x="9" y="9" width="11" height="11" rx="1.5" />
                <path d="M15 9V5.5A1.5 1.5 0 0013.5 4h-8A1.5 1.5 0 004 5.5v8A1.5 1.5 0 005.5 15H9" />
              </svg>
            </button>
            <button
              type="button"
              title={selectedDrawing.hidden ? 'Show drawing' : 'Hide drawing'}
              aria-label={selectedDrawing.hidden ? 'Show drawing' : 'Hide drawing'}
              onClick={() => toggleHidden(selectedDrawing.id)}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-zinc-600 transition-colors hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
            >
              <svg viewBox="0 0 24 24" className="h-[17px] w-[17px]" fill="none" stroke="currentColor" strokeWidth={1.7}>
                <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z" />
                <circle cx="12" cy="12" r="2.5" />
                {selectedDrawing.hidden ? <path d="M4 20L20 4" /> : null}
              </svg>
            </button>
            <button
              type="button"
              title="Delete drawing"
              aria-label="Delete drawing"
              onClick={deleteSelected}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-zinc-600 transition-colors hover:bg-red-100 hover:text-red-600 dark:text-zinc-400 dark:hover:bg-red-500/20 dark:hover:text-red-400"
            >
              <svg viewBox="0 0 24 24" className="h-[17px] w-[17px]" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round">
                <path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13" />
              </svg>
            </button>
          </div>
        ) : null}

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
              'pointer-events-none absolute left-14 top-11 z-10 flex flex-col gap-1 rounded-md px-2 py-1 font-mono text-[11px] backdrop-blur-sm',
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
            {activeIds.length > 0 && legend ? (
              <div className="legend-inds pointer-events-auto flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-zinc-500/20 pt-1">
                {activeIds.map((id) => {
                  const st = indStateRef.current.get(id)
                  const vals = st && legendIdx >= 0 ? valueAt(id, st.arrays, legendIdx) : null
                  const subs = INDICATOR_SUBS[id]
                  return (
                    <span key={id} className="flex items-baseline gap-1.5">
                      <button
                        type="button"
                        title="Indicator settings"
                        data-chart-ui
                        onClick={() => setIndSettings(id)}
                        style={{ color: indColor(id) }}
                        className="font-sans text-[10px] font-semibold tracking-wide hover:underline"
                      >
                        {indLabel(id)}
                      </button>
                      {vals ? (
                        <span className="flex items-baseline gap-1.5 tabular-nums">
                          {subs.map((sub) => (
                            <span key={sub.key} className={t.label}>
                              {subs.length > 1 ? `${sub.title} ` : ''}
                              {fmtInd(vals[sub.key])}
                            </span>
                          ))}
                        </span>
                      ) : null}
                    </span>
                  )
                })}
              </div>
            ) : activeIds.length > 0 ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-zinc-500/20 pt-1">
                {activeIds.map((id) => (
                  <span
                    key={id}
                    style={{ color: indColor(id) }}
                    className="font-sans text-[10px] font-semibold tracking-wide"
                  >
                    {indLabel(id)}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        {/* right-click context menu (TradingView) */}
        {ctx ? (
          <>
            <div
              data-chart-ui
              className="fixed inset-0 z-40"
              onPointerDown={() => setCtx(null)}
              onContextMenu={(e) => {
                e.preventDefault()
                setCtx(null)
              }}
            />
            <div
              data-chart-ui
              className="fixed z-50 w-52 overflow-hidden rounded-lg border border-zinc-200 bg-white/95 py-1 shadow-xl backdrop-blur dark:border-zinc-700 dark:bg-zinc-900/95"
              style={{
                left: Math.min(ctx.x, window.innerWidth - 220),
                top: Math.min(ctx.y, window.innerHeight - 190),
              }}
            >
              <CtxItem
                onClick={() => {
                  setCtx(null)
                  fitChart()
                }}
              >
                Reset chart view
              </CtxItem>
              <CtxItem onClick={() => ctxAdd('hline')}>Add horizontal line</CtxItem>
              <CtxItem onClick={() => ctxAdd('alert')}>Add price alert</CtxItem>
              <CtxItem
                onClick={() => {
                  void navigator.clipboard?.writeText(ctx.price.toFixed(digits))
                  setCtx(null)
                }}
              >
                Copy price {ctx.price.toFixed(digits)}
              </CtxItem>
              <div className="my-1 h-px bg-zinc-200 dark:bg-zinc-700" />
              <CtxItem
                danger
                onClick={() => {
                  setCtx(null)
                  clearDrawings()
                }}
              >
                Remove all drawings
              </CtxItem>
            </div>
          </>
        ) : null}

        {/* indicator settings dialog (TradingView gear) */}
        {indSettings ? (
          <>
            <div
              data-chart-ui
              className="fixed inset-0 z-40 bg-black/10 dark:bg-black/30"
              onPointerDown={() => setIndSettings(null)}
            />
            <div
              data-chart-ui
              role="dialog"
              aria-label={`${indLabel(indSettings)} settings`}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault()
                  e.stopPropagation()
                  setIndSettings(null)
                }
              }}
              className="fixed left-1/2 top-1/2 z-50 w-72 -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-lg border border-zinc-200 bg-white shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
            >
              <div className="flex items-center justify-between border-b border-zinc-200 px-3 py-2 text-xs font-semibold text-zinc-700 dark:border-zinc-700 dark:text-zinc-200">
                {indLabel(indSettings)}
                <button
                  type="button"
                  title="Close settings"
                  aria-label="Close settings"
                  onClick={() => setIndSettings(null)}
                  className="flex h-4 w-4 items-center justify-center rounded text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                >
                  <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round">
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              </div>
              <div className="space-y-2 px-3 py-3">
                {INDICATOR_PARAMS[indSettings].map((def) => (
                  <label key={def.key} className="flex items-center justify-between gap-3 text-xs">
                    <span className="text-zinc-600 dark:text-zinc-300">{def.label}</span>
                    <input
                      type="number"
                      data-chart-ui
                      aria-label={def.label}
                      min={def.min}
                      max={def.max}
                      step={def.step}
                      value={indParams[indSettings]?.[def.key] ?? def.def}
                      onChange={(e) => {
                        const raw = e.target.value
                        if (raw === '') return // allow clearing while typing
                        const v = Number(raw)
                        if (!Number.isFinite(v)) return
                        const clamped = Math.min(def.max, Math.max(def.min, v))
                        setIndParams((prev) => ({
                          ...prev,
                          [indSettings]: { ...prev[indSettings], [def.key]: clamped },
                        }))
                      }}
                      className="w-20 rounded border border-zinc-300 bg-white px-1.5 py-1 text-right text-xs tabular-nums text-zinc-800 outline-none focus:border-blue-500 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
                    />
                  </label>
                ))}
                {INDICATOR_PARAMS[indSettings].length === 0 ? (
                  <div className="text-xs text-zinc-400">No editable parameters</div>
                ) : null}
                <div className="pt-1">
                  <div className="pb-1.5 text-xs text-zinc-600 dark:text-zinc-300">Color</div>
                  <div className="flex flex-wrap gap-1.5">
                    {IND_COLOR_PALETTE.map((c) => (
                      <button
                        key={c}
                        type="button"
                        title={`Indicator color ${c}`}
                        aria-label={`Indicator color ${c}`}
                        onClick={() => setIndColors((prev) => ({ ...prev, [indSettings]: c }))}
                        className={cn(
                          'h-5 w-5 rounded-full border-2 transition-transform hover:scale-110',
                          indColor(indSettings) === c
                            ? 'border-zinc-800 dark:border-zinc-100'
                            : 'border-transparent',
                        )}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between border-t border-zinc-200 px-3 py-2 dark:border-zinc-700">
                <button
                  type="button"
                  onClick={() => {
                    const id = indSettings
                    setIndParams((prev) => {
                      const next = { ...prev }
                      delete next[id]
                      return next
                    })
                    setIndColors((prev) => {
                      const next = { ...prev }
                      delete next[id]
                      return next
                    })
                  }}
                  className="text-xs text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
                >
                  Reset
                </button>
                <button
                  type="button"
                  onClick={() => setIndSettings(null)}
                  className="rounded bg-blue-600 px-3 py-1 text-xs font-medium text-white hover:bg-blue-500"
                >
                  Done
                </button>
              </div>
            </div>
          </>
        ) : null}

        {/* chart settings dialog (CandleLab-style appearance) */}
        {dispOpen ? (
          <>
            <div
              data-chart-ui
              className="fixed inset-0 z-40 bg-black/10 dark:bg-black/30"
              onPointerDown={() => setDispOpen(false)}
            />
            <div
              data-chart-ui
              role="dialog"
              aria-label="Chart settings"
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault()
                  e.stopPropagation()
                  setDispOpen(false)
                }
              }}
              className="fixed left-1/2 top-1/2 z-50 w-80 -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-lg border border-zinc-200 bg-white shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
            >
              <div className="flex items-center justify-between border-b border-zinc-200 px-3 py-2 text-xs font-semibold text-zinc-700 dark:border-zinc-700 dark:text-zinc-200">
                Chart settings
                <button
                  type="button"
                  title="Close chart settings"
                  aria-label="Close chart settings"
                  onClick={() => setDispOpen(false)}
                  className="flex h-4 w-4 items-center justify-center rounded text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                >
                  <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round">
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              </div>
              <div className="space-y-2 px-3 py-3 text-xs">
                <label className="flex items-center justify-between gap-3">
                  <span className="text-zinc-600 dark:text-zinc-300">Monochrome chart</span>
                  <input
                    type="checkbox"
                    data-chart-ui
                    aria-label="Monochrome chart"
                    checked={disp.mono}
                    onChange={(e) => setMono(e.target.checked)}
                    className="h-3.5 w-3.5 accent-blue-600"
                  />
                </label>
                <div className="h-px bg-zinc-200 dark:bg-zinc-700" />
                {DISPLAY_COLOR_FIELDS.map(([k, label]) => (
                  <label key={k} className="flex items-center justify-between gap-3">
                    <span className="text-zinc-600 dark:text-zinc-300">{label}</span>
                    <input
                      type="color"
                      data-chart-ui
                      aria-label={label}
                      value={displayColor(k)}
                      onChange={(e) => setDisplayColor(k, e.target.value)}
                      className="h-5 w-10 cursor-pointer rounded border border-zinc-300 bg-white p-0 dark:border-zinc-600 dark:bg-zinc-800"
                    />
                  </label>
                ))}
                <div className="h-px bg-zinc-200 dark:bg-zinc-700" />
                {DISPLAY_TOGGLE_FIELDS.map(([k, label]) => (
                  <label key={k} className="flex items-center justify-between gap-3">
                    <span className="text-zinc-600 dark:text-zinc-300">{label}</span>
                    <input
                      type="checkbox"
                      data-chart-ui
                      aria-label={label}
                      checked={disp[k]}
                      onChange={() => toggleDisplay(k)}
                      className="h-3.5 w-3.5 accent-blue-600"
                    />
                  </label>
                ))}
                <div className="flex items-center justify-between gap-3 pt-0.5">
                  <span className="text-zinc-600 dark:text-zinc-300">Snapping</span>
                  <select
                    data-chart-ui
                    aria-label="Snapping"
                    value={magnet ? 'on' : 'off'}
                    onChange={(e) => setMagnet(e.target.value === 'on')}
                    className="rounded border border-zinc-300 bg-white px-1.5 py-1 text-xs text-zinc-800 outline-none focus:border-blue-500 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
                  >
                    <option value="off">Off</option>
                    <option value="on">Snap to OHLC</option>
                  </select>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-zinc-600 dark:text-zinc-300">Price scale</span>
                  <select
                    data-chart-ui
                    aria-label="Price scale mode"
                    value={scaleMode}
                    onChange={(e) => setScaleMode(e.target.value as ScaleMode)}
                    className="rounded border border-zinc-300 bg-white px-1.5 py-1 text-xs text-zinc-800 outline-none focus:border-blue-500 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
                  >
                    {(Object.keys(SCALE_LABELS) as ScaleMode[]).map((m) => (
                      <option key={m} value={m}>
                        {SCALE_LABELS[m]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex items-center justify-between border-t border-zinc-200 px-3 py-2 dark:border-zinc-700">
                <button
                  type="button"
                  onClick={() => {
                    setDisp({ ...DEFAULT_DISPLAY })
                    setColor(DRAWING_COLORS[0])
                  }}
                  className="text-xs text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
                >
                  Restore defaults
                </button>
                <button
                  type="button"
                  onClick={() => setDispOpen(false)}
                  className="rounded bg-blue-600 px-3 py-1 text-xs font-medium text-white hover:bg-blue-500"
                >
                  Done
                </button>
              </div>
            </div>
          </>
        ) : null}

        <ChartToolbar
          tool={tool}
          onTool={setTool}
          color={color}
          onColor={setColor}
          onUndo={undo}
          onRedo={redo}
          canRedo={redoCount > 0}
          onDeleteSelected={deleteSelected}
          onClear={clearDrawings}
          hasSelection={hasSelection}
          chartType={chartType}
          onChartType={setChartType}
          indicators={indicators}
          onToggleIndicator={toggleIndicator}
          labelFor={indLabel}
          colorFor={indColor}
          scaleMode={scaleMode}
          onScaleMode={setScaleMode}
          onFit={fitChart}
          onSettings={() => setDispOpen(true)}
          onScreenshot={screenshot}
          magnet={magnet}
          onToggleMagnet={() => setMagnet((m) => !m)}
          sessions={sessions}
          onToggleSessions={() => setSessions((s) => !s)}
          vprofile={vprofile}
          onToggleVprofile={() => setVprofile((v) => !v)}
          showTree={showTree}
          onToggleTree={() => setShowTree((s) => !s)}
          templates={templates.map((x) => ({ id: x.id, name: x.name }))}
          onSaveTemplate={saveTemplate}
          onApplyTemplate={applyTemplate}
          onDeleteTemplate={deleteTemplate}
        />
        </div>

        {/* footer bar — quick ranges, scale modes, UTC clock (CandleLab) */}
        <div
          className={cn(
            'chart-status flex h-5 shrink-0 items-center justify-between border-t px-2 text-[10px] backdrop-blur',
            'border-zinc-200/70 bg-white/85 text-zinc-500',
            'dark:border-zinc-700/60 dark:bg-zinc-900/85 dark:text-zinc-400',
          )}
        >
          <span className="flex items-center gap-2 overflow-hidden tabular-nums">
            <span className="shrink-0">
              {fmtStamp(legend?.time ?? lastBarRef.current?.time ?? 0)} UTC
            </span>
            <span className="shrink-0 opacity-40">·</span>
            <span className="flex shrink-0 items-center gap-0.5" data-chart-ui>
              {FOOTER_RANGES.map((r) => (
                <button
                  key={r.title}
                  type="button"
                  title={r.title}
                  onClick={() => setRange(r.days)}
                  className="rounded px-1 font-bold hover:bg-zinc-200 hover:text-zinc-800 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                >
                  {r.label}
                </button>
              ))}
            </span>
            <span className="shrink-0 opacity-40">·</span>
            <span className="shrink-0">
              {barsRef.current.length.toLocaleString('en-US')} bars
            </span>
            <span className="shrink-0 opacity-40">·</span>
            <span className="shrink-0">{tfLabel}</span>
            <span className="shrink-0 opacity-40">·</span>
            <span className="shrink-0">{symbol}</span>
            <span className="shrink-0 rounded bg-amber-500/15 px-1 py-px font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
              replay
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-1.5 tabular-nums" data-chart-ui>
            <button
              type="button"
              title="Scale percent"
              onClick={() => setScaleMode('percent')}
              className={cn(
                'rounded px-1 font-bold hover:bg-zinc-200 hover:text-zinc-800 dark:hover:bg-zinc-800 dark:hover:text-zinc-100',
                scaleMode === 'percent' && 'bg-blue-500/15 text-blue-600 dark:text-blue-400',
              )}
            >
              %
            </button>
            <button
              type="button"
              title="Scale log"
              onClick={() => setScaleMode('log')}
              className={cn(
                'rounded px-1 font-bold hover:bg-zinc-200 hover:text-zinc-800 dark:hover:bg-zinc-800 dark:hover:text-zinc-100',
                scaleMode === 'log' && 'bg-blue-500/15 text-blue-600 dark:text-blue-400',
              )}
            >
              Log
            </button>
            <button
              type="button"
              title="Scale auto"
              onClick={() => setScaleMode('normal')}
              className={cn(
                'rounded px-1 font-bold hover:bg-zinc-200 hover:text-zinc-800 dark:hover:bg-zinc-800 dark:hover:text-zinc-100',
                scaleMode === 'normal' && 'bg-blue-500/15 text-blue-600 dark:text-blue-400',
              )}
            >
              Auto
            </button>
            <span className="opacity-40">·</span>
            <UtcClock />
          </span>
        </div>
      </div>
    )
  },
)

export default TradingChart
