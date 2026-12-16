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
  | 'hline'
  | 'rect'
  | 'fib'
  | 'arrow'
  | 'text'

export type ShapeTool = Exclude<DrawingTool, 'cursor'>

export const SHAPE_TOOLS: ShapeTool[] = ['trend', 'ray', 'hline', 'rect', 'fib', 'arrow', 'text']

export const TOOL_LABELS: Record<DrawingTool, string> = {
  cursor: 'Cursor (select / move)',
  trend: 'Trend line',
  ray: 'Ray',
  hline: 'Horizontal line',
  rect: 'Rectangle',
  fib: 'Fib retracement',
  arrow: 'Arrow',
  text: 'Text note',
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
  /** 1 point (hline, text), 2 points (everything else). */
  points: Pt[]
  color: string
  text?: string
}

export type ChartType = 'candles' | 'bars' | 'line' | 'area' | 'baseline'
export const CHART_TYPES: ChartType[] = ['candles', 'bars', 'line', 'area', 'baseline']

export const CHART_TYPE_LABELS: Record<ChartType, string> = {
  candles: 'Candles',
  bars: 'Bars',
  line: 'Line',
  area: 'Area',
  baseline: 'Baseline',
}

export type ScaleMode = 'normal' | 'log' | 'percent'

export const SCALE_LABELS: Record<ScaleMode, string> = {
  normal: 'Normal',
  log: 'Logarithmic',
  percent: 'Percentage',
}

/** Persisted per-session chart objects (drawings, indicators, type, scale). */
export interface ChartObjects {
  v: 1
  drawings: Drawing[]
  indicators: Partial<Record<IndicatorId, boolean>>
  chartType: ChartType
  scaleMode: ScaleMode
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
      chartType: CHART_TYPES.includes(o.chartType as ChartType) ? (o.chartType as ChartType) : 'candles',
      scaleMode: o.scaleMode === 'log' || o.scaleMode === 'percent' ? o.scaleMode : 'normal',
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
      return Math.abs(my - p0.y) <= 4

    case 'trend':
    case 'arrow': {
      const p1 = d.points[1] ? toScreen(d.points[1]) : null
      if (!p1) return false
      return distToSegment(mx, my, p0.x, p0.y, p1.x, p1.y) <= NEAR
    }

    case 'ray': {
      const p1 = d.points[1] ? toScreen(d.points[1]) : null
      if (!p1) return false
      const end = rayEnd(p0, p1, w, h)
      return distToSegment(mx, my, p0.x, p0.y, end.x, end.y) <= NEAR
    }

    case 'rect': {
      const p1 = d.points[1] ? toScreen(d.points[1]) : null
      if (!p1) return false
      const x0 = Math.min(p0.x, p1.x)
      const x1 = Math.max(p0.x, p1.x)
      const y0 = Math.min(p0.y, p1.y)
      const y1 = Math.max(p0.y, p1.y)
      const inBox = mx >= x0 - NEAR && mx <= x1 + NEAR && my >= y0 - NEAR && my <= y1 + NEAR
      if (!inBox) return false
      // only the outline grabs (the inside stays draggable for the chart)
      const nearEdge =
        distToSegment(mx, my, x0, y0, x1, y0) <= NEAR ||
        distToSegment(mx, my, x1, y0, x1, y1) <= NEAR ||
        distToSegment(mx, my, x1, y1, x0, y1) <= NEAR ||
        distToSegment(mx, my, x0, y1, x0, y0) <= NEAR
      return nearEdge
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
