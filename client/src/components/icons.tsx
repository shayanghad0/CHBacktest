/** Brand + trading-specific icons drawn by hand as inline SVG (all icons in the app are SVG). */

export function Logo({ className = 'h-7 w-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="8" className="fill-zinc-900 dark:fill-zinc-100" />
      <rect x="6.5" y="13" width="4" height="11" rx="1" fill="#26a69a" />
      <rect x="7.75" y="9.5" width="1.5" height="4" rx="0.75" fill="#26a69a" />
      <rect x="7.75" y="24" width="1.5" height="3" rx="0.75" fill="#26a69a" />
      <rect x="14" y="6.5" width="4" height="17" rx="1" fill="#f59e0b" />
      <rect x="15.25" y="3" width="1.5" height="4" rx="0.75" fill="#f59e0b" />
      <rect x="15.25" y="23.5" width="1.5" height="4" rx="0.75" fill="#f59e0b" />
      <rect x="21.5" y="15" width="4" height="9" rx="1" fill="#ef5350" />
      <rect x="22.75" y="11.5" width="1.5" height="4" rx="0.75" fill="#ef5350" />
      <rect x="22.75" y="23.5" width="1.5" height="3" rx="0.75" fill="#ef5350" />
    </svg>
  )
}

/** Direction marker used next to buy/sell values. */
export function SideBadge({ side, className = 'h-3 w-3' }: { side: 'buy' | 'sell'; className?: string }) {
  return side === 'buy' ? (
    <svg viewBox="0 0 12 12" className={className} aria-hidden="true">
      <path d="M6 1.5 11 10H1L6 1.5Z" fill="currentColor" />
    </svg>
  ) : (
    <svg viewBox="0 0 12 12" className={className} aria-hidden="true">
      <path d="M6 10.5 1 2h10L6 10.5Z" fill="currentColor" />
    </svg>
  )
}
