"""
Next-week volatility forecasting: run the walk-forward experiment, or export live forecasts.

    python -m research.volatility run                 # S&P 500 experiment -> research/results/
    python -m research.volatility run --symbol XLK    # any ticker in the store
    python -m research.volatility export              # forecasts for every ticker -> API JSON
    python -m research.volatility export-backtest     # saved S&P 500 results -> API JSON for the site
    python -m research.volatility backtest-markets    # Ridge vs HAR on every ticker -> API JSON

See research/README.md ("Volatility forecaster") for the method and results.
"""

from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd

from research import data, evaluate, features as F, models, splits

RESULTS_DIR = Path(__file__).resolve().parent / "results"
EXPORT_PATH = Path(__file__).resolve().parents[1] / "backend" / "app" / "data" / "volatility.json"
BACKTEST_PATH = EXPORT_PATH.with_name("backtest.json")

# 1990 is when the VIX starts, so every model gets the same rows and the full feature set
SAMPLE_START = "1990-01-01"
MIN_TRAIN_YEARS = 15
BENCHMARK = "HAR"

# Model used for the live dashboard forecasts (chosen from the experiment; see README)
LIVE_MODEL = "Ridge"


def model_factories(
    frame: pd.DataFrame, feature_list: list[str], returns: pd.Series | None = None
) -> dict[str, evaluate.ModelFactory]:
    # GARCH filters through daily returns; live forecasts need returns up to the latest day,
    # including the most recent days whose targets aren't known yet
    returns = frame["r"] if returns is None else returns
    return {
        "Naive": models.Naive,
        "HAR": models.HAR,
        "HAR-log": models.har_log,
        "GARCH": lambda: models.GARCH(returns),
        "Ridge": lambda: models.ridge(feature_list),
        "LightGBM": lambda: models.lightgbm(feature_list),
    }


def prepare(prices: pd.DataFrame, symbol: str, start: str = SAMPLE_START) -> tuple[pd.DataFrame, list[str]]:
    """Feature frame for one ticker, trimmed to complete rows, plus the features it supports."""
    from backend.app.config import INSTRUMENT_BY_SYMBOL

    instrument = INSTRUMENT_BY_SYMBOL.get(symbol)
    tz = instrument.timezone if instrument else F.US_TIMEZONE
    frame = F.build_frame(prices, symbol, timezone=tz)[start:]
    feature_list = F.usable_features(frame)
    return frame, feature_list


def run_experiment(symbol: str = "^GSPC", start: str = SAMPLE_START, min_train_years: int = MIN_TRAIN_YEARS):
    prices = data.load_prices()
    frame, feature_list = prepare(prices, symbol, start)
    labelled = frame.dropna(subset=feature_list + ["y", "r"])
    folds = splits.walk_forward(labelled.index, min_train_years=min_train_years, gap=F.HORIZON)
    factories = model_factories(labelled, feature_list)
    preds = evaluate.walk_forward_predictions(labelled, factories, folds, horizon=F.HORIZON)
    names = list(factories)
    return {
        "symbol": symbol,
        "features": feature_list,
        "folds": splits.describe(folds),
        "predictions": preds,
        "summary": evaluate.summary(preds, names, benchmark=BENCHMARK),
        "yearly": evaluate.yearly_qlike(preds, names),
        "importance": feature_importance(labelled, feature_list),
    }


def feature_importance(frame: pd.DataFrame, feature_list: list[str]) -> pd.Series:
    """LightGBM gain importance on the full sample (descriptive only, not used for selection)."""
    model = models.lightgbm(feature_list).fit(frame, frame["y"])
    gain = model.model.booster_.feature_importance(importance_type="gain")
    return pd.Series(gain / gain.sum(), index=feature_list).sort_values(ascending=False)


def save_results(result: dict, out_dir: Path) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    result["summary"].round(4).to_csv(out_dir / "summary.csv")
    result["yearly"].round(4).to_csv(out_dir / "yearly_qlike.csv")
    result["importance"].round(4).to_csv(out_dir / "feature_importance.csv", header=["gain_share"])
    result["predictions"].to_csv(out_dir / "predictions.csv")
    plot_results(result, out_dir)


