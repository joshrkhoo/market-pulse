"""
Next-week volatility forecasting: run the walk-forward experiment, or export live forecasts.

    python -m research.volatility run                 # S&P 500 experiment -> research/results/
    python -m research.volatility run --symbol XLK    # any ticker in the store
    python -m research.volatility export              # forecasts for every ticker -> API JSON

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

# 1990 is when the VIX starts, so every model gets the same rows and the full feature set
SAMPLE_START = "1990-01-01"
MIN_TRAIN_YEARS = 15
BENCHMARK = "HAR"

# Model used for the live dashboard forecasts (chosen from the experiment; see README)
LIVE_MODEL = "Ridge"


def model_factories(frame: pd.DataFrame, feature_list: list[str]) -> dict[str, evaluate.ModelFactory]:
    returns = frame["r"]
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


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Next-week volatility forecasting")
    sub = parser.add_subparsers(dest="command", required=True)
    run_cmd = sub.add_parser("run", help="walk-forward experiment for one ticker")
    run_cmd.add_argument("--symbol", default="^GSPC")
    run_cmd.add_argument("--start", default=SAMPLE_START)
    run_cmd.add_argument("--min-train-years", type=int, default=MIN_TRAIN_YEARS)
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
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
