"""Dataset-backed smoke test for the DevFlowX CSV training endpoint."""

import asyncio
from io import BytesIO
from pathlib import Path

import pytest
from fastapi import UploadFile

from app import store
from app.main import create_experiment, tune_experiment_from_csv
from app.schemas import ExperimentCreate


DATASET = Path(__file__).parents[1] / "data" / "datasets" / "track_data_final.csv"


def test_spotify_csv_upload_trains_and_records_six_trials(tmp_path, monkeypatch):
    if not DATASET.exists():
        pytest.skip("Download the Spotify Kaggle dataset into backend/data/datasets to run this integration test.")

    monkeypatch.setattr(store, "DATA_PATH", tmp_path / "spotify-test.sqlite3")
    store.initialize()
    experiment = create_experiment(ExperimentCreate(
        name="Spotify popularity test",
        task="Above-median popularity classification",
        dataset="spotify-global-music-dataset-20092025/track_data_final.csv",
        description="Dataset-backed CSV upload integration test.",
        parameters={},
    ))
    upload = UploadFile(
        file=BytesIO(DATASET.read_bytes()),
        filename=DATASET.name,
    )

    runs = asyncio.run(tune_experiment_from_csv(
        experiment.id,
        upload,
        "track_popularity",
    ))

    assert len(runs) == 6
    assert {run.parameters["max_depth"] for run in runs} == {4, 8, 12, 16, 24, 32}
    assert all(run.experiment_id == experiment.id for run in runs)
    assert all(run.model_version is not None for run in runs)
    assert [run.model_version.version for run in runs] == [1, 2, 3, 4, 5, 6]
    assert all("accuracy" in run.metrics and "f1" in run.metrics for run in runs)
    assert max(run.metrics["f1"] for run in runs) > 0.70
    assert all(run.parameters["target_threshold"] == 58.0 for run in runs)