def plot_results(result: dict, out_dir: Path) -> None:
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    preds = result["predictions"]
    vol = F.annualise(preds[["actual", "HAR", "Ridge", "LightGBM"]]) * 100

    fig, ax = plt.subplots(figsize=(11, 4.2))
    window = vol["2019-07":"2021-06"]
    ax.plot(window.index, window["actual"], color="#9ca3af", lw=0.9, label="Realised next week")
    ax.plot(window.index, window["HAR"], color="#38bdf8", lw=1.4, label="HAR forecast")
    ax.plot(window.index, window["Ridge"], color="#34d399", lw=1.4, label="Ridge forecast")
    ax.plot(window.index, window["LightGBM"], color="#f472b6", lw=1.1, alpha=0.8, label="LightGBM forecast")
    ax.set_ylabel("Annualised volatility (%)")
    ax.set_title(f"{result['symbol']}: next-week volatility forecasts through the 2020 crash (out of sample)")
    ax.legend(frameon=False)
    ax.grid(alpha=0.25)
    fig.tight_layout()
    fig.savefig(out_dir / "forecast_2020.png", dpi=150)
    plt.close(fig)

    yearly = result["yearly"].drop(index="All")
    gain = 100 * (1 - yearly.div(yearly[BENCHMARK], axis=0))
    fig, ax = plt.subplots(figsize=(11, 4.2))
    width = 0.38
    x = np.arange(len(gain))
    ax.bar(x - width / 2, gain["Ridge"], width, color="#34d399", label="Ridge")
    ax.bar(x + width / 2, gain["LightGBM"], width, color="#f472b6", label="LightGBM")
    ax.axhline(0, color="#6b7280", lw=0.8)
    ax.set_xticks(x, gain.index.astype(str), rotation=45)
    ax.set_ylabel("QLIKE improvement vs HAR (%)")
    ax.set_title(f"{result['symbol']}: improvement over HAR by test year (above 0 = better than HAR)")
    ax.legend(frameon=False)
    ax.grid(axis="y", alpha=0.25)
    fig.tight_layout()
    fig.savefig(out_dir / "improvement_by_year.png", dpi=150)
    plt.close(fig)


# Tickers need this much labelled history before a live forecast is published
MIN_LIVE_ROWS = 3 * F.TRADING_DAYS

# Forecasting the volatility of the VIX itself (vol of vol) isn't meaningful here
SKIP_LIVE = {"^VIX"}


def live_forecast(prices: pd.DataFrame, symbol: str, model_name: str = LIVE_MODEL) -> dict | None:
    """
    Fit the live model on all of a ticker's labelled history and forecast from its latest day.
    Returns None if the ticker has too little history or its latest features are incomplete.
    """
    frame, feature_list = prepare(prices, symbol)
    labelled = frame.dropna(subset=feature_list + ["y", "r"])
    latest = frame.dropna(subset=feature_list).tail(1)
    if len(labelled) < MIN_LIVE_ROWS or latest.empty:
        return None

    factory = model_factories(labelled, feature_list, returns=frame["r"])[model_name]
    model = factory().fit(labelled, labelled["y"])
    forecast = float(model.predict(latest)[0])

    r2 = frame["r"].dropna() ** 2
    return {
        "as_of": latest.index[0].date().isoformat(),
        "realised_vol_1w": round(float(F.annualise(r2.tail(F.WEEK).mean())), 4),
        "realised_vol_1m": round(float(F.annualise(r2.tail(F.MONTH).mean())), 4),
        "forecast_vol_1w": round(float(F.annualise(forecast)), 4),
    }


def export_forecasts(path: Path = EXPORT_PATH, model_name: str = LIVE_MODEL) -> dict:
    """Write live forecasts for every dashboard ticker to the JSON file the API serves."""
    prices = data.load_prices()
    markets = {}
    for symbol in data.default_symbols():
        if symbol in SKIP_LIVE:
            continue
        result = live_forecast(prices, symbol, model_name)
        if result is not None:
            markets[symbol] = result
    payload = {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "model": model_name,
        "horizon_days": F.HORIZON,
        "markets": markets,
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, indent=2) + "\n")
    return payload


# Windows of the out-of-sample forecasts shown on the site
CRASH_WINDOW = ("2020-01-01", "2020-08-31")
RECENT_DAYS = F.TRADING_DAYS


def _vol_points(frame: pd.DataFrame, columns: list[str]) -> list[dict]:
    """Daily variance rows -> [{date, column: annualised vol in %}] for charting."""
    vol = (F.annualise(frame[columns]) * 100).round(2)
    return [{"date": day.date().isoformat(), **row} for day, row in zip(vol.index, vol.to_dict("records"))]


