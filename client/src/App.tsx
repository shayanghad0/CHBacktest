"use client"

import { useEffect, useRef, useState } from 'react'
import { Landing } from '@/components/Landing'
import { Workspace } from '@/components/Workspace'
import { SessionsPage } from '@/components/SessionsPage'
import type { ChartHandle } from '@/components/chart/TradingChart'
import { useBacktest } from '@/hooks/useBacktest'
import { navigate, sessionIdFromPath, usePath } from '@/lib/router'

type Theme = 'dark' | 'light'

/**
 * Routes:
 *   /                → landing  [Start Backtesting] [Sessions]
 *   /session         → all saved sessions
 *   /session/{id}    → one session = the backtest workspace
 */
export default function App() {
  const [theme, setTheme] = useState<Theme>('dark')
  const path = usePath()
  const chartRef = useRef<ChartHandle | null>(null)
  const bt = useBacktest(chartRef)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
  }, [theme])

  const toggleTheme = () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))
  const sessionId = sessionIdFromPath(path)

  const handleStart = (balance: number) => {
    const id = bt.start(balance)
    if (id) navigate(`/session/${id}`)
  }

  const handleRestart = () => {
    bt.restart() // engine detaches; the session stays in /session
    navigate('/')
  }

  if (sessionId) {
    return (
      <Workspace
        key={sessionId}
        sessionId={sessionId}
        bt={bt}
        chartRef={chartRef}
        theme={theme}
        onToggleTheme={toggleTheme}
        onRestart={handleRestart}
        onSessions={() => navigate('/session')}
      />
    )
  }

  if (path === '/session' || path === '/session/') {
    return (
      <SessionsPage
        meta={bt.meta}
        total={bt.total}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
    )
  }

  return (
    <Landing
      meta={bt.meta}
      status={bt.status}
      error={bt.error}
      theme={theme}
      onToggleTheme={toggleTheme}
      onStart={handleStart}
      onSessions={() => navigate('/session')}
    />
  )
}
