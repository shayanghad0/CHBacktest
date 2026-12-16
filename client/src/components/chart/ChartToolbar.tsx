"use client"

/**
 * TradingView-style chart controls:
 *  - left floating strip: drawing tools, color palette, undo / delete / clear
 *  - top-right cluster: chart type, indicators, price-scale mode, fit, camera
 */

import * as React from 'react'
import {
  CHART_TYPE_LABELS,
  CHART_TYPES,
  DRAWING_COLORS,
  SCALE_LABELS,
  TOOL_LABELS,
  type ChartType,
  type DrawingTool,
  type ScaleMode,
  type ShapeTool,
} from './drawings'
import { ALL_INDICATORS, INDICATOR_COLOR, INDICATOR_LABELS, type IndicatorId } from './indicators'
import { cn } from '@/lib/utils'

/* ------------------------------------------------------------------- icons */

function Ico({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={cn('h-[18px] w-[18px]', className)}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

const ToolIcon: Record<DrawingTool, React.ReactNode> = {
  cursor: (
    <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" aria-hidden="true">
      <path d="M5 3l6.6 16.2 2.2-6.4L20.2 10z" fill="currentColor" />
    </svg>
  ),
  trend: (
    <Ico>
      <path d="M4 19L20 5" />
      <circle cx="4" cy="19" r="2" fill="currentColor" stroke="none" />
      <circle cx="20" cy="5" r="2" fill="currentColor" stroke="none" />
    </Ico>
  ),
  ray: (
    <Ico>
      <path d="M4 19L20 5" />
      <path d="M13 5h7v7" />
    </Ico>
  ),
  hline: (
    <Ico>
      <path d="M3 12h18" />
      <circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" />
    </Ico>
  ),
  rect: (
    <Ico>
      <rect x="4" y="6" width="16" height="12" rx="1" />
    </Ico>
  ),
  fib: (
    <Ico>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </Ico>
  ),
  arrow: (
    <Ico>
      <path d="M5 19L19 5" />
      <path d="M11 5h8v8" />
    </Ico>
  ),
  text: (
    <Ico>
      <path d="M5 6V4h14v2M12 4v16M9 20h6" />
    </Ico>
  ),
}

const ShapeToolOrder: DrawingTool[] = [
  'cursor',
  'trend',
  'ray',
  'hline',
  'rect',
  'fib',
  'arrow',
  'text',
]

/* ------------------------------------------------------------------ button */

function ToolBtn({
  title,
  active,
  onClick,
  children,
  className,
}: {
  title: string
  active?: boolean
  onClick: () => void
  children: React.ReactNode
  className?: string
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors',
        'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900',
        'dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-50',
        active && 'bg-blue-600 text-white shadow-sm shadow-blue-600/40 hover:bg-blue-500 hover:text-white dark:bg-blue-600 dark:hover:bg-blue-500 dark:hover:text-white',
        className,
      )}
    >
      {children}
    </button>
  )
}

const menuPanel =
  'absolute z-40 min-w-40 overflow-hidden rounded-lg border border-zinc-200 bg-white py-1 shadow-xl dark:border-zinc-700 dark:bg-zinc-900'

const menuItem =
  'flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800'

/* ----------------------------------------------------------------- toolbar */

export interface ChartToolbarProps {
  tool: DrawingTool
  onTool: (t: DrawingTool) => void
  color: string
  onColor: (c: string) => void
  onUndo: () => void
  onDeleteSelected: () => void
  onClear: () => void
  hasSelection: boolean
  chartType: ChartType
  onChartType: (t: ChartType) => void
  indicators: Partial<Record<IndicatorId, boolean>>
  onToggleIndicator: (id: IndicatorId) => void
  scaleMode: ScaleMode
  onScaleMode: (m: ScaleMode) => void
  onFit: () => void
  onScreenshot: () => void
}

type MenuId = 'type' | 'ind' | 'scale'

