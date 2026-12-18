# subZero

A local-first academic intelligence workspace powered by local AI.

subZero helps MSc Computer Science students study from their own course materials and past examination papers without relying on external AI APIs. All embeddings, vector search, and language model inference run locally.

## Core Features

- **Knowledge Base**: Upload and index `.pptx` lecture slides per subject into local Qdrant.
- **Grounded Chat**: Subject-scoped RAG chat with SSE token streaming, relevance-threshold abstention, and slide citations.
- **Question Papers & Question Bank**: Upload PDF/OCR exam papers, extract metadata and question weightage, and search or filter questions.
- **Exam Intelligence & Repeated Questions**: Inspect section-level marking-scheme overviews and detect semantically similar questions across past papers.
- **Quiz Mode**: Generate multiple-choice quizzes grounded in course slides with server-side grading and explanations.

## Technology Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4
- **Backend**: Python, FastAPI, SQLAlchemy
- **Storage**: SQLite (`data/rag.db`), embedded Qdrant (`data/processed/qdrant`)
- **Local AI**: Ollama (`qwen2.5:1.5b`, `nomic-embed-text:latest`)

## Prerequisites

- Python 3.10+
- Node.js 20+ and npm
- [Ollama](https://ollama.com/)

Pull the required Ollama models:

```bash
ollama pull qwen2.5:1.5b
ollama pull nomic-embed-text:latest
```

## Installation

### Backend

Runtime dependencies:

```bash
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
```

Development and test dependencies (includes runtime dependencies):

```bash
pip install -r requirements-dev.txt
```

### Frontend

```bash
cd frontend
npm install
```

## Running Locally

Ensure Ollama is running (`ollama serve` if not already running as a service).

### Start the Backend

```bash
.venv\Scripts\activate
uvicorn app.api.main:app --host 127.0.0.1 --port 8000 --workers 1
```

> **Single-worker requirement**: Embedded Qdrant uses a local file lock on `data/processed/qdrant`. Always run the backend with a single worker (`--workers 1`).

### Start the Frontend

```bash
cd frontend
npm run dev
```

For a production frontend build:

```bash
cd frontend
npm run build
```

## Configuration

Backend environment variables (see [.env.example](.env.example)) are read from the process environment:

- `CORS_ORIGINS` — Comma-separated allowed origins (default: `http://localhost:5173,http://127.0.0.1:5173`)
- `OLLAMA_BASE_URL` — Ollama server URL (default: `http://localhost:11434`)
- `OLLAMA_MODEL` — Ollama generation model (default: `qwen2.5:1.5b`; set to `qwen2.5:0.5b` to revert without code changes)
- `DATABASE_URL` — SQLAlchemy database URL (default: `sqlite:///./data/rag.db` resolved from repo root)
- `QDRANT_PATH` — Embedded Qdrant storage directory (default: `data/processed/qdrant` resolved from repo root)
- `UPLOAD_DIR` — Uploaded files directory (default: `data/uploads` resolved from repo root)

Frontend environment variables (see [frontend/.env.example](frontend/.env.example)):

- `VITE_API_BASE_URL` — Backend API base URL (default: `http://127.0.0.1:8000/api`; set to `"/api"` for same-origin relative requests)

## Testing

Run the automated backend test suite (requires `requirements-dev.txt`):

```bash
pytest tests/
```

## Maintenance Utilities

Retained operational scripts in `scripts/`:

- `scripts/backfill_question_embeddings.py` — Backfill stored embeddings for indexed question papers.
- `scripts/init_database.py` — Initialize SQLite database tables.
- `scripts/inspect_database.py` — Inspect SQLite database contents.
- `scripts/reindex_material.py` — Reindex an existing `.pptx` material in Qdrant.
- `scripts/test_quiz_live.py` — Live API smoke test against a running server.

## Docker Deployment

Build and run the single-origin container (includes Ollama, FastAPI, and the built React frontend):

```bash
docker build -t subzero .
docker run -p 7860:7860 -v subzero_data:/app/data subzero
```
