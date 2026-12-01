# DevFlowX

DevFlowX is a prototype workspace for tracking ML experiments and model versions, with an AI helper and graph view designed to plug into the same workflow.

## Current demo slice

- Create and inspect experiments.
- Run a reproducible local hyperparameter sweep over synthetic classification data, then persist measured metrics and model-version lineage through the typed REST API.
- Upload a local CSV and run a six-setting random-forest sweep to classify values above a numeric target's median.
- View experiment/run/model relationships in the dashboard, using Neo4j when configured and a SQLite projection otherwise.
- Ask for starter ML code or an error explanation through `/api/assistant/suggest`.
- Run assistant examples locally in deterministic mock mode without a Gemini key; opt into Gemini from the backend.
- Build and deploy the containerized prototype using the included Compose and Azure Container Apps guidance.

The seeded experiment and its original metrics are illustrative. The **Tune synthetic model** action performs six real local logistic-regression fits against a generated dataset. CSV training runs locally, accepts files up to 10 MB, and stores only run parameters and metrics in SQLite; it does not save uploaded files or fitted estimators. The CSV sweep median-splits its selected numeric target, so it evaluates high-versus-low classification rather than exact-value regression. Its fixed holdout comparison is an exploratory demo, not a benchmark claim. The Gemini helper defaults to mock mode. Live Gemini and Azure deployment require your own configuration; Azure ML and AKS have not been provisioned.

### Try the Spotify Kaggle dataset

