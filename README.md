# XAUUSD Backtest Terminal

A TradingView / FX-Replay style backtesting terminal for **XAUUSD.d** 1-second OHLCV
data. Replay the market candle by candle, place simulated orders, and study price
action with a full charting toolkit — entirely in the browser, with every session
auto-saved and resumable.

## Features

**Replay engine**
- Play / pause / step the market forward one candle at a time (keyboard: `Space`, `→`)
- Seek forward on the timeline slider (forward-only — the past can't be re-traded)
- Speed control (candles per second) and an equity curve sample
- Timeframes from `1s` up to `4h` (1s, 5s, 15s, 30s, 1m, 5m, 10m, 15m, 30m, 1h, 4h)

**Trading**
- Market buy/sell with configurable lot size (0.01–100, step 0.01)
- Optional take-profit / stop-loss with quick presets and a risk/reward preview
- Live spread, floating PnL, and automatic TP/SL fills as the replay advances
- Positions panel (open orders, close at market) and trade history panel
- Starting balance / equity / margin stats

**Chart (lightweight-charts v5)**
- 10 chart styles: Candles, Hollow, Bars, Line, Step, Line with markers, Area,
  Columns, Baseline, Heikin Ashi
- Price scales: normal, logarithmic, percentage
- **19 indicators**: SMA, EMA, Bollinger Bands, RSI, MACD, ATR, VWAP, SuperTrend,
  Stochastic, Ichimoku, ADX, CCI, Williams %R, MFI, ROC, OBV, Keltner Channel,
  Donchian Channel, Aroon — each with editable period/color in a settings dialog
- **18 drawing tools**: trend line, ray, extended line, horizontal/vertical line,
  cross line, rectangle, ellipse, Fib retracement, arrow, brush, text note,
  measure, long/short position, price alert — with undo/redo, magnet mode,
  object tree, clone/lock, and per-object property bar
- Drawings can be placed in the empty "shift zone" past the last bar and keep
  rendering correctly as the replay grows past them
- Session bands (Asia / London / New York), volume profile, symbol watermark
- Chart screenshot download, dark/light theme

**Workspace & persistence**
- URL routes: `/` landing · `/session` all sessions · `/session/{id}` workspace
- Sessions (balance, cursor, positions, history, chart objects, indicators,
  drawings) persist in `localStorage` and resume automatically on reload
- Chart objects saved per session (drawings, indicator params, colors, toggles)

## Tech stack

| Layer    | Choice |
|----------|--------|
| Server   | Express (`server.js`) — serves `dist/` + streams the dataset |
| Client   | React 19 + TypeScript + Vite 7 |
| Styling  | Tailwind CSS v4 (shadcn-style `components/ui` primitives) |
| Charting | lightweight-charts 5.4 |
| Icons    | SVG (lucide-react / remixicon) |

## Getting started

```bash
npm install
npm run build     # build the React client into dist/
npm start         # → http://localhost:3000
```

For development with hot reload, run the Vite dev server alongside:

```bash
npm run dev       # → http://localhost:5173
```

Other scripts:

```bash
npm run typecheck # tsc --noEmit
```

## Data

The server reads the OHLCV dataset from next to `server.js`:

- `XAUUSD.d_1s.json.gz` (preferred — streamed with `Content-Encoding: gzip`
  so the browser inflates it transparently), falling back to `XAUUSD.d_1s.json`

Shape:

```jsonc
{
  "symbol": "XAUUSD.d",
  "digits": 2,
  "start": 1797000000,     // epoch seconds
  "end":   1797215994,
  "data": [ /* [time, open, high, low, close, volume] rows, 1s bars */ ]
}
```

Endpoints:

- `GET /api/meta` — dataset header (symbol, digits, range, row count)
- `GET /api/candles` — the full dataset (gzip-streamed)

Replacing the dataset file while the server runs is safe: the header cache
re-reads on mtime change.

## Project structure

```
server.js                  Express server (static client + dataset API)
dist/                      Built client (served in production)
client/
  src/
    App.tsx                Routes: / · /session · /session/{id}
    components/
      Landing.tsx          Landing page
      SessionsPage.tsx     Session list
      Workspace.tsx        Backtest workspace (chart + side panels)
      Header.tsx           Replay controls (play/step/speed/seek)
      TradePanel.tsx       Order ticket (side, lots, TP/SL, R:R)
      PositionsPanel.tsx   Open positions
      HistoryPanel.tsx     Closed trades
      chart/
        TradingChart.tsx   Chart, overlay, drawings, persistence
        ChartToolbar.tsx   Drawing strip + chart menus
        indicators.ts      Indicator math & defaults
        drawings.ts        Drawing model & per-session storage
    hooks/
      useBacktest.ts       Session state (cursor, balance, positions)
    lib/
      engine.ts            PnL, spread, TP/SL hit logic
      sessions.ts          localStorage session store
      router.ts            History-API routing
      types.ts             Shared types & timeframe table
```

## Notes & limitations

This is an offline simulation against recorded data — no broker connection, no
live quotes, and no order types beyond market orders with optional TP/SL.
Pine Script, news, screeners, heatmaps, DOM, multi-chart sync, and economic
calendar are intentionally out of scope.
