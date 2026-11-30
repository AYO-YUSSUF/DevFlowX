import json
import logging
import os
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from . import store
from .assistant.providers import (
    AssistantConfigurationError,
    AssistantProviderError,
    get_assistant_provider,
)
from .graph import create_graph_repository
from .graph.mock_repository import MockGraphRepository
from .training import run_csv_classification_sweep, run_local_sweep
from .schemas import (
    Experiment,
    ExperimentCreate,
    AssistantSuggestionRequest,
    AssistantSuggestionResponse,
    GraphEdge,
    GraphNode,
    ModelVersion,
    Run,
    RunCreate,
    WorkflowGraph,
)

logger = logging.getLogger(__name__)
graph_repository: Any | None = None


def model_from_row(row) -> ModelVersion:
    return ModelVersion(
        id=row["id"], experiment_id=row["experiment_id"], run_id=row["run_id"],
        name=row["name"], version=row["version"], created_at=row["created_at"],
        metrics=store.decode(row["metrics_json"]), parent_model_id=row["parent_model_id"],
    )


def run_from_row(row, model=None) -> Run:
    return Run(
        id=row["id"], experiment_id=row["experiment_id"], status=row["status"],
        created_at=row["created_at"], parameters=store.decode(row["parameters_json"]),
        metrics=store.decode(row["metrics_json"]), notes=row["notes"], model_version=model,
    )


def experiment_from_db(db, row) -> Experiment:
    models = [model_from_row(item) for item in db.execute(
        "SELECT * FROM models WHERE experiment_id=? ORDER BY version", (row["id"],)
    )]
    by_run = {model.run_id: model for model in models}
    runs = [run_from_row(item, by_run.get(item["id"])) for item in db.execute(
        "SELECT * FROM runs WHERE experiment_id=? ORDER BY created_at DESC", (row["id"],)
    )]
    return Experiment(
        id=row["id"], name=row["name"], task=row["task"], dataset=row["dataset"],
        description=row["description"], status=row["status"], created_at=row["created_at"],
        updated_at=row["updated_at"], parameters=store.decode(row["parameters_json"]),
        runs=runs, model_versions=models,
    )


@asynccontextmanager
async def lifespan(_: FastAPI):
    global graph_repository
    store.initialize()
    graph_repository = create_graph_repository(store)
    try:
        yield
    finally:
        if graph_repository is not None:
            try:
                graph_repository.close()
            except Exception:
                logger.exception("Error while closing the graph repository")
            graph_repository = None

allowed_origins = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
    ).split(",")
    if origin.strip()
]


app = FastAPI(title="DevFlowX API", version="0.1.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_methods=["*"], allow_headers=["*"],
)


@app.post("/api/assistant/suggest", response_model=AssistantSuggestionResponse)
def suggest_ml_code(payload: AssistantSuggestionRequest):
    """Return a mock or Gemini-generated ML suggestion."""
    try:
        provider = get_assistant_provider()
    except AssistantConfigurationError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    try:
        return provider.suggest(payload)
    except AssistantProviderError as exc:
        logger.warning("ML assistant provider failed (%s)", str(exc))
        raise HTTPException(
            status_code=502,
            detail="The assistant could not generate a suggestion. Check provider settings and try again.",
        ) from exc


@app.get("/api/health")
def health():
    return {"status": "ok", "service": "devflowx-api"}


@app.get("/api/experiments", response_model=list[Experiment])
def list_experiments():
    with store.connect() as db:
        return [experiment_from_db(db, row) for row in db.execute(
            "SELECT * FROM experiments ORDER BY updated_at DESC"
        )]


@app.post("/api/experiments", response_model=Experiment, status_code=201)
def create_experiment(payload: ExperimentCreate):
    created = store.now()
    experiment_id = store.create_id("exp")
    with store.connect() as db:
        db.execute(
            "INSERT INTO experiments VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (experiment_id, payload.name, payload.task, payload.dataset, payload.description,
             "active", created, created, json.dumps(payload.parameters)),
        )
        row = db.execute("SELECT * FROM experiments WHERE id=?", (experiment_id,)).fetchone()
        return experiment_from_db(db, row)


