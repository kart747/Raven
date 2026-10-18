# How to run Raven locally

Raven has two parts that run at the same time, each in its own terminal:

- **Backend** (FastAPI, Python) on http://127.0.0.1:8000 (API docs at `/docs`)
- **Frontend** (React + Vite) on http://localhost:5173

You need Python 3.13+, Node 20+ and git.

## On this machine (already set up)

`backend/venv`, `backend/.env`, `backend/raven.db` and `frontend/node_modules` already exist, so you only need:

**Terminal 1: backend**

```bash
cd ~/Projects/raven/backend
venv/bin/python run.py
```

**Terminal 2: frontend**

```bash
cd ~/Projects/raven/frontend
cp -n .env.example .env     # only needed once; sets VITE_API_URL=http://localhost:8000
npm run dev
```

Then open http://localhost:5173 in your browser. Stop either one with `Ctrl+C`.

## First-time setup (fresh clone)

```bash
git clone https://github.com/kart747/Raven.git && cd Raven

# 1. Source datasets (not included in the repo)
git clone https://github.com/cvrajeesh/electoral-bond-data cvrajeesh_repo
git clone https://github.com/mkonchady/fcra fcra_repo

# 2. Backend
cd backend
python -m venv venv
venv/bin/pip install -r requirements.txt
cp .env.example .env                    # optional: add GROQ_API_KEY for the AI brief
venv/bin/python -m app.cli ingest-all   # loads all data (~15-20 min)
venv/bin/python run.py                  # API on http://127.0.0.1:8000/docs

# 3. Frontend (new terminal, from the repo root)
cd frontend
npm install
cp .env.example .env
npm run dev                             # UI on http://localhost:5173
```

## Refreshing data

Run from `backend/`:

```bash
venv/bin/python -m app.cli ingest-all   # reload everything
venv/bin/python -m app.cli live-poll    # fetch live headlines once
```

The full list of single-dataset commands is in the README under "Quick start".

## Alternative: Docker (Postgres)

```bash
cp backend/.env.example backend/.env
docker compose up -d --build
docker compose run --rm ingest          # first data load
```

UI at http://localhost:8080, API docs at http://localhost:8000/docs.

## Common problems

- **Port already in use**: another copy is still running. Find it with `lsof -i :8000` (or `:5173`) and stop it.
- **UI loads but shows no data**: the backend isn't running, or `frontend/.env` is missing `VITE_API_URL`.
- **Empty pages**: the database hasn't been loaded yet; run `ingest-all`.
