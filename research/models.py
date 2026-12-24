"""
Volatility forecasting models. Every model predicts next week's average daily variance.

All models share one interface so the evaluator can treat them the same way:
    model.fit(X_train, y_train)   X is the feature frame (indexed by date), y the target
    model.predict(X_test)         returns variance forecasts as a numpy array

Baselines:  Naive, HAR, HAR-log, GARCH(1,1)
ML models:  Ridge, LightGBM (both on the full feature set)
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
import pandas as pd
from sklearn.base import clone
from sklearn.linear_model import LinearRegression, RidgeCV
from sklearn.model_selection import TimeSeriesSplit
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from research.features import HAR_FEATURES, HORIZON, VARIANCE_FLOOR

# Share of each training set held back (at its end) to estimate the log-retransform correction
SMEARING_HOLDOUT = 0.2


class Naive:
    """Next week's variance = last week's realised variance. The bar every model must clear."""

    name = "Naive"
    features = ["har_w"]

    def fit(self, X: pd.DataFrame, y: pd.Series) -> "Naive":
        return self

    def predict(self, X: pd.DataFrame) -> np.ndarray:
        return np.exp(X["har_w"].to_numpy())


class HAR:
    """
    Corsi's (2009) HAR model: OLS of next week's variance on last day / week / month variance.
    Each horizon stands for a different kind of trader (intraday, weekly, monthly), which is
    why three simple averages capture volatility's long memory so well.
    """

    name = "HAR"
    features = HAR_FEATURES

    def fit(self, X: pd.DataFrame, y: pd.Series) -> "HAR":
        self.model = LinearRegression().fit(np.exp(X[self.features]), y)
        return self

    def predict(self, X: pd.DataFrame) -> np.ndarray:
        # OLS in levels can go negative after a calm spell; floor it
        return np.clip(self.model.predict(np.exp(X[self.features])), VARIANCE_FLOOR, None)


@dataclass
class LogTargetModel:
    """
    Fits any sklearn regressor on log(features) -> log(variance), then converts back.

    Variance is skewed (a few crisis weeks dwarf everything), so fitting in logs is far more
    stable. But exp(mean of logs) underestimates the mean, so forecasts are scaled by a
    "smearing" factor mean(exp(residual)) (Duan, 1983). The factor is estimated on the last
    SMEARING_HOLDOUT of the training set, out of sample, so flexible models like LightGBM
    can't fake a small correction by memorising their own training data.
    """

    name: str
    estimator: object
    features: list[str]
    smearing: float = field(default=1.0, init=False)

    def _fit_estimator(self, X: pd.DataFrame, y: pd.Series):
        return clone(self.estimator).fit(X[self.features], np.log(y.clip(lower=VARIANCE_FLOOR)))

    def fit(self, X: pd.DataFrame, y: pd.Series) -> "LogTargetModel":
        split = int(len(X) * (1 - SMEARING_HOLDOUT))
        # Leave a HORIZON-row gap so holdout labels don't overlap the fitting rows' labels
        fit_end = max(split - HORIZON, 1)
        if split < len(X) and fit_end > 10:
            early = self._fit_estimator(X.iloc[:fit_end], y.iloc[:fit_end])
            resid = np.log(y.iloc[split:].clip(lower=VARIANCE_FLOOR)) - early.predict(X[self.features].iloc[split:])
            self.smearing = float(np.mean(np.exp(resid)))
        self.model = self._fit_estimator(X, y)
        return self

    def predict(self, X: pd.DataFrame) -> np.ndarray:
        return np.exp(self.model.predict(X[self.features])) * self.smearing


def har_log() -> LogTargetModel:
    """HAR fitted in logs: same three inputs, more robust to crisis outliers."""
    return LogTargetModel("HAR-log", LinearRegression(), HAR_FEATURES)


def ridge(features: list[str]) -> LogTargetModel:
    """
    Ridge regression on every feature. Penalty strength is chosen by time-ordered CV inside
    the training set (TimeSeriesSplit with a gap), never by looking at the test year.
    """
    cv = TimeSeriesSplit(n_splits=5, gap=HORIZON)
    estimator = make_pipeline(StandardScaler(), RidgeCV(alphas=np.logspace(-3, 3, 13), cv=cv))
    return LogTargetModel("Ridge", estimator, features)


def lightgbm(features: list[str], seed: int = 0) -> LogTargetModel:
    """
    Gradient-boosted trees on every feature. Settings are deliberately conservative
    (shallow trees, big leaves, slow learning rate, row/column subsampling) and were not
    tuned on test years. With noisy financial data, variance is the enemy, not bias.
    """
    from lightgbm import LGBMRegressor

    estimator = LGBMRegressor(
        n_estimators=400,
        learning_rate=0.02,
        num_leaves=15,
        min_child_samples=100,
        subsample=0.8,
        subsample_freq=1,
        colsample_bytree=0.8,
        reg_lambda=1.0,
        random_state=seed,
        verbose=-1,
    )
    return LogTargetModel("LightGBM", estimator, features)


class GARCH:
    """
    GARCH(1,1): today's variance = omega + alpha * (yesterday's shock)^2 + beta * yesterday's variance.
    Fitted by maximum likelihood on daily returns up to the end of the training set, then run
    forward over the test period with those parameters frozen (no refitting on test data).
    The forecast is the average of the 1..5-day-ahead variance forecasts.
    """

    name = "GARCH"
    features: list[str] = []

    def __init__(self, returns: pd.Series, horizon: int = HORIZON):
        # arch works best with returns in percent
        self.returns = returns.dropna() * 100
        self.horizon = horizon

    def fit(self, X: pd.DataFrame, y: pd.Series) -> "GARCH":
        from arch import arch_model

        train_end = X.index.max()
        later = self.returns.index[self.returns.index > train_end]
        model = arch_model(self.returns, mean="Constant", vol="GARCH", p=1, q=1, dist="normal")
        # last_obs is exclusive: estimate on everything up to and including train_end
        self.result = model.fit(last_obs=later[0] if len(later) else None, disp="off")
        return self

    def predict(self, X: pd.DataFrame) -> np.ndarray:
        forecast = self.result.forecast(horizon=self.horizon, start=X.index.min(), reindex=False)
        mean_variance = forecast.variance.mean(axis=1) / 100**2
        return mean_variance.reindex(X.index).to_numpy()
