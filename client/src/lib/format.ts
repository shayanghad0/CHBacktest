const usd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const usdSigned = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  signDisplay: 'exceptZero',
})

export function money(n: number): string {
  return usd.format(Number.isFinite(n) ? n : 0)
}

export function signedMoney(n: number): string {
  return usdSigned.format(Number.isFinite(n) ? n : 0)
}

export function price(n: number, digits = 2): string {
  return Number.isFinite(n) ? n.toFixed(digits) : '—'
}

export function signedPrice(n: number, digits = 2): string {
  if (!Number.isFinite(n)) return '—'
  return `${n >= 0 ? '+' : ''}${n.toFixed(digits)}`
}

export function pct(n: number, digits = 2): string {
  if (!Number.isFinite(n)) return '—'
  return `${n >= 0 ? '+' : ''}${(n * 100).toFixed(digits)}%`
}

export function lots(n: number): string {
  return n.toFixed(2)
}

/** Epoch seconds → "HH:MM:SS" in the browser's local time (matches the chart axis). */
export function clockTime(epochSeconds: number): string {
  const d = new Date(epochSeconds * 1000)
  const p = (v: number) => String(v).padStart(2, '0')
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

/** Epoch seconds → "YYYY-MM-DD HH:MM:SS" (local time, matches the chart axis). */
export function fullTime(epochSeconds: number): string {
  const d = new Date(epochSeconds * 1000)
  const p = (v: number) => String(v).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${clockTime(epochSeconds)}`
}