@app.get("/api/experiments/{experiment_id}", response_model=Experiment)
def get_experiment(experiment_id: str):
    with store.connect() as db:
        row = db.execute("SELECT * FROM experiments WHERE id=?", (experiment_id,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Experiment not found")
        return experiment_from_db(db, row)


@app.post("/api/experiments/{experiment_id}/runs", response_model=Run, status_code=201)
def create_run(experiment_id: str, payload: RunCreate):
    return persist_run(experiment_id, payload)


def persist_run(experiment_id: str, payload: RunCreate) -> Run:
    created, run_id = store.now(), store.create_id("run")
    with store.connect() as db:
        experiment = db.execute("SELECT * FROM experiments WHERE id=?", (experiment_id,)).fetchone()
        if experiment is None:
            raise HTTPException(status_code=404, detail="Experiment not found")
        db.execute(
            "INSERT INTO runs VALUES (?, ?, ?, ?, ?, ?, ?)",
            (run_id, experiment_id, payload.status, created, json.dumps(payload.parameters),
             json.dumps(payload.metrics), payload.notes),
        )
        model = None
        if payload.model_name:
            version = db.execute(
                "SELECT COALESCE(MAX(version), 0) + 1 FROM models WHERE experiment_id=? AND name=?",
                (experiment_id, payload.model_name),
            ).fetchone()[0]
            parent = db.execute(
                "SELECT id FROM models WHERE experiment_id=? AND name=? ORDER BY version DESC LIMIT 1",
                (experiment_id, payload.model_name),
            ).fetchone()
            model_id = store.create_id("model")
            db.execute(
                "INSERT INTO models VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                (model_id, experiment_id, run_id, payload.model_name, version, created,
                 json.dumps(payload.metrics), parent[0] if parent else None),
            )
            model = model_from_row(db.execute("SELECT * FROM models WHERE id=?", (model_id,)).fetchone())
        db.execute("UPDATE experiments SET updated_at=? WHERE id=?", (created, experiment_id))
        row = db.execute("SELECT * FROM runs WHERE id=?", (run_id,)).fetchone()
        return run_from_row(row, model)


@app.post("/api/experiments/{experiment_id}/tune", response_model=list[Run], status_code=201)
def tune_experiment(experiment_id: str):
    """Run a local synthetic-data sweep and record every measured trial."""
    with store.connect() as db:
        exists = db.execute(
            "SELECT 1 FROM experiments WHERE id=?", (experiment_id,)
        ).fetchone()
    if exists is None:
        raise HTTPException(status_code=404, detail="Experiment not found")

    recorded = []
    for trial in run_local_sweep():
        payload = RunCreate(
            status="succeeded",
            parameters=trial["parameters"],
            metrics=trial["metrics"],
            model_name="local-logistic-regression",
            notes=(
                "Trained locally on synthetic-classification-v1. "
                "This demo run does not read the experiment's dataset reference."
            ),
        )
        recorded.append(persist_run(experiment_id, payload))
    return recorded


@app.post("/api/experiments/{experiment_id}/tune-csv", response_model=list[Run], status_code=201)
async def tune_experiment_from_csv(
    experiment_id: str,
    file: UploadFile = File(...),
    target_column: str = Form(...),
):
    """Train and record a local classification sweep from an uploaded CSV."""
    if not (file.filename or "").lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Upload a .csv file.")
    with store.connect() as db:
        exists = db.execute(
            "SELECT 1 FROM experiments WHERE id=?", (experiment_id,)
        ).fetchone()
    if exists is None:
        raise HTTPException(status_code=404, detail="Experiment not found")

    csv_bytes = await file.read(10_000_001)
    if len(csv_bytes) > 10_000_000:
        raise HTTPException(status_code=413, detail="CSV uploads are limited to 10 MB.")
    try:
        trials = run_csv_classification_sweep(csv_bytes, target_column.strip())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    model_name = f"csv-{target_column.strip().lower().replace(' ', '-')}-classifier"[:80]
    return [
        persist_run(
            experiment_id,
            RunCreate(
                status="succeeded",
                parameters=trial["parameters"],
                metrics=trial["metrics"],
                model_name=model_name,
                notes=trial["notes"],
            ),
        )
        for trial in trials
    ]


@app.get("/api/graph", response_model=WorkflowGraph)
def get_graph():
    """Return the same WorkflowGraph contract from Neo4j or SQLite fallback."""
    global graph_repository
    if graph_repository is None:
        graph_repository = MockGraphRepository(store)

    try:
        # SQLite remains the source of truth. Reconcile before reading so runs
        # created by this API appear in Neo4j even if a prior sync was skipped.
        graph_repository.sync_from_store(store)
        return graph_repository.get_graph()
    except Exception:
        logger.exception(
            "Graph provider failed while serving /api/graph; returning the "
            "SQLite graph projection instead."
        )
        return MockGraphRepository(store).get_graph()
