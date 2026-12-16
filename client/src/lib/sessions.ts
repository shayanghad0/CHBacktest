/**
 * Session store — every backtest start is persisted as its own session in
 * localStorage under /session and /session/{id}.
 */

import type { SavedSession } from './types'

const SESSIONS_KEY = 'xauusd-backtest-sessions-v1'
const LEGACY_KEY = 'xauusd-backtest-session-v1' // single-slot format (pre-routing)
const MAX_SESSIONS = 50

/** Read every saved session, newest first. Migrates the legacy single-slot key once. */
export function listSessions(): SavedSession[] {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(SESSIONS_KEY)
  } catch {
    return []
  }

  let sessions: SavedSession[] = []
  if (raw) {
    try {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) sessions = parsed.filter(isValid)
    } catch {
      sessions = []
    }
  }

  // migrate the old single-session key into the list
  try {
    const legacy = localStorage.getItem(LEGACY_KEY)
    if (legacy) {
      const s = JSON.parse(legacy) as Partial<SavedSession>
      if (s && isValid(s)) {
        sessions = [
          ...sessions.filter((x) => x.id !== s.id),
          { ...s, name: s.name ?? 'Backtest start' } as SavedSession,
        ]
      }
      localStorage.removeItem(LEGACY_KEY)
    }
  } catch {
    /* corrupt legacy entry — drop it */
  }

  sessions.sort((a, b) => b.savedAt - a.savedAt)
  return sessions
}

export function getSession(id: string): SavedSession | null {
  return listSessions().find((s) => s.id === id) ?? null
}

/** Insert or replace a session (by id), capping the list size. */
export function upsertSession(session: SavedSession): void {
  try {
    const sessions = listSessions().filter((s) => s.id !== session.id)
    sessions.unshift(session)
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions.slice(0, MAX_SESSIONS)))
  } catch {
    /* quota / private mode — persistence just won't happen */
  }
}

export function deleteSession(id: string): void {
  try {
    localStorage.setItem(
      SESSIONS_KEY,
      JSON.stringify(listSessions().filter((s) => s.id !== id)),
    )
  } catch {
    /* ignore */
  }
}

export function clearSessions(): void {
  try {
    localStorage.removeItem(SESSIONS_KEY)
  } catch {
    /* ignore */
  }
}

/** Fresh unique id for a new backtest start. */
export function newSessionId(): string {
  const rand =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10)
  return `${Date.now().toString(36)}-${rand}`
}

function isValid(s: unknown): s is SavedSession {
  if (!s || typeof s !== 'object') return false
  const x = s as Partial<SavedSession>
  return (
    x.v === 1 &&
    typeof x.id === 'string' &&
    Number.isFinite(x.cursor) &&
    Number.isFinite(x.balance) &&
    Array.isArray(x.positions) &&
    Array.isArray(x.history)
  )
}
