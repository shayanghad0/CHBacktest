/**
 * Chart drawing objects (TradingView-style tools): model, per-session
 * persistence and screen-space geometry / hit-testing.
 *
 * Drawings store logical coordinates (epoch time + price) so they survive
 * zoom, pan and timeframe switches; rendering converts to screen pixels via
 * the chart's time/price scale.
 */

import type { IndicatorId } from './indicators'

export type DrawingTool =
  | 'cursor'
  | 'trend'
  | 'ray'
  | 'eline'
  | 'hline'
  | 'vline'
  | 'cross'
  | 'rect'
  | 'ellipse'
  | 'fib'
  | 'arrow'
  | 'brush'
  | 'text'
  | 'measure'
  | 'longpos'
  | 'shortpos'
  | 'alert'

export type ShapeTool = Exclude<DrawingTool, 'cursor'>

export const SHAPE_TOOLS: ShapeTool[] = [
  'trend',
  'ray',
  'eline',
  'hline',
  'vline',
  'cross',
  'rect',
  'ellipse',
  'fib',
  'arrow',
  'brush',
  'text',
  'measure',
  'longpos',
  'shortpos',
  'alert',
]

/** Tools that commit on a single click instead of a press-drag. */
export const ONE_POINT_TOOLS = new Set<ShapeTool>(['hline', 'vline', 'cross', 'alert'])

export const TOOL_LABELS: Record<DrawingTool, string> = {
  cursor: 'Cursor (select / move)',
  trend: 'Trend line',
  ray: 'Ray',
  eline: 'Extended line',
  hline: 'Horizontal line',
  vline: 'Vertical line',
  cross: 'Cross line',
  rect: 'Rectangle',
  ellipse: 'Ellipse',
  fib: 'Fib retracement',
  arrow: 'Arrow',
  brush: 'Brush',
  text: 'Text note',
  measure: 'Measure',
  longpos: 'Long position',
  shortpos: 'Short position',
  alert: 'Price alert',
}

export const DRAWING_COLORS = ['#2962ff', '#ef5350', '#26a69a', '#f59e0b', '#ab47bc']

/** TradingView default retracement levels. */
export const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1]

export interface Pt {
  time: number
  price: number
}

export interface Drawing {
  id: string
  tool: ShapeTool
  /** 1 point (hline, vline, cross, alert, text), 2 points (most), N points (brush). */
  points: Pt[]
  color: string
  text?: string
  /** Object-tree visibility toggle — hidden drawings render nothing. */
  hidden?: boolean
  /** Locked drawings can't be dragged (TradingView lock). */
  locked?: boolean
  /** Stroke width for line-like tools (1–4). */
  width?: number
}

export type ChartType =
  | 'candles'
  | 'hollow'
  | 'bars'
  | 'line'
  | 'step'
  | 'points'
  | 'area'
  | 'columns'
  | 'baseline'
  | 'heikinashi'
export const CHART_TYPES: ChartType[] = [
  'candles',
  'hollow',
  'bars',
  'line',
  'step',
  'points',
  'area',
  'columns',
  'baseline',
  'heikinashi',
]

export const CHART_TYPE_LABELS: Record<ChartType, string> = {
  candles: 'Candles',
  hollow: 'Hollow candles',
  bars: 'Bars',
  line: 'Line',
  step: 'Step line',
  points: 'Line with markers',
  area: 'Area',
  columns: 'Columns',
  baseline: 'Baseline',
  heikinashi: 'Heikin Ashi',
}

export type ScaleMode = 'normal' | 'log' | 'percent'

export const SCALE_LABELS: Record<ScaleMode, string> = {
  normal: 'Normal',
  log: 'Logarithmic',
  percent: 'Percentage',
}

/**
 * Chart appearance settings (CandleLab-style settings dialog).
 * Color fields are optional — `undefined` follows the active theme; the
 * monochrome preset writes its palette into the same fields so a manual
 * color edit while mono is on still takes effect immediately.
 */
export interface DisplaySettings {
  /** Monochrome preset applied (colors + volume captured in `priorPalette`). */
  mono: boolean
  upColor?: string
  downColor?: string
  bgColor?: string
  gridColor?: string
  /** Color assigned to newly drawn objects. */
  drawingColor?: string
  /** Snapshot taken when the monochrome preset was switched on. */
  priorPalette?: Partial<DisplaySettings>
  wicks: boolean
  volume: boolean
  grid: boolean
  crosshair: boolean
  /** Dashed last-price line + axis tag on the price series. */
  priceLine: boolean
  /** Empty space kept after the last bar. */
  space: boolean
  /** Keep the active drawing tool selected after placing a shape. */
  keepTool: boolean
}

export const DEFAULT_DISPLAY: DisplaySettings = {
  mono: false,
  wicks: true,
  volume: true,
  grid: true,
  crosshair: true,
  priceLine: true,
  space: true,
  keepTool: true,
}

