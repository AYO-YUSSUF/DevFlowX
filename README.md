# Project Title: DevFlowX

DevFlowX is a prototype development workspace for machine-learning engineers. It brings experiment tracking, local hyperparameter sweeps, model-version lineage, and an AI-assisted coding helper into one dashboard. For the demonstrated Spotify dataset workflow, it trains and compares random-forest classifiers that predict whether track popularity is above the dataset median.

## 👥 Team Members & Contributions

Five-person team contributions are documented below. Replace each **add url here** with the member's GitHub profile URL before submission. The repository history is the record of code contributions.

- **Project lead — AbdulQuayyum(Ayo)[GitHub Username: AYO-YUSSUF]** — CSV training flow, project coordination, and end-to-end demo.
- **Savage [GitHub Username: sadiebird5]** — Experiment dashboard UI, experiment/run views, and hyperparameter chart.
- **TAh [GitHub Username: Zagadad237]** — AI assistant interface and Gemini/mock provider integration.
- **Tobenna [GitHub Username: TBONEstuff]** — Experiment/model lineage graph, Neo4j repository, and SQLite graph fallback.
- **Pauline [GitHub Username: pekoma1]** — Containerized deployment path, CI, and Azure deployment documentation.

---

## 🚀 Live Demo

- **Application URL:** [LOCAL: http://127.0.0.1:5173/](https://devflowx-production-98cec07b.up.railway.app/)
- Local development:  (only works after running the app on your own computer) http://127.0.0.1:5173/
- The application is currently a local prototype. No public live deployment is configured.

### 🎥 Project Walkthrough - A Demo GIF

![DevFlowX project walkthrough](assets/demo.gif)

---

## ✨ What works in the current prototype

- Create and inspect experiments and their runs.
- Run a reproducible six-setting logistic-regression sweep over generated synthetic classification data.
- Upload a local CSV and run a six-setting random-forest classification sweep.
- View experiment, run, and model-version relationships in the dashboard. Neo4j can serve the graph; SQLite provides a local fallback.
- Request starter ML code or an explanation of an error through the assistant endpoint. The default mock provider works without an API key; Gemini is an optional backend integration.
- Run the frontend and API locally, or use the included Docker Compose setup.

The seeded experiment and its initial metrics are illustrative. A sweep trains models locally and records measured metrics and lineage. CSV uploads up to 10 MB are processed in memory; uploaded files and fitted estimators are not persisted. For numeric targets, the CSV workflow splits labels at the target median, so the Spotify demonstration is high-versus-low classification, not exact-value popularity regression. The fixed holdout experiment is exploratory and is not a general performance claim.

---

## 🛠️ Installation & Setup

### Prerequisites

- Python 3.10 or newer and `pip`
- Node.js 20 or newer and `npm`
- Git
- Optional: Docker Desktop for Compose; Neo4j credentials for a hosted graph; a Gemini API key for live assistant responses

### Local Installation

Clone the repository and enter its directory:

```bash
git clone https://github.com/AYO-YUSSUF/DevFlowX.git
cd DevFlowX
```

Start the backend in a terminal:

```bash
cd backend
python -m venv .venv
# macOS/Linux:
source .venv/bin/activate
# Windows PowerShell instead:
# .venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

In a second terminal, start the frontend:

```bash
cd frontend
npm install
npm run dev -- --host 127.0.0.1
```

Open the Vite URL printed in the frontend terminal (normally `http://127.0.0.1:5173`). The API is at `http://127.0.0.1:8000`; interactive API documentation is at `http://127.0.0.1:8000/docs`. Stop each process with **Ctrl+C** in its terminal.

The assistant defaults to mock mode. To use Gemini locally, copy `backend/.env.example` to `backend/.env`, set `AI_PROVIDER=gemini`, and provide `GEMINI_API_KEY`. Keep credentials on the backend and out of Git. Do not expose Gemini mode publicly without authentication and request limits.

### Docker Compose

With Docker Desktop running, use the repository root:

```bash
docker compose up --build
```

Compose uses mock assistant mode by default. Service configuration and optional Neo4j setup are described in [DEPLOYMENT.md](DEPLOYMENT.md).

---

## 📊 Dataset

- **Source:** [Spotify Global Music Dataset (2009–2025), Kaggle](https://www.kaggle.com/datasets/wardabilal/spotify-global-music-dataset-20092025)
- **Demo file:** `track_data_final.csv`, 8,778 rows in the tested copy. The dataset includes track popularity and track metadata/audio-feature columns; the selected numeric target is `track_popularity`.
- **Data pipeline:** Download the data locally with `kagglehub`, then select `track_data_final.csv` in the dashboard's CSV dataset control. The dataset is not committed to this repository. For the tested layout, place it at `backend/data/datasets/track_data_final.csv`.

```python
import kagglehub

path = kagglehub.dataset_download("wardabilal/spotify-global-music-dataset-20092025")
print("Path to dataset files:", path)
```

In DevFlowX, choose an experiment, select the CSV, set the target to `track_popularity`, and choose **Train CSV sweep**. The workflow labels tracks above the numeric target median as positive and compares six `max_depth` values. It excludes identifier/name text columns, derives year/month from release dates when present, imputes missing values, and one-hot encodes supported low-cardinality categories.

---

## 🧠 Model Architecture & Training

DevFlowX is an ML workflow tool rather than one single predictive model. Its current dataset-backed example is:

- **Algorithm:** `RandomForestClassifier`, with 100 trees per candidate and maximum depths 4, 8, 12, 16, 24, and 32.
- **Task:** Binary classification of whether Spotify `track_popularity` is above its median (58 in the recorded dataset test).
- **Frameworks:** Python, pandas, scikit-learn, FastAPI; React, TypeScript, and Vite for the dashboard.
- **Preprocessing:** Median imputation for numeric columns, most-frequent imputation and one-hot encoding for eligible categorical columns, and removal of identifier/name fields from features.
- **Training/evaluation:** A stratified 75/25 train/test split with `random_state=42`. Candidates are compared using F1 and accuracy. The split is fixed for repeatability; there is no reported epoch count or neural-network loss function because this example uses random forests.
- **Other demo path:** The synthetic-data sweep fits six standardized logistic-regression classifiers with different `C` values. Its generated data is not the Spotify dataset.

---

## 📈 Evaluation & Results

The recorded Spotify CSV integration test used the fixed 25% holdout split and selected the best of six tree-depth candidates by F1. The best candidate was depth 12:

| Metric | Training Set | Test Set (holdout) |
| :--- | :--- | :--- |
| F1-score | Not recorded | 0.784 |
| Accuracy | Not recorded | 0.764 |

The positive-class threshold was popularity **58**. Training metrics were not recorded, so they are marked accordingly. These results are a single exploratory run on one dataset and split, not a benchmark or a guarantee of future performance. The Spotify API integration test is documented in `backend/tests/test_spotify_csv_upload.py`; its recorded result was `1 passed`.

---

## 🔌 API & Service Boundaries

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/experiments` | List experiments |
| POST | `/api/experiments` | Create an experiment |
| GET | `/api/experiments/{id}` | Get experiment with runs and model versions |
| POST | `/api/experiments/{id}/runs` | Record a run and optional model version |
| POST | `/api/experiments/{id}/tune` | Run and record a six-value synthetic-data sweep |
| POST | `/api/experiments/{id}/tune-csv` | Upload a CSV and record local classification trials |
| GET | `/api/graph` | Get workflow graph data for visualization |
| POST | `/api/assistant/suggest` | Generate starter code or explain an ML error |
| GET | `/api/health` | Health check |

SQLite is the local demo store. The graph API presents the same response shape from Neo4j or a SQLite-backed fallback. The assistant can use a deterministic mock or the Google Gen AI SDK. It receives suggestion request fields only; don't include secrets, personal data, or private dataset contents.

---

## ☁️ Deployment Status & Limitations

- No live application URL is configured yet.
- The repository documents an Azure Container Apps deployment path; Azure ML model hosting and AKS deployment are not implemented or provisioned. Persistent cloud storage is also not set up.
- I attempted to claim Azure for Students, but sign-in required an authenticator. Account settings showed no authentication method available, so I could not complete sign-in or subscription setup. This blocked Azure deployment.
- The prototype has no user authentication, multi-user real-time collaboration, or production data controls. The graph view demonstrates lineage; it does not implement concurrent graph merge/conflict resolution.
- AI-generated code suggestions are not executed and must be reviewed by a person.
- No measured 40% deployment-time, 30% debugging-time, or 25% collaboration improvement claims have been established by this prototype.

---

## 🧑‍💻 Git Workflow & Guidelines

1. Create a feature branch: `git checkout -b feature/your-feature`.
2. Pull the latest changes before starting: `git pull origin main`.
3. Commit focused work with descriptive messages, for example: `git commit -m "Add Spotify CSV sweep"`.
4. Push your branch and review the diff before merging.
5. Keep `.env`, API keys, passwords, and downloaded datasets out of version control.

### Team task handoff

- **Savage — Dashboard UI:** experiment list/detail, create form, run status, and hyperparameter chart. Keep UI aligned with `frontend/src/contracts.ts` and the backend API schemas.
- **TAh — Assistant:** assistant UI and mock/Gemini provider integration. Gemini is opt-in; keys stay in backend environment variables.
- **Tobenna — Graph lineage:** Neo4j schema, seed/query work, and graph API integration with SQLite fallback. Concurrent change merging remains future work.
- **Pauline — Deployment and CI:** deployment guidance and CI configuration, documenting cloud prerequisites and unprovisioned Azure services clearly.
- **AbdulQuayyum(Ayo)— Core/integration:** CSV training workflow, end-to-end integration, and demo coordination.

Shared contracts are `frontend/src/contracts.ts` and `backend/app/schemas.py`. Keep the local application usable without Gemini, Neo4j, or Azure credentials.
