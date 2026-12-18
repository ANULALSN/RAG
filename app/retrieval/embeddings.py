import os

import httpx

OLLAMA_BASE_URL = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434").rstrip("/")
OLLAMA_URL = f"{OLLAMA_BASE_URL}/api/embed"
EMBED_MODEL = "nomic-embed-text:latest"
DEFAULT_KEEP_ALIVE = "30m"

_http_client = httpx.Client(timeout=60)


def embed_text(text: str) -> list[float]:
    """Generate a single embedding using the local Ollama model."""
    payload = {
        "model": EMBED_MODEL,
        "input": text,
        "keep_alive": DEFAULT_KEEP_ALIVE,
    }

    try:
        response = _http_client.post(OLLAMA_URL, json=payload)
        response.raise_for_status()
        result = response.json()
        return result["embeddings"][0]
    except httpx.HTTPError as error:
        raise RuntimeError(f"Ollama embedding failed: {error}") from error
