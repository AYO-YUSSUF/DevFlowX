# Deployment Guide

## Overview

DevFlowX has three parts:

| Part | What it is | Where it runs |
|---|---|---|
| Frontend | Vite app | nginx container |
| Backend | FastAPI API (`app.main:app`) | uvicorn container, port 8000 |
| Graph database | Neo4j (optional) | local container, or Neo4j AuraDB Free in the cloud |

The backend stores its data in SQLite. Neo4j only mirrors that data as a graph. If Neo4j is unavailable, `/api/graph` falls back to a graph built from SQLite, so the app keeps working.

## Run locally with Docker

Requirements: Docker Desktop (Engine running).

```
docker compose up --build
```

Compose uses mock assistant mode by default. To use Gemini in local Compose, put these settings in an ignored root `.env` file and restart the stack:

```
AI_PROVIDER=gemini
GEMINI_API_KEY=your-key
GEMINI_MODEL=gemini-3.8-flash
```

Do not enable Gemini on a public deployment until authentication and request limits are in place; this prototype does not have them.

- API health check: http://localhost:8000/api/health
- API docs: http://localhost:8000/docs
- Dashboard: http://localhost:5173
- Neo4j browser: http://localhost:7474 (user `neo4j`, password `localdevpassword`, local use only)

Stop with Ctrl+C, then `docker compose down`.

## Run locally without Docker

Backend (from `backend/`):

```
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

Frontend (from `frontend/`):

```
npm install
npm run dev
```

In the dashboard, choose an experiment and click **Tune synthetic model** to train and save six logistic-regression trials. This path needs the backend dependencies, including scikit-learn, but no Azure, Neo4j, or Gemini account. The trials use generated data rather than the experiment's dataset reference.

To train from a local CSV, choose the file in the CSV dataset control, enter its numeric target column, and click **Train CSV sweep**. Files up to 10 MB are processed in memory by the backend; uploaded data and fitted estimators are not persisted. The current CSV sweep median-splits the target and reports F1 and accuracy.

## Environment variables

Defined in `backend/.env.example`. Copy it to `backend/.env` and fill it in. Never commit `.env`.

| Variable | Purpose |
|---|---|
| `GRAPH_PROVIDER` | `neo4j` to use Neo4j |
| `NEO4J_URI` | Connection address (`bolt://localhost:7687` locally, `neo4j+s://...` for Aura) |
| `NEO4J_USERNAME` | Neo4j user |
| `NEO4J_PASSWORD` | Neo4j password (secret) |
| `NEO4J_DATABASE` | Database name |
| `CORS_ORIGINS` | Comma-separated website addresses allowed to call the API |
| `DEVFLOWX_DATA` | Path of the SQLite file (default `./data/devflowx.sqlite3`) |
| `AI_PROVIDER` | `mock` by default, or `gemini` to call the Gemini API |
| `GEMINI_API_KEY` | Gemini API key; backend only, never commit or put in frontend config |
| `GEMINI_MODEL` | Gemini model ID (default `gemini-3.8-flash`) |
| `VITE_API_BASE` | Frontend build setting: the API address, ending in `/api` (default `http://localhost:8000/api`) |

## Secrets

- Never commit passwords. `.env` files are listed in `.gitignore`.
- The Azure script asks for the Neo4j password at run time and stores it as a Container Apps secret.
- AuraDB shows its password once, so save it in a password manager.

## Data persistence

SQLite is a file inside the container. On Azure the container's disk is wiped when it restarts or is redeployed, so anything created through the UI is lost. The app re-creates the tables and re-seeds the demo experiment on startup, so the demo always has data. Persistent storage is not set up.

## CI

`.github/workflows/ci.yml` runs on every push and pull request: backend tests, frontend build, and Docker image builds. The backend tests are currently placeholders, so a green backend check shows that dependencies install and the test runner works, not that the API behaves correctly.

## Azure (not yet deployed)

Plan:
- Azure Container Apps hosts the API container.
- Neo4j AuraDB Free hosts the graph database. It is not part of Azure.
- The UI container is deployed after the frontend's API address setting is confirmed.

Before running `azure-deploy.ps1`:
1. Confirm who owns the Azure subscription and set a budget alert.
2. Install the Azure CLI and run `az login`.
3. Create an AuraDB Free instance and save its connection address and password.
4. Check current Azure pricing yourself. This guide does not state costs.

Frontend note: Vite bakes the API address into the site at build time, so the frontend has to be built against the deployed API's address:

    docker build --build-arg VITE_API_BASE=https://<api-address>/api ./frontend

After the frontend is deployed, set the backend's `CORS_ORIGINS` to the frontend's address, otherwise the browser will block its calls to the API.
Azure ML and AKS are documented as options only and are not deployed. The repository does not currently submit jobs to Azure ML or deploy model endpoints to AKS. Without an Azure subscription, keep these as project limitations; the local synthetic sweep is a working demonstration of the tuning flow, not an Azure substitute.