def backtest_payload(
    summary: pd.DataFrame,
    yearly: pd.DataFrame,
    predictions: pd.DataFrame,
    symbol: str = "^GSPC",
    live_model: str = LIVE_MODEL,
    benchmark: str = BENCHMARK,
) -> dict:
    """
    Compact, chartable summary of a walk-forward experiment for the dashboard:
    headline numbers, every model's scores, per-year QLIKE, and forecast-vs-actual
    series for the 2020 crash and the latest year.
    """
    from backend.app.config import INSTRUMENT_BY_SYMBOL

    live = summary.loc[live_model]
    vol = F.annualise(predictions[["actual", live_model]]) * 100
    abs_error = (vol[live_model] - vol["actual"]).abs()

    per_year = yearly.drop(index="All", errors="ignore")
    years = []
    for year, row in per_year.iterrows():
        years.append({
            "year": int(year),
            "qlike": {model: round(float(value), 4) for model, value in row.items()},
            "improvement_pct": round(float(100 * (1 - row[live_model] / row[benchmark])), 2),
        })

    models = []
    for name, row in summary.iterrows():
        models.append({
            "name": str(name),
            "qlike": round(float(row["qlike"]), 4),
            "vs_benchmark_pct": round(float(row["vs_benchmark_pct"]), 2),
            "rmse_vol_pts": round(float(row["rmse_vol_pts"]), 2),
            "dm_p": None if pd.isna(row["dm_p"]) else round(float(row["dm_p"]), 4),
            "years_beating_benchmark": int(row["years_beating_benchmark"]),
        })

    instrument = INSTRUMENT_BY_SYMBOL.get(symbol)
    chart_columns = ["actual", benchmark, live_model]
    return {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "symbol": symbol,
        "name": instrument.name if instrument else symbol,
        "live_model": live_model,
        "benchmark": benchmark,
        "horizon_days": F.HORIZON,
        "test_start": predictions.index[0].date().isoformat(),
        "test_end": predictions.index[-1].date().isoformat(),
        "forecasts": int(len(predictions)),
        "headline": {
            "improvement_pct": round(float(-live["vs_benchmark_pct"]), 2),
            "years_beating_benchmark": int(live["years_beating_benchmark"]),
            "years": int(live["years"]),
            "median_abs_error_pts": round(float(abs_error.median()), 2),
            "dm_p": None if pd.isna(live["dm_p"]) else round(float(live["dm_p"]), 4),
        },
        "models": models,
        "yearly": years,
        "crash": _vol_points(predictions.loc[CRASH_WINDOW[0]:CRASH_WINDOW[1]], chart_columns),
        "recent": _vol_points(predictions.tail(RECENT_DAYS), chart_columns),
    }


def export_backtest(symbol: str = "^GSPC", path: Path = BACKTEST_PATH) -> dict:
    """Read a saved experiment from research/results/ and write the dashboard's backtest JSON."""
    out_dir = RESULTS_DIR / symbol.replace("^", "")
    summary = pd.read_csv(out_dir / "summary.csv", index_col=0)
    yearly = pd.read_csv(out_dir / "yearly_qlike.csv", index_col=0)
    predictions = pd.read_csv(out_dir / "predictions.csv", index_col=0, parse_dates=True)
    payload = backtest_payload(summary, yearly, predictions, symbol)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, indent=1) + "\n")
    return payload


# Per-market backtest: lighter than the S&P 500 study (only the live model and its baselines),
# with a shorter first training window so younger tickers still get tested years
MARKET_BACKTEST_PATH = EXPORT_PATH.with_name("backtest_markets.json")
MARKET_MODELS = ("Naive", BENCHMARK, LIVE_MODEL)
MARKET_MIN_TRAIN_YEARS = 5


def market_predictions(
    prices: pd.DataFrame, symbol: str, min_train_years: int = MARKET_MIN_TRAIN_YEARS
) -> pd.DataFrame | None:
    """Walk-forward forecasts of the live model and its baselines for one ticker, or None if too short."""
    frame, feature_list = prepare(prices, symbol)
    labelled = frame.dropna(subset=feature_list + ["y", "r"])
    folds = splits.walk_forward(labelled.index, min_train_years=min_train_years, gap=F.HORIZON)
    if not folds:
        return None
    factories = {name: make for name, make in model_factories(labelled, feature_list).items() if name in MARKET_MODELS}
    return evaluate.walk_forward_predictions(labelled, factories, folds, horizon=F.HORIZON)