const DISPLAY_COLOR_KEYS = ['upColor', 'downColor', 'bgColor', 'gridColor', 'drawingColor'] as const
const DISPLAY_BOOL_KEYS = [
  'wicks',
  'volume',
  'grid',
  'crosshair',
  'priceLine',
  'space',
  'keepTool',
] as const

/** Coerce persisted display settings; anything missing falls back to defaults. */
export function normalizeDisplay(raw: unknown): DisplaySettings {
  const d = (raw && typeof raw === 'object' ? raw : {}) as Partial<DisplaySettings>
  const out: DisplaySettings = { ...DEFAULT_DISPLAY }
  for (const k of DISPLAY_COLOR_KEYS) {
    const v = d[k]
    if (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v)) out[k] = v
  }
  if (typeof d.mono === 'boolean') out.mono = d.mono
  for (const k of DISPLAY_BOOL_KEYS) {
    const v = d[k]
    if (typeof v === 'boolean') out[k] = v
  }
  if (d.priorPalette && typeof d.priorPalette === 'object') {
    const p: Partial<DisplaySettings> = {}
    for (const k of DISPLAY_COLOR_KEYS) {
      const v = d.priorPalette[k]
      if (typeof v === 'string') p[k] = v
    }
    if (typeof d.priorPalette.volume === 'boolean') p.volume = d.priorPalette.volume
    out.priorPalette = p
  }
  return out
}

/** Persisted per-session chart objects (drawings, indicators, type, scale). */
export interface ChartObjects {
  v: 1
  drawings: Drawing[]
  indicators: Partial<Record<IndicatorId, boolean>>
  /** Per-indicator settings overrides (periods etc.), keyed by indicator id. */
  indParams?: Partial<Record<IndicatorId, Record<string, number>>>
  /** Per-indicator line color overrides, keyed by indicator id. */
  indColors?: Partial<Record<IndicatorId, string>>
  chartType: ChartType
  scaleMode: ScaleMode
  /** Snap drawings to OHLC. */
  magnet?: boolean
  /** Asia / London / New York session bands. */
  sessions?: boolean
  /** Visible-range volume profile overlay. */
  vprofile?: boolean
  /** Chart appearance (colors, toggles, monochrome preset). */
  display?: DisplaySettings
}

const STORE_PREFIX = 'xauusd-chart-objects-v1'
export const MAX_DRAWINGS = 200

const storeKey = (sessionId?: string) => `${STORE_PREFIX}:${sessionId ?? 'default'}`

export function loadChartObjects(sessionId?: string): ChartObjects | null {
  try {
    const raw = localStorage.getItem(storeKey(sessionId))
    if (!raw) return null
    const o = JSON.parse(raw) as Partial<ChartObjects>
    if (
      !o ||
      o.v !== 1 ||
      !Array.isArray(o.drawings) ||
      !o.drawings.every((d) => d && typeof d.id === 'string' && Array.isArray(d.points))
    ) {
      return null
    }
    return {
      v: 1,
      drawings: o.drawings,
      indicators: o.indicators ?? {},
      indParams: o.indParams && typeof o.indParams === 'object' ? o.indParams : {},
      indColors: o.indColors && typeof o.indColors === 'object' ? o.indColors : {},
      chartType: CHART_TYPES.includes(o.chartType as ChartType) ? (o.chartType as ChartType) : 'candles',
      scaleMode: o.scaleMode === 'log' || o.scaleMode === 'percent' ? o.scaleMode : 'normal',
      magnet: o.magnet === true,
      sessions: o.sessions === true,
      vprofile: o.vprofile === true,
      display: normalizeDisplay(o.display),
    }
  } catch {
    return null
  }
}

export function saveChartObjects(sessionId: string | undefined, o: ChartObjects): void {
  try {
    localStorage.setItem(storeKey(sessionId), JSON.stringify(o))
  } catch {
    /* quota / private mode — drawings just won't persist */
  }
}

let seq = 0
export function newDrawingId(): string {
  seq += 1
  return `d${Date.now().toString(36)}-${seq.toString(36)}`
}

/* ----------------------------------------------------------------- geometry */

export interface XY {
  x: number
  y: number
}

export type ToScreen = (p: Pt) => XY | null

export function distToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1
  const dy = y2 - y1
  const len2 = dx * dx + dy * dy
  if (len2 === 0) return Math.hypot(px - x1, py - y1)
  let t = ((px - x1) * dx + (py - y1) * dy) / len2
  t = Math.max(0, Math.min(1, t))
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy))
}

/** Extend a ray anchored at `a` through `b` out to the pane edge. */
export function rayEnd(a: XY, b: XY, w: number, h: number): XY {
  const dx = b.x - a.x
  const dy = b.y - a.y
  if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) return b
  let t = Number.POSITIVE_INFINITY
  if (dx > 0.001) t = Math.min(t, (w - a.x) / dx)
  else if (dx < -0.001) t = Math.min(t, -a.x / dx)
  if (dy > 0.001) t = Math.min(t, (h - a.y) / dy)
  else if (dy < -0.001) t = Math.min(t, -a.y / dy)
  if (!Number.isFinite(t) || t <= 0) t = 1
  return { x: a.x + dx * t, y: a.y + dy * t }
}