export function ChartToolbar(props: ChartToolbarProps) {
  const [menu, setMenu] = React.useState<MenuId | null>(null)
  const {
    tool,
    onTool,
    color,
    onColor,
    onUndo,
    onDeleteSelected,
    onClear,
    hasSelection,
    chartType,
    onChartType,
    indicators,
    onToggleIndicator,
    scaleMode,
    onScaleMode,
    onFit,
    onScreenshot,
  } = props

  const toggleMenu = (id: MenuId) => setMenu((m) => (m === id ? null : id))
  const clusterBtn = (id: MenuId, title: string, node: React.ReactNode) => (
    <ToolBtn title={title} active={menu === id} onClick={() => toggleMenu(id)}>
      {node}
    </ToolBtn>
  )

  return (
    <div data-chart-ui>
      {/* backdrop closes open menus */}
      {menu ? (
        <div
          className="fixed inset-0 z-30"
          onPointerDown={(e) => {
            e.stopPropagation()
            setMenu(null)
          }}
        />
      ) : null}

      {/* ------------------------------------------------ left drawing strip */}
      <div
        className={cn(
          'absolute left-1 top-10 z-20 flex w-8 flex-col items-center gap-0.5 rounded-lg border p-1 shadow-sm backdrop-blur',
          'border-zinc-200/80 bg-white/90 dark:border-zinc-700/70 dark:bg-zinc-900/90',
        )}
      >
        {ShapeToolOrder.map((t) => (
          <ToolBtn key={t} title={TOOL_LABELS[t]} active={tool === t} onClick={() => onTool(t)}>
            {ToolIcon[t]}
          </ToolBtn>
        ))}

        <div className="my-1 h-px w-5 bg-zinc-200 dark:bg-zinc-700" />

        {/* color palette */}
        <div className="flex flex-col items-center gap-1">
          {DRAWING_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              title={`Color ${c}`}
              aria-label={`Drawing color ${c}`}
              onClick={() => onColor(c)}
              className={cn(
                'h-4 w-4 rounded-full border-2 transition-transform hover:scale-110',
                color === c ? 'border-zinc-800 scale-110 dark:border-zinc-100' : 'border-transparent',
              )}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>

        <div className="my-1 h-px w-5 bg-zinc-200 dark:bg-zinc-700" />

        <ToolBtn title="Undo last drawing (Ctrl+Z)" onClick={onUndo}>
          <Ico>
            <path d="M8 7L4 11l4 4" />
            <path d="M4 11h9a5 5 0 010 10h-3" />
          </Ico>
        </ToolBtn>
        <ToolBtn title="Delete selected (Del)" onClick={onDeleteSelected} className={cn(!hasSelection && 'opacity-40')}>
          <Ico>
            <path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13" />
          </Ico>
        </ToolBtn>
        <ToolBtn title="Clear all drawings" onClick={onClear}>
          <Ico>
            <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" />
            <path d="M10 10v7M14 10v7" />
          </Ico>
        </ToolBtn>
      </div>

      {/* ---------------------------------------------- top-right control cluster */}
      <div className="absolute right-1.5 top-1.5 z-20 flex items-center gap-0.5 rounded-lg border border-zinc-200/80 bg-white/90 p-0.5 shadow-sm backdrop-blur dark:border-zinc-700/70 dark:bg-zinc-900/90">
        {clusterBtn(
          'type',
          'Chart type',
          <Ico>
            <path d="M7 4v3M7 17v3" />
            <rect x="5" y="7" width="4" height="10" />
            <path d="M16 3v4M16 18v3" />
            <rect x="14" y="7" width="4" height="11" />
          </Ico>,
        )}
        <ToolBtn title="Indicators" active={menu === 'ind'} onClick={() => toggleMenu('ind')}>
          <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" aria-hidden="true">
            <text
              x="12"
              y="17"
              textAnchor="middle"
              fontSize="13"
              fontWeight="700"
              fontStyle="italic"
              fontFamily="Georgia, serif"
              fill="currentColor"
            >
              fx
            </text>
          </svg>
        </ToolBtn>
        {clusterBtn(
          'scale',
          'Price scale',
          <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" aria-hidden="true">
            <text
              x="12"
              y="17"
              textAnchor="middle"
              fontSize="13"
              fontWeight="700"
              fill="currentColor"
            >
              %
            </text>
          </svg>,
        )}
        <ToolBtn title="Fit chart content" onClick={onFit}>
          <Ico>
            <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
          </Ico>
        </ToolBtn>
        <ToolBtn title="Download chart screenshot" onClick={onScreenshot}>
          <Ico>
            <path d="M4 8h3l2-2h6l2 2h3v11H4z" />
            <circle cx="12" cy="13" r="3.5" />
          </Ico>
        </ToolBtn>

        {/* ------------------------------------------------------- menus */}
        {menu === 'type' ? (
          <div className={cn(menuPanel, 'right-0 top-9')}>
            {CHART_TYPES.map((ct) => (
              <button key={ct} type="button" className={menuItem} onClick={() => { onChartType(ct); setMenu(null) }}>
                <span className={cn('h-2 w-2 shrink-0 rounded-full', chartType === ct ? 'bg-blue-500' : 'bg-transparent')} />
                {CHART_TYPE_LABELS[ct]}
              </button>
            ))}
          </div>
        ) : null}

        {menu === 'ind' ? (
          <div className={cn(menuPanel, 'right-0 top-9 min-w-48')}>
            {ALL_INDICATORS.map((id) => (
              <button key={id} type="button" className={menuItem} onClick={() => onToggleIndicator(id)}>
                <span
                  className="h-0.5 w-4 shrink-0 rounded-full"
                  style={{ backgroundColor: INDICATOR_COLOR[id] }}
                />
                <span className="flex-1">{INDICATOR_LABELS[id]}</span>
                <span
                  className={cn(
                    'h-3.5 w-3.5 rounded border text-[9px] leading-[13px]',
                    indicators[id]
                      ? 'border-blue-500 bg-blue-500 text-white'
                      : 'border-zinc-300 text-transparent dark:border-zinc-600',
                  )}
                >
                  ✓
                </span>
              </button>
            ))}
          </div>
        ) : null}

        {menu === 'scale' ? (
          <div className={cn(menuPanel, 'right-0 top-9')}>
            {(Object.keys(SCALE_LABELS) as ScaleMode[]).map((m) => (
              <button key={m} type="button" className={menuItem} onClick={() => { onScaleMode(m); setMenu(null) }}>
                <span className={cn('h-2 w-2 shrink-0 rounded-full', scaleMode === m ? 'bg-blue-500' : 'bg-transparent')} />
                {SCALE_LABELS[m]}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  )
}

export default ChartToolbar
