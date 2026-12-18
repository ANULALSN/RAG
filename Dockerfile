# Stage 1: Build React frontend with relative same-origin /api base URL
FROM node:20-slim AS frontend-builder
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
ENV VITE_API_BASE_URL="/api"
RUN npm run build

# Stage 2: Python + Ollama + FastAPI serving backend and built frontend
FROM python:3.10-slim
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    ca-certificates \
    zstd \
    && curl -fsSL https://ollama.com/install.sh | sh \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY app/ ./app/
COPY --from=frontend-builder /app/frontend/dist ./frontend/dist
COPY start.sh ./
RUN chmod +x start.sh && mkdir -p /app/data/uploads/question_papers /app/data/processed/qdrant

ENV SERVE_FRONTEND=true \
    PORT=7860 \
    OLLAMA_BASE_URL=http://127.0.0.1:11434 \
    OLLAMA_MODELS=/app/data/ollama_models

EXPOSE 7860

CMD ["./start.sh"]