def market_payload(predictions: pd.DataFrame, live_model: str = LIVE_MODEL, benchmark: str = BENCHMARK) -> dict:
    """
    One ticker's backtest for the dashboard: headline scores, plus forecast-vs-actual rows
    (daily for the last year, every week before that, to keep the file small).
    """
    names = [name for name in MARKET_MODELS if name in predictions]
    live = evaluate.summary(predictions, names, benchmark=benchmark).loc[live_model]
    vol = (F.annualise(predictions[["actual", benchmark, live_model]]) * 100).round(1)
    abs_error = (vol[live_model] - vol["actual"]).abs()

    older, recent = vol.iloc[:-RECENT_DAYS], vol.iloc[-RECENT_DAYS:]
    sampled = pd.concat([older.iloc[:: F.WEEK], recent])
    rows = [[day.date().isoformat(), *map(float, values)] for day, values in zip(sampled.index, sampled.to_numpy())]
    return {
        "test_start": predictions.index[0].date().isoformat(),
        "test_end": predictions.index[-1].date().isoformat(),
        "forecasts": int(len(predictions)),
        "headline": {
            "improvement_pct": round(float(-live["vs_benchmark_pct"]), 2),
            "years_beating_benchmark": int(live["years_beating_benchmark"]),
            "years": int(live["years"]),
            "median_abs_error_pts": round(float(abs_error.median()), 2),
            "dm_p": None if pd.isna(live["dm_p"]) else round(float(live["dm_p"]), 4),
        },
        "columns": ["date", "actual", benchmark, live_model],
        "rows": rows,
    }


def export_market_backtests(path: Path = MARKET_BACKTEST_PATH) -> dict:
    """Backtest every published ticker and write the per-market JSON the API serves."""
    from backend.app.config import INSTRUMENT_BY_SYMBOL

    prices = data.load_prices()
    markets = {}
    for symbol in data.default_symbols():
        if symbol in SKIP_LIVE:
            continue
        predictions = market_predictions(prices, symbol)
        if predictions is None or predictions.empty:
            continue
        instrument = INSTRUMENT_BY_SYMBOL.get(symbol)
        markets[symbol] = {"name": instrument.name if instrument else symbol, **market_payload(predictions)}
    payload = {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "live_model": LIVE_MODEL,
        "benchmark": BENCHMARK,
        "horizon_days": F.HORIZON,
        "min_train_years": MARKET_MIN_TRAIN_YEARS,
        "markets": markets,
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, separators=(",", ":")) + "\n")
    return payload


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Next-week volatility forecasting")
    sub = parser.add_subparsers(dest="command", required=True)
    run_cmd = sub.add_parser("run", help="walk-forward experiment for one ticker")
    run_cmd.add_argument("--symbol", default="^GSPC")
    run_cmd.add_argument("--start", default=SAMPLE_START)
    run_cmd.add_argument("--min-train-years", type=int, default=MIN_TRAIN_YEARS)
    export_cmd = sub.add_parser("export", help="live forecasts for every ticker -> API JSON")
    export_cmd.add_argument("--out", type=Path, default=EXPORT_PATH)
    export_cmd.add_argument("--model", default=LIVE_MODEL)
    backtest_cmd = sub.add_parser("export-backtest", help="saved experiment -> dashboard backtest JSON")
    backtest_cmd.add_argument("--symbol", default="^GSPC")
    backtest_cmd.add_argument("--out", type=Path, default=BACKTEST_PATH)
    markets_cmd = sub.add_parser("backtest-markets", help="Ridge vs HAR on every ticker -> API JSON")
    markets_cmd.add_argument("--out", type=Path, default=MARKET_BACKTEST_PATH)
    args = parser.parse_args(argv)

    pd.set_option("display.width", 140)
    if args.command == "run":
        result = run_experiment(args.symbol, args.start, args.min_train_years)
        out_dir = RESULTS_DIR / args.symbol.replace("^", "")
        save_results(result, out_dir)
        print(f"{args.symbol}: {len(result['folds'])} folds, features: {', '.join(result['features'])}\n")
        print(result["summary"].round(4).to_string(), "\n")
        print(result["yearly"].round(4).to_string(), "\n")
        print(result["importance"].round(3).to_string())
        print(f"\nSaved to {out_dir}")
    elif args.command == "export":
        payload = export_forecasts(args.out, args.model)
        print(f"Wrote {len(payload['markets'])} {payload['model']} forecasts to {args.out}")
    elif args.command == "export-backtest":
        payload = export_backtest(args.symbol, args.out)
        print(f"Wrote {payload['forecasts']} backtest forecasts for {payload['symbol']} to {args.out}")
    elif args.command == "backtest-markets":
        payload = export_market_backtests(args.out)
        print(f"Wrote backtests for {len(payload['markets'])} markets to {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
