"use client"

/**
 * Card with a spotlight glow that tracks the mouse pointer, highlighting the
 * card with a configurable hue (EaseMize-style). Supports preset glow colors,
 * responsive sizes ('sm' | 'md' | 'lg') and fully custom dimensions via
 * width / height / className. The glow uses custom properties for a highly
 * dynamic and performant visual effect (no re-renders while moving).
 */

import * as React from "react"
import { cn } from "@/lib/utils"

export type GlowColor = "blue" | "emerald" | "amber" | "rose" | "violet" | "gold"

const GLOW_HUE: Record<GlowColor, number> = {
  blue: 217,
  emerald: 152,
  amber: 38,
  rose: 350,
  violet: 270,
  gold: 43,
}

const SIZES = {
  sm: "p-4 rounded-xl",
  md: "p-6 rounded-2xl",
  lg: "p-8 rounded-2xl",
} as const

export interface SpotlightCardProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Preset glow color. Ignored when `hue` is provided. */
  glow?: GlowColor
  /** Explicit hue in degrees (0-360). */
  hue?: number
  size?: keyof typeof SIZES
  /** Custom width, e.g. "24rem". */
  width?: number | string
  /** Custom height, e.g. "12rem". */
  height?: number | string
}

export const SpotlightCard = React.forwardRef<HTMLDivElement, SpotlightCardProps>(
  function SpotlightCard(
    { glow = "blue", hue, size = "md", width, height, className, style, children, ...props },
    ref,
  ) {
    const resolvedHue = hue ?? GLOW_HUE[glow]
    const frameRef = React.useRef<HTMLDivElement | null>(null)

    // rAF-throttled pointer tracking: writes CSS variables straight to the DOM.
    const raf = React.useRef(0)
    const onPointerMove = React.useCallback((e: React.PointerEvent<HTMLDivElement>) => {
      const el = frameRef.current
      if (!el) return
      cancelAnimationFrame(raf.current)
      raf.current = requestAnimationFrame(() => {
        const rect = el.getBoundingClientRect()
        el.style.setProperty("--sx", `${e.clientX - rect.left}px`)
        el.style.setProperty("--sy", `${e.clientY - rect.top}px`)
      })
    }, [])

    React.useEffect(() => () => cancelAnimationFrame(raf.current), [])

    return (
      <div
        ref={(node) => {
          frameRef.current = node
          if (typeof ref === "function") ref(node)
          else if (ref) ref.current = node
        }}
        onPointerMove={onPointerMove}
        style={{ ['--sh' as string]: resolvedHue, width, height, ...style }}
        className={cn(
          "group relative isolate overflow-hidden border border-zinc-200/80 bg-white shadow-sm",
          "dark:border-zinc-800 dark:bg-zinc-900/80 dark:shadow-black/40",
          SIZES[size],
          className,
        )}
        {...props}
      >
        {/* the glow layer — position: absolute, repaints only the card */}
        <div
          aria-hidden
          className="spotlight-glow pointer-events-none absolute inset-0 -z-10 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        />
        {/* soft edge highlight that follows the glow */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10 rounded-[inherit] opacity-0 ring-1 ring-inset ring-current transition-opacity duration-300 group-hover:opacity-10"
        />
        {children}
      </div>
    )
  },
)

export default SpotlightCard
