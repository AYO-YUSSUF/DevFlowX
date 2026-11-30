# DevFlowX architecture and integration contract

## Product boundary

The prototype has one end-to-end user journey: create an experiment, record a run, attach a model version, and inspect the recorded lineage. Local development uses SQLite and seeded example records. Integrations can be swapped in behind the API without changing the browser contract.

```text
React dashboard
      │ JSON REST (frontend/src/contracts.ts)
      ▼
FastAPI routes (backend/app/main.py)
      │
      ├── local SQLite repository (backend/app/store.py)
      ├── synthetic-data training sweep (scikit-learn; persisted as runs)
      ├── AI suggestion provider (mock by default, Gemini when configured)
      └── graph repository (Neo4j when configured, SQLite projection fallback)
```

## Entity relationships

- An `Experiment` has zero or more `Run` records.
- A `Run` can produce zero or one `ModelVersion` in this prototype.
- A `ModelVersion` can have a `parent_model_id`, which records the prior version of the same named model.
- A `WorkflowGraph` is a projection of those records: `HAS_RUN`, `PRODUCED`, and `PARENT_OF` edges.

IDs are opaque strings. Timestamps are ISO 8601 UTC values. Metric values are numeric; parameter values may be arbitrary JSON. New API fields should be additive where possible. Coordinate breaking contract changes in the team before merging.

## API ownership contracts

- UI contribution reads/writes through `frontend/src/api.ts`; it must not reach into the database.
- AI suggestions use `POST /api/assistant/suggest`, with mock and Gemini providers. Do not add provider secrets to the browser bundle.
- The graph repository preserves the `WorkflowGraph` schema returned by `GET /api/graph`; SQLite remains the local fallback.
- `POST /api/experiments/{id}/tune` fits six logistic-regression candidates against one deterministic synthetic train/test split and records the measured metrics as runs. It intentionally does not load the experiment's dataset field or save fitted estimator files.
- `POST /api/experiments/{id}/tune-csv` accepts a CSV up to 10 MB and a numeric target name, median-splits the target, and records six random-forest classification trials. The upload is processed in memory; text identifiers are excluded and low-cardinality categorical columns are one-hot encoded.
- Azure contribution should document deployment configuration separately from the local startup path and keep secrets out of version control.

## Deliberate prototype limits

There is no authentication, multi-user access control, automatic conflict resolution, cloud persistence, or performance baseline. The local tuning action trains only on generated synthetic data; the seeded metrics remain illustrative, and neither is benchmark evidence for user data. Azure ML/AKS and persistent cloud storage are not deployed. Do not expose Gemini mode publicly until the API has access controls and usage limits.