Download the [Spotify Global Music Dataset on Kaggle](https://www.kaggle.com/datasets/wardabilal/spotify-global-music-dataset-20092025). Install `kagglehub` in your Python environment, then download it:

```python
import kagglehub

path = kagglehub.dataset_download("wardabilal/spotify-global-music-dataset-20092025")
print("Path to dataset files:", path)
```

Start DevFlowX locally, choose an experiment, select `backend/data/datasets/track_data_final.csv` (8,778 rows), leave the target as `track_popularity`, and click **Train CSV sweep**. The models predict whether track popularity is above the file's median and compare six `max_depth` settings. The dataset stays local and should not be committed to the repo. The test CSV in this workspace is ignored by Git.

## Run locally

Requirements: Python 3.10+ and Node.js 20+.

```sh
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

In a second terminal:

```sh
cd frontend
npm install
npm run dev
```

Open the Vite URL printed in the terminal. The API is at `http://localhost:8000`; its interactive docs are at `/docs`.

### Enable the live Gemini assistant

1. In [Google AI Studio API keys](https://aistudio.google.com/api-keys), create a key and copy it. Google’s [Gemini setup guide](https://ai.google.dev/gemini-api/docs/get-started#api-keys) explains the current key flow.
2. Copy `backend/.env.example` to `backend/.env` if you have not already done so. Set `AI_PROVIDER=gemini` and put the key after `GEMINI_API_KEY=`. Keep the key in this local, Git-ignored file; never put it in frontend variables, chat, screenshots, or GitHub.
3. Restart the backend from the `backend/` directory so it loads the new environment: `uvicorn app.main:app --reload --port 8000`.
4. In the dashboard, open the assistant and submit a suggestion to confirm live mode. The UI labels mock responses separately from Gemini responses.

The backend sends suggestion request fields to Google when Gemini mode is enabled. Do not submit secrets, private dataset contents, or sensitive personal information. Check Google AI Studio’s usage page and current billing tier before relying on the key for a presentation.

For Docker Compose, put the same settings in an ignored root `.env` file and restart the stack. The key remains server-side and must never be committed.

## Shared contracts

The TypeScript interfaces in `frontend/src/contracts.ts` mirror the API schemas in `backend/app/schemas.py`. Keep IDs and field names aligned when adding UI or service integrations.

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/experiments` | List experiments |
| POST | `/api/experiments` | Create an experiment |
| GET | `/api/experiments/{id}` | Get experiment with runs and model versions |
| POST | `/api/experiments/{id}/runs` | Record a run and optional model version |
| POST | `/api/experiments/{id}/tune` | Train and record a six-value local sweep on synthetic data |
| POST | `/api/experiments/{id}/tune-csv` | Upload a CSV (`file`, `target_column`) and record local classification trials |
| GET | `/api/graph` | Get graph-shaped workflow data for visualization |
| POST | `/api/assistant/suggest` | Generate starter code or explain an ML error |
| GET | `/api/health` | Health check |

## Service boundaries

- SQLite is the local demo repository. Keep API behavior independent of the storage choice.
- The assistant provider interface supports deterministic mock mode and the Google Gen AI Python SDK. See the [Gemini quick start](https://ai.google.dev/gemini-api/docs/get-started) and [Python SDK docs](https://googleapis.github.io/python-genai/).
- Gemini receives only the suggestion request fields. The UI discloses this before submit; users should not include secrets, personal data, or private dataset contents.
- The graph endpoint keeps one response contract across Neo4j and SQLite fallback providers.
- Azure deployment remains optional for local development. Never commit credentials.

## Team ownership handoff

Each person owns one reviewable slice. Build against the shared API and data contracts above, keep the local demo working, and include a short handoff note with changed files, run steps, decisions, and known gaps.

### Savage — UI and experiment dashboard (integrated in `main`)

- **Build:** polish the experiment list/detail and create form, run status, and a simple hyperparameter visualization. Use mock data if an API field is not ready; coordinate contract changes before depending on them.
- **Deliver:** UI changes, screenshots or a short walkthrough, and the API fields/endpoints the UI needs.
- **Done when:** a user can create and inspect an experiment in the local demo, with validation plus empty, loading, and error states.
- **Start in:** `frontend/src/App.tsx` and `frontend/src/styles.css`.
- **Keep in scope:** prioritize the form, dashboard, and chart; leave drag-and-drop pipeline editing for later.
- **Integrated:** experiment dashboard, run history, and F1-versus-numeric-setting chart. The local sweep adds real measured runs to the view.

### TAh — Gemini-assisted ML helper (integrated in `main`)

- **Integrated:** starter-code and error-explanation flows, deterministic local mock, and server-side Gemini provider.
- **API:** `POST /api/assistant/suggest`; contract in `backend/app/schemas.py` and `frontend/src/contracts.ts`.
- **Configuration:** `AI_PROVIDER=mock` by default; set `AI_PROVIDER=gemini`, `GEMINI_API_KEY`, and optionally `GEMINI_MODEL` in `backend/.env` to use Gemini.
- **Handoff:** configure a Gemini key for a live provider demo, and keep keys out of frontend code and version control.
- **Prototype limit:** generated suggestions are not executed or guaranteed correct. The app has no authentication or rate limiting, so do not expose Gemini mode publicly without adding access controls and usage limits.

### Tobenna — Neo4j experiment and version graph (integrated in `main`)

- **Build:** Neo4j schema and queries for experiments, runs, model versions, and parent/change relationships. Provide seed data and connect it behind the existing `GET /api/graph` response contract.
- **Deliver:** schema note, seed script, graph repository/queries, and local setup or mock fallback.
- **Done when:** the dashboard can trace a run to its experiment and show at least two related model versions.
- **Keep in scope:** make version history transparent; defer automatic concurrent merge/conflict resolution.

### Pauline — Azure deployment and CI (deployment path and CI in `main`)

- **Build:** a reproducible deployment path appropriate to the available class account, plus CI configuration if time and repo access allow. Preserve local development as a working path.
- **Deliver:** deployment files or a step-by-step walkthrough, environment-variable/secrets list, assumptions about Azure access and cost, and CI configuration if feasible.
- **Done when:** another teammate can reproduce the local run and follow the documented Azure path; secrets are not committed.
- **Keep in scope:** do not create paid cloud resources without the team's budget/access plan; clearly mark any Azure ML or AKS part that is documented or mocked rather than deployed.

### Shared integration expectations

- Agree on changes to `frontend/src/contracts.ts` and `backend/app/schemas.py` before relying on new fields.
- Keep the app runnable without Gemini, Neo4j, or Azure credentials; use mock/local providers as needed.
- At each check-in, report what is working, what is next, blockers, and any contract change needed.
- If a task is blocked or unfinished, hand over its current files and notes so another teammate can continue without restarting.

## Spotify CSV integration test

Run from `backend/` after placing the downloaded `track_data_final.csv` in `data/datasets/`:

```sh
pip install pytest
pytest tests/test_spotify_csv_upload.py -q
```

This dataset-backed API integration test passed locally (`1 passed`). The fixed 25% holdout sweep produced best F1 **0.784** and accuracy **0.764** at tree depth 12, using median popularity 58 as the positive-class threshold. These exploratory results are recorded for reproducibility, not as a general performance claim.

## Current limitations

This is a course-project prototype. It has no authentication, multi-user collaboration, production data controls, or measured performance claims. The Azure Container Apps files document a deployment path but do not establish a cloud deployment; Azure ML and AKS are not provisioned. I attempted to claim Azure for Students, but account sign-in required an authenticator method. The account settings reported that no authentication method was available, so I could not complete sign-in or subscription setup. This access limitation prevented Azure deployment. The local sweep uses synthetic data and is not evidence of performance on a real dataset. Generated code suggestions must be reviewed by a person.
