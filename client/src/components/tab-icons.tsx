/** Tab icon for the Trade section — a single candle, drawn as SVG. */

export function CandleIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M7 4v3" />
      <path d="M7 17v3" />
      <rect x="5" y="7" width="4" height="10" rx="1" fill="currentColor" stroke="none" />
      <path d="M17 3v4" />
      <path d="M17 16v5" />
      <rect x="15" y="7" width="4" height="9" rx="1" fill="currentColor" stroke="none" opacity="0.55" />
    </svg>
  )
}
