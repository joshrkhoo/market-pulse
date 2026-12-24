from datetime import date

import numpy as np
import pandas as pd
import pytest

from research import data


def _bars(symbol: str, dates: list[str], closes: list[float], adj_factor: float = 1.0) -> pd.DataFrame:
    closes_arr = np.array(closes, dtype=float)
    return pd.DataFrame(
        {
            "date": pd.to_datetime(dates),
            "symbol": symbol,
            "open": closes_arr,
            "high": closes_arr * 1.01,
            "low": closes_arr * 0.99,
            "close": closes_arr,
            "adj_close": closes_arr * adj_factor,
            "volume": 1_000.0,
        }
    )


class FakeYahoo:
    """Serves prices from an in-memory table and records each request."""

    def __init__(self, table: pd.DataFrame):
        self.table = data.normalise(table)
        self.calls: list[tuple[list[str], date | None]] = []

    def __call__(self, symbols: list[str], start: date | None) -> pd.DataFrame:
        self.calls.append((list(symbols), start))
        rows = self.table[self.table["symbol"].isin(symbols)]
        if start is not None:
            rows = rows[rows["date"] >= pd.Timestamp(start)]
        return rows.copy()


DAYS = ["2026-01-05", "2026-01-06", "2026-01-07", "2026-01-08", "2026-01-09"]


def test_first_run_downloads_full_history(tmp_path):
    fake = FakeYahoo(pd.concat([_bars("AAA", DAYS, [1, 2, 3, 4, 5]), _bars("BBB", DAYS, [5, 4, 3, 2, 1])]))
    prices, report = data.update_prices(["AAA", "BBB"], path=tmp_path / "p.parquet", downloader=fake, today=date(2026, 1, 10))

    assert report["full"] == ["AAA", "BBB"]
    assert fake.calls == [(["AAA", "BBB"], None)]
    assert len(prices) == 10
    assert (tmp_path / "p.parquet").exists()


def test_incremental_run_only_fetches_recent_days_and_appends(tmp_path):
    path = tmp_path / "p.parquet"
    data.save_prices(_bars("AAA", DAYS[:3], [1, 2, 3]), path)
    fake = FakeYahoo(_bars("AAA", DAYS, [1, 2, 3, 4, 5]))

    prices, report = data.update_prices(["AAA"], path=path, downloader=fake, today=date(2026, 1, 10))

    assert report["incremental"] == ["AAA"]
    (symbols, start), = fake.calls
    assert start == date(2026, 1, 7) - pd.Timedelta(days=data.OVERLAP_DAYS)
    assert prices["date"].dt.strftime("%Y-%m-%d").tolist() == DAYS


def test_fresh_rows_replace_stale_rows(tmp_path):
    path = tmp_path / "p.parquet"
    data.save_prices(_bars("AAA", DAYS[:3], [1, 2, 999]), path)
    fake = FakeYahoo(_bars("AAA", DAYS, [1, 2, 3, 4, 5]))

    prices, _ = data.update_prices(["AAA"], path=path, downloader=fake, today=date(2026, 1, 10))

    assert prices.loc[prices["date"] == "2026-01-07", "close"].item() == 3


def test_readjusted_history_triggers_full_redownload(tmp_path):
    path = tmp_path / "p.parquet"
    # Stored with no adjustment; Yahoo now reports a dividend-adjusted history
    data.save_prices(_bars("AAA", DAYS[:3], [1, 2, 3], adj_factor=1.0), path)
    fake = FakeYahoo(_bars("AAA", DAYS, [1, 2, 3, 4, 5], adj_factor=0.98))

    prices, report = data.update_prices(["AAA"], path=path, downloader=fake, today=date(2026, 1, 10))

    assert report["readjusted"] == ["AAA"]
    assert fake.calls[-1] == (["AAA"], None)
    assert np.allclose(prices["adj_close"] / prices["close"], 0.98)


def test_tickers_outside_the_request_are_kept(tmp_path):
    path = tmp_path / "p.parquet"
    data.save_prices(pd.concat([_bars("AAA", DAYS[:3], [1, 2, 3]), _bars("OLD", DAYS[:3], [7, 7, 7])]), path)
    fake = FakeYahoo(_bars("AAA", DAYS, [1, 2, 3, 4, 5]))

    prices, _ = data.update_prices(["AAA"], path=path, downloader=fake, today=date(2026, 1, 10))

    assert set(prices["symbol"]) == {"AAA", "OLD"}


def test_normalise_drops_empty_rows_and_duplicates():
    frame = pd.concat([_bars("AAA", DAYS[:2], [1, 2]), _bars("AAA", DAYS[:1], [9])])
    frame.loc[len(frame)] = [pd.Timestamp("2026-01-08"), "AAA", np.nan, np.nan, np.nan, np.nan, np.nan, np.nan]

    out = data.normalise(frame)

    assert len(out) == 2
    # The later duplicate wins
    assert out.iloc[0]["close"] == 9


def test_log_returns_use_each_tickers_own_trading_days():
    # BBB is closed on Jan 6 (a local holiday). Its Jan 7 return must span Jan 5 -> Jan 7,
    # and Jan 6 must be NaN rather than 0.
    prices = pd.concat(
        [
            _bars("AAA", DAYS[:3], [100, 110, 121]),
            _bars("BBB", ["2026-01-05", "2026-01-07"], [50, 55]),
        ]
    )
    rets = data.log_returns(prices)

    assert rets.loc["2026-01-06", "AAA"] == pytest.approx(np.log(1.1))
    assert np.isnan(rets.loc["2026-01-06", "BBB"])
    assert rets.loc["2026-01-07", "BBB"] == pytest.approx(np.log(1.1))


def test_quality_check_flags_problems():
    rows = _bars("AAA", DAYS, [100, 100, 150, 150, 150])
    rows.loc[1, "high"] = 50
    rows.loc[3, "volume"] = 0
    gap = _bars("AAA", ["2026-02-02"], [150])
    report = data.check_quality(pd.concat([rows, gap], ignore_index=True))

    issues = set(report["issue"])
    assert {"high_below_low", "large_move", "zero_volume", "gap"} <= issues


def test_quality_check_skips_zero_volume_for_indices():
    rows = _bars("^IDX", DAYS, [1, 1, 1, 1, 1]).assign(volume=0.0)
    assert data.check_quality(rows).empty


def test_todays_possibly_unfinished_bar_is_not_stored(tmp_path):
    fake = FakeYahoo(_bars("AAA", DAYS, [1, 2, 3, 4, 5]))
    prices, _ = data.update_prices(["AAA"], path=tmp_path / "p.parquet", downloader=fake, today=date(2026, 1, 9))

    assert prices["date"].max() == pd.Timestamp("2026-01-08")


def test_log_returns_skip_non_positive_prices():
    prices = _bars("OIL", ["2020-04-17", "2020-04-20", "2020-04-21", "2020-04-22"], [18.27, -37.63, 10.01, 13.78])
    rets = data.log_returns(prices)["OIL"]
    assert rets.notna().sum() == 1
    assert rets.iloc[-1] == pytest.approx(np.log(13.78 / 10.01))
