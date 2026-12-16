/**
 * Minimal History-API router (no dependency):
 *   /                 → landing
 *   /session          → all saved sessions
 *   /session/{id}     → one session (the backtest workspace)
 */

import { useSyncExternalStore } from 'react'

const listeners = new Set<() => void>()

function emit() {
  for (const l of listeners) l()
}

function subscribe(cb: () => void) {
  listeners.add(cb)
  window.addEventListener('popstate', cb)
  return () => {
    listeners.delete(cb)
    window.removeEventListener('popstate', cb)
  }
}

/** Client-side navigation (pushState). Same path → no-op. */
export function navigate(to: string): void {
  const current = window.location.pathname + window.location.search
  if (to === current) return
  window.history.pushState({}, '', to)
  emit()
}

/** Current pathname, re-rendering on pushState / back / forward. */
export function usePath(): string {
  return useSyncExternalStore(
    subscribe,
    () => window.location.pathname,
    () => window.location.pathname,
  )
}

/** Match `/session/{id}` → the id, or null. */
export function sessionIdFromPath(path: string): string | null {
  const m = path.match(/^\/session\/([^/]+)\/?$/)
  return m ? decodeURIComponent(m[1]) : null
}
