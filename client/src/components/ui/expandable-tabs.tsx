"use client"

/**
 * A set of expandable tabs that show both icon and text when selected.
 * Tabs animate smoothly to expand or collapse on click, and clicking outside
 * collapses any open tab.
 *
 * Features: animated expansion · space efficient (icons-only when collapsed) ·
 * click-outside collapse · separators · shadcn theming · dark mode · a11y.
 */

import * as React from "react"
import { motion } from "framer-motion"
import { cn } from "@/lib/utils"

export interface ExpandableTab {
  id: string
  label: string
  icon: React.ReactNode
  /** Optional count badge (e.g. number of open positions). */
  badge?: number
  /** Render a vertical separator after this tab. */
  separator?: boolean
}

export interface ExpandableTabsProps {
  tabs: ExpandableTab[]
  activeId: string
  onChange: (id: string) => void
  className?: string
}

export function ExpandableTabs({ tabs, activeId, onChange, className }: ExpandableTabsProps) {
  const containerRef = React.useRef<HTMLDivElement>(null)
  // "expanded" = the active tab shows its label. Clicking outside collapses it.
  const [expanded, setExpanded] = React.useState(true)

  React.useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setExpanded(false)
    }
    document.addEventListener("mousedown", onPointerDown)
    return () => document.removeEventListener("mousedown", onPointerDown)
  }, [])

  const select = (id: string) => {
    if (id === activeId) setExpanded((v) => !v)
    else {
      setExpanded(true)
      onChange(id)
    }
  }

  return (
    <div
      ref={containerRef}
      role="tablist"
      aria-label="Panel sections"
      className={cn(
        "flex items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-100 p-1 dark:border-zinc-800 dark:bg-zinc-900/60",
        className,
      )}
    >
      {tabs.map((tab, i) => {
        const active = tab.id === activeId
        const showLabel = active && expanded
        return (
          <React.Fragment key={tab.id}>
            <button
              type="button"
              role="tab"
              aria-selected={active}
              aria-label={tab.label}
              onClick={() => select(tab.id)}
              className={cn(
                "relative flex h-9 items-center gap-2 overflow-hidden rounded-md px-2.5 text-sm font-medium outline-none transition-colors",
                "focus-visible:ring-2 focus-visible:ring-emerald-500/60",
                active
                  ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-700 dark:text-white"
                  : "text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-100",
              )}
            >
              <span className="flex shrink-0 items-center justify-center">{tab.icon}</span>
              <motion.span
                initial={false}
                animate={{ width: showLabel ? "auto" : 0, opacity: showLabel ? 1 : 0 }}
                transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                className="flex shrink-0 items-center gap-2 overflow-hidden whitespace-nowrap"
              >
                <span>{tab.label}</span>
              </motion.span>
              {typeof tab.badge === "number" && tab.badge > 0 ? (
                <span
                  className={cn(
                    "ml-1 inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full px-1 text-[10px] font-semibold tabular-nums",
                    active
                      ? "bg-emerald-500 text-white"
                      : "bg-zinc-300 text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200",
                  )}
                >
                  {tab.badge > 99 ? "99+" : tab.badge}
                </span>
              ) : null}
            </button>
            {tab.separator && i < tabs.length - 1 ? (
              <div className="mx-0.5 h-5 w-px shrink-0 bg-zinc-200 dark:bg-zinc-700" aria-hidden />
            ) : null}
          </React.Fragment>
        )
      })}
    </div>
  )
}
