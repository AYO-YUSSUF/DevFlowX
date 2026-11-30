"""Small reproducible local training sweep for the offline demo."""

from __future__ import annotations

from sklearn.datasets import make_classification
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import make_pipeline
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
