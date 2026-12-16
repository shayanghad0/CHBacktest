"use client"

/**
 * Interactive hover button: a visually engaging button that responds to hover
 * with dynamic transitions, adapting smoothly between light and dark modes —
 * it inverts its palette on hover in both themes.
 */

import * as React from "react"
import { cn } from "@/lib/utils"

export interface HoverButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** Render an arrow that slides in on hover (default: true). */
  arrow?: boolean
}

export const HoverButton = React.forwardRef<HTMLButtonElement, HoverButtonProps>(
  function HoverButton({ className, arrow = true, children, ...props }, ref) {
    return (
      <button
        ref={ref}
        className={cn(
          "group relative inline-flex items-center justify-center gap-2 overflow-hidden",
          "rounded-xl border px-6 py-3 text-sm font-semibold tracking-wide",
          "transition-all duration-300 ease-out",
          "border-zinc-300 bg-zinc-100 text-zinc-900",
          "hover:-translate-y-0.5 hover:border-zinc-900 hover:bg-zinc-900 hover:text-zinc-50",
          "hover:shadow-lg hover:shadow-zinc-900/15",
          "dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100",
          "dark:hover:border-white dark:hover:bg-white dark:hover:text-zinc-950",
          "dark:hover:shadow-lg dark:hover:shadow-white/10",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2",
          "dark:focus-visible:ring-offset-zinc-950",
          "disabled:pointer-events-none disabled:opacity-50",
          className,
        )}
        {...props}
      >
        {/* sweep highlight */}
        <span
          aria-hidden
          className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/40 to-transparent transition-transform duration-700 group-hover:translate-x-full"
        />
        <span className="relative z-10 flex items-center gap-2">{children}</span>
        {arrow ? (
          <svg
            aria-hidden
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="relative z-10 h-4 w-4 transition-transform duration-300 group-hover:translate-x-1"
          >
            <path d="M5 12h14" />
            <path d="m12 5 7 7-7 7" />
          </svg>
        ) : null}
      </button>
    )
  },
)

export default HoverButton
