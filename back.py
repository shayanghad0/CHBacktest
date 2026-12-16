import gzip
import json
import time
from datetime import datetime, timedelta
from pathlib import Path

import MetaTrader5 as mt5
import pandas as pd

# ----------------------------------------------------------------------
# 1. Second-timeframe map (lowercase for pandas 2.2+)
# ----------------------------------------------------------------------
SECOND_FREQ_MAP = {
    "1s": "1s",
    "2s": "2s",
    "5s": "5s",
    "10s": "10s",
    "15s": "15s",
    "30s": "30s",
    "45s": "45s",
}


# ----------------------------------------------------------------------
# 2. Symbol helpers
# ----------------------------------------------------------------------
def validate_and_enable_symbol(symbol: str) -> bool:
    info = mt5.symbol_info(symbol)
    if info is None:
        print(f"❌ Symbol '{symbol}' not found in MT5.")
        return False

    print(f"✅ Symbol found: {info.name} "
          f"(digits={info.digits}, point={info.point}, trade_mode={info.trade_mode})")

    if not mt5.symbol_select(symbol, True):
        print(f"⚠️ Could not select '{symbol}' in Market Watch.")
        return False

    print(f"✅ '{symbol}' selected in Market Watch.")
    return True


# ----------------------------------------------------------------------
# 3. Tick fetching with retry / sync logic
# ----------------------------------------------------------------------
def fetch_ticks(symbol: str, start: datetime, end: datetime,
                max_retries: int = 8, wait_seconds: int = 3) -> pd.DataFrame:
    ticks = None
    for attempt in range(1, max_retries + 1):
        ticks = mt5.copy_ticks_range(symbol, start, end, mt5.COPY_TICKS_ALL)
        err = mt5.last_error()
        if ticks is not None and len(ticks) > 0:
            print(f"✅ Received {len(ticks):,} ticks on attempt {attempt}.")
            break
        print(f"⏳ Attempt {attempt}/{max_retries}: 0 ticks (last_error={err}). "
              f"Waiting {wait_seconds}s...")
        time.sleep(wait_seconds)

    if ticks is None or len(ticks) == 0:
        raise RuntimeError(f"No tick data for '{symbol}' in the requested range.")

    df = pd.DataFrame(ticks)
    df["time"] = pd.to_datetime(df["time"], unit="s")
    if "time_msc" in df.columns:
        df["time_msc"] = pd.to_datetime(df["time_msc"], unit="ms")
    return df


# ----------------------------------------------------------------------
# 4. Build second-level OHLCV candles
# ----------------------------------------------------------------------
def build_second_ohlcv(df_ticks: pd.DataFrame, freq: str,
                       price_source: str = "bid") -> pd.DataFrame:
    df = df_ticks.set_index("time")
    if price_source not in df.columns:
        fallback = "last" if "last" in df.columns else "ask"
        print(f"⚠️ '{price_source}' not found, falling back to '{fallback}'.")
        price_source = fallback

    series = df[price_source].dropna()
    if series.empty:
        raise RuntimeError(f"Price column '{price_source}' is empty.")

    ohlc = series.resample(freq).ohlc()
    ohlc["volume"] = series.resample(freq).count()
    ohlc = ohlc[ohlc["volume"] > 0]
    ohlc.dropna(inplace=True)
    ohlc.reset_index(inplace=True)
    return ohlc