/** Endpoints of the infinite line through `a` and `b`, clipped to the pane. */
export function lineEnds(a: XY, b: XY, w: number, h: number): [XY, XY] {
  return [rayEnd(b, a, w, h), rayEnd(a, b, w, h)]
}

/** Bounding-box outline grab used by rect-like shapes. */
function boxNearEdge(mx: number, my: number, x0: number, y0: number, x1: number, y1: number): boolean {
  const inBox = mx >= x0 - NEAR && mx <= x1 + NEAR && my >= y0 - NEAR && my <= y1 + NEAR
  if (!inBox) return false
  // only the outline grabs (the inside stays draggable for the chart)
  return (
    distToSegment(mx, my, x0, y0, x1, y0) <= NEAR ||
    distToSegment(mx, my, x1, y0, x1, y1) <= NEAR ||
    distToSegment(mx, my, x1, y1, x0, y1) <= NEAR ||
    distToSegment(mx, my, x0, y1, x0, y0) <= NEAR
  )
}

/** Bounding box for a text drawing anchored at `origin` (baseline point). */
export function textBounds(text: string | undefined, origin: XY): { x: number; y: number; w: number; h: number } {
  const w = (text?.length ?? 4) * 7.2 + 10
  return { x: origin.x - 4, y: origin.y - 13, w, h: 17 }
}

const NEAR = 6

/**
 * Screen-space hit test (topmost first — callers iterate drawings in
 * reverse). `w`/`h` are the pane dimensions the drawing renders into.
 */
export function hitTestDrawing(
  d: Drawing,
  mx: number,
  my: number,
  toScreen: ToScreen,
  w: number,
  h: number,
): boolean {
  const p0 = d.points[0] ? toScreen(d.points[0]) : null
  if (!p0) return false

  switch (d.tool) {
    case 'hline':
    case 'alert':
      return Math.abs(my - p0.y) <= 4

    case 'vline':
      return Math.abs(mx - p0.x) <= 4

    case 'cross':
      return Math.abs(my - p0.y) <= 4 || Math.abs(mx - p0.x) <= 4

    case 'trend':
    case 'arrow':
    case 'measure': {
      const p1 = d.points[1] ? toScreen(d.points[1]) : null
      if (!p1) return false
      return distToSegment(mx, my, p0.x, p0.y, p1.x, p1.y) <= NEAR
    }

    case 'eline': {
      const p1 = d.points[1] ? toScreen(d.points[1]) : null
      if (!p1) return false
      const [a, b] = lineEnds(p0, p1, w, h)
      return distToSegment(mx, my, a.x, a.y, b.x, b.y) <= NEAR
    }

    case 'ray': {
      const p1 = d.points[1] ? toScreen(d.points[1]) : null
      if (!p1) return false
      const end = rayEnd(p0, p1, w, h)
      return distToSegment(mx, my, p0.x, p0.y, end.x, end.y) <= NEAR
    }

    case 'rect':
    case 'longpos':
    case 'shortpos': {
      const p1 = d.points[1] ? toScreen(d.points[1]) : null
      if (!p1) return false
      const x0 = Math.min(p0.x, p1.x)
      const x1 = Math.max(p0.x, p1.x)
      const y0 = Math.min(p0.y, p1.y)
      const y1 = Math.max(p0.y, p1.y)
      return boxNearEdge(mx, my, x0, y0, x1, y1)
    }

    case 'ellipse': {
      const p1 = d.points[1] ? toScreen(d.points[1]) : null
      if (!p1) return false
      const cx = (p0.x + p1.x) / 2
      const cy = (p0.y + p1.y) / 2
      const rx = Math.abs(p1.x - p0.x) / 2
      const ry = Math.abs(p1.y - p0.y) / 2
      if (rx < 2 || ry < 2) return false
      const nx = (mx - cx) / rx
      const ny = (my - cy) / ry
      const r = Math.hypot(nx, ny)
      // ring grab: |r−1| × radius approximates the distance to the outline
      return Math.abs(r - 1) * Math.min(rx, ry) <= NEAR
    }

    case 'brush': {
      const pts = d.points.map(toScreen).filter((p): p is XY => p !== null)
      if (pts.length < 2) return false
      for (let i = 1; i < pts.length; i++) {
        if (distToSegment(mx, my, pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y) <= NEAR) return true
      }
      return false
    }

    case 'fib': {
      const p1 = d.points[1] ? toScreen(d.points[1]) : null
      if (!p1) return false
      const xa = Math.min(p0.x, p1.x)
      const xb = Math.max(p0.x, p1.x)
      if (mx < xa - NEAR || mx > xb + NEAR) return false
      for (const level of FIB_LEVELS) {
        const y = p0.y + (p1.y - p0.y) * level
        if (Math.abs(my - y) <= 4) return true
      }
      return false
    }

    case 'text': {
      const b = textBounds(d.text || 'Text', p0)
      return mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h
    }
  }
}
