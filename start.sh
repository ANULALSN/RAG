#!/usr/bin/env bash
set -e

mkdir -p /app/data/ollama_models /app/data/uploads/question_papers /app/data/processed/qdrant

ollama serve &
OLLAMA_PID=$!

echo "Waiting for Ollama server..."
until curl -sf http://127.0.0.1:11434/api/tags >/dev/null 2>&1; do
  sleep 1
done

echo "Ensuring required Ollama models are available..."
ollama pull "${OLLAMA_MODEL:-qwen2.5:1.5b}"
ollama pull nomic-embed-text:latest

echo "Starting subZero backend on port ${PORT:-7860}..."
exec uvicorn app.api.main:app --host 0.0.0.0 --port "${PORT:-7860}" --workers 1