# ----------------------------------------------------------------------
# 5. Compact array conversion:  [[ts, o, h, l, c, v], ...]
# ----------------------------------------------------------------------
def ohlcv_to_compact_arrays(df: pd.DataFrame, digits: int) -> list:
    d = df.copy()
    # epoch seconds as int
    ts = (d["time"].astype("int64") // 1_000_000_000).astype(int).tolist()
    o = d["open"].round(digits).tolist()
    h = d["high"].round(digits).tolist()
    l = d["low"].round(digits).tolist()
    c = d["close"].round(digits).tolist()
    v = d["volume"].astype(int).tolist()
    return [[ts[i], o[i], h[i], l[i], c[i], v[i]] for i in range(len(d))]


# ----------------------------------------------------------------------
# 6. Main
# ----------------------------------------------------------------------
def main():
    if not mt5.initialize():
        raise RuntimeError(f"MT5 initialization failed. Error: {mt5.last_error()}")
    print("✅ Connected to MetaTrader 5")

    try:
        symbol = input("Symbol (e.g. XAUUSD.d): ").strip()

        tf_input = input("Second timeframe (1s, 2s, 5s, 10s, 15s, 30s, 45s): ").strip().lower()
        if tf_input not in SECOND_FREQ_MAP:
            raise ValueError(f"Unsupported timeframe: {tf_input}")

        end_str = input("End date (YYYY-MM-DD, blank = now): ").strip()
        end_dt = datetime.now() if not end_str else datetime.strptime(end_str, "%Y-%m-%d")

        start_str = input("Start date (YYYY-MM-DD, blank = 1 day before end): ").strip()
        start_dt = (
            end_dt - timedelta(days=1)
            if not start_str
            else datetime.strptime(start_str, "%Y-%m-%d")
        )
        if start_dt >= end_dt:
            raise ValueError("Start date must be earlier than end date.")

        gz_input = input("Also save .json.gz? [y/N]: ").strip().lower()
        use_gzip = gz_input == "y"

        print(f"\n📅 Range: {start_dt}  ->  {end_dt}")

        if not validate_and_enable_symbol(symbol):
            return

        info = mt5.symbol_info(symbol)
        digits = info.digits if info else 2

        print(f"\n⏳ Fetching ticks for '{symbol}'...")
        df_ticks = fetch_ticks(symbol, start_dt, end_dt)
        print(f"   → {len(df_ticks):,} ticks received")
        print(f"   → First tick: {df_ticks['time'].min()}")
        print(f"   → Last  tick: {df_ticks['time'].max()}")

        freq = SECOND_FREQ_MAP[tf_input]
        print(f"\n⏳ Building {tf_input} candles...")
        df_ohlcv = build_second_ohlcv(df_ticks, freq)
        print(f"   → {len(df_ohlcv):,} candles built")

        # ---------- COMPACT OUTPUT ----------
        export = {
            "schema": "ohlcv_array_v1",
            "symbol": symbol,
            "timeframe": tf_input,
            "digits": digits,
            "time_unit": "seconds",
            "columns": ["t", "o", "h", "l", "c", "v"],
            "price_source": "bid",
            "start": int(start_dt.timestamp()),
            "end": int(end_dt.timestamp()),
            "tick_count": int(len(df_ticks)),
            "candle_count": int(len(df_ohlcv)),
            "exported_at": datetime.now().isoformat(),
            "data": ohlcv_to_compact_arrays(df_ohlcv, digits),
        }

        filename = f"{symbol}_{tf_input}.json"
        # separators=(',', ':') -> minified (no spaces, no indent)
        with open(filename, "w", encoding="utf-8") as f:
            json.dump(export, f, separators=(",", ":"), ensure_ascii=False)

        size_kb = Path(filename).stat().st_size / 1024
        print(f"\n✅ Saved (minified): {Path(filename).resolve()}")
        print(f"   Size: {size_kb:,.1f} KB")

        if use_gzip:
            gz_name = filename + ".gz"
            with gzip.open(gz_name, "wt", encoding="utf-8") as f:
                json.dump(export, f, separators=(",", ":"), ensure_ascii=False)
            gz_kb = Path(gz_name).stat().st_size / 1024
            print(f"✅ Saved (gzipped):  {Path(gz_name).resolve()}")
            print(f"   Size: {gz_kb:,.1f} KB  "
                  f"(compression: {100 * gz_kb / size_kb:.1f}%)")

    except Exception as e:
        print(f"\n❌ ERROR: {e}")
    finally:
        mt5.shutdown()
        print("🔌 Disconnected from MT5")


if __name__ == "__main__":
    main()