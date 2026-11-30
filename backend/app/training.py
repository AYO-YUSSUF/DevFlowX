"""Small reproducible local training sweep for the offline demo."""

from __future__ import annotations

from io import BytesIO

import pandas as pd
from sklearn.datasets import make_classification
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import make_pipeline, Pipeline
from sklearn.preprocessing import OneHotEncoder
from sklearn.preprocessing import StandardScaler


LOCAL_C_VALUES = (0.03, 0.1, 0.3, 1.0, 3.0, 10.0)


def run_local_sweep() -> list[dict]:
    """Train one classifier per C value against the same deterministic split.

    This is a runnable integration demo, not a substitute for the experiment's
    referenced dataset. Keeping the split fixed makes comparisons repeatable.
    """
    features, labels = make_classification(
        n_samples=1200,
        n_features=14,
        n_informative=7,
        n_redundant=3,
        n_repeated=0,
        n_classes=2,
        weights=[0.68, 0.32],
        class_sep=0.9,
        flip_y=0.02,
        random_state=42,
    )
    x_train, x_test, y_train, y_test = train_test_split(
        features,
        labels,
        test_size=0.25,
        random_state=42,
        stratify=labels,
    )

    trials = []
    for c_value in LOCAL_C_VALUES:
        estimator = make_pipeline(
            StandardScaler(),
            LogisticRegression(C=c_value, max_iter=1000, random_state=42),
        )
        estimator.fit(x_train, y_train)
        predictions = estimator.predict(x_test)
        trials.append({
            "parameters": {
                "C": c_value,
                "max_iter": 1000,
                "dataset": "synthetic-classification-v1",
            },
            "metrics": {
                "accuracy": float(accuracy_score(y_test, predictions)),
                "f1": float(f1_score(y_test, predictions, zero_division=0)),
            },
        })
    return trials


def run_csv_classification_sweep(csv_bytes: bytes, target_column: str) -> list[dict]:
    """Train popularity-classification candidates from an uploaded CSV.

    Numeric targets are split at their median. High-cardinality identifiers and
    free-text names are excluded to keep this small local demo practical.
    """
    try:
        frame = pd.read_csv(BytesIO(csv_bytes))
    except Exception as exc:
        raise ValueError("Could not parse the uploaded CSV.") from exc

    if target_column not in frame.columns:
        raise ValueError(f"Target column '{target_column}' was not found in the CSV.")
    target = pd.to_numeric(frame[target_column], errors="coerce")
    valid = target.notna()
    frame = frame.loc[valid].reset_index(drop=True)
    target = target.loc[valid].reset_index(drop=True)
    if len(frame) < 100:
        raise ValueError("CSV must contain at least 100 rows with a numeric target value.")

    threshold = float(target.median())
    labels = (target > threshold).astype(int)
    if labels.nunique() != 2 or labels.value_counts().min() < 2:
        raise ValueError("The target needs enough values both above and at/below its median.")

    features = frame.drop(columns=[target_column]).copy()
    ignored_columns = []
    for column in list(features.columns):
        normalized = str(column).strip().lower()
        if normalized in {"track_id", "album_id", "track_name", "artist_name", "album_name"}:
            ignored_columns.append(column)
            continue
        if "release_date" in normalized:
            parsed = pd.to_datetime(features[column], errors="coerce", format="mixed")
            features[f"{column}_year"] = parsed.dt.year
            features[f"{column}_month"] = parsed.dt.month
            ignored_columns.append(column)
    if ignored_columns:
        features = features.drop(columns=ignored_columns)

    for column in features.select_dtypes(include="bool").columns:
        features[column] = features[column].astype("int64")

    categorical_columns = []
    numeric_columns = []
    for column in features.columns:
        series = features[column]
        if pd.api.types.is_numeric_dtype(series):
            numeric_columns.append(column)
        elif series.nunique(dropna=True) <= min(100, max(20, len(series) // 10)):
            categorical_columns.append(column)

    kept_columns = numeric_columns + categorical_columns
    if not numeric_columns and not categorical_columns:
        raise ValueError("No usable numeric or low-cardinality categorical feature columns were found.")
    features = features[kept_columns].replace([float("inf"), float("-inf")], pd.NA)

    transformers = []
    if numeric_columns:
        transformers.append(("numeric", SimpleImputer(strategy="median"), numeric_columns))
    if categorical_columns:
        categorical_pipeline = Pipeline([
            ("imputer", SimpleImputer(strategy="most_frequent")),
            ("onehot", OneHotEncoder(
                handle_unknown="ignore", min_frequency=10, max_categories=30,
            )),
        ])
        transformers.append(("categorical", categorical_pipeline, categorical_columns))
    preprocessing = ColumnTransformer(transformers, remainder="drop")

    x_train, x_test, y_train, y_test = train_test_split(
        features, labels, test_size=0.25, random_state=42, stratify=labels,
    )
    trials = []
    for depth in (4, 8, 12, 16, 24, 32):
        estimator = make_pipeline(
            preprocessing,
            RandomForestClassifier(
                n_estimators=100,
                max_depth=depth,
                random_state=42,
                n_jobs=1,
                class_weight="balanced",
            ),
        )
        estimator.fit(x_train, y_train)
        predictions = estimator.predict(x_test)
        trials.append({
            "parameters": {
                "n_estimators": 100,
                "max_depth": depth,
                "target_threshold": threshold,
            },
            "metrics": {
                "accuracy": float(accuracy_score(y_test, predictions)),
                "f1": float(f1_score(y_test, predictions, zero_division=0)),
            },
            "notes": (
                f"CSV rows={len(frame)}; target={target_column}; "
                f"positive class means target > median ({threshold:g}); "
                f"features={len(kept_columns)}."
            ),
        })
    return trials
