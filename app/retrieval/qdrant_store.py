import os
from functools import lru_cache
from pathlib import Path

from qdrant_client import QdrantClient
from qdrant_client.models import Distance, VectorParams

BASE_DIR = Path(__file__).resolve().parents[2]
QDRANT_PATH = os.getenv("QDRANT_PATH") or str(BASE_DIR / "data" / "processed" / "qdrant")

KNOWLEDGE_COLLECTION_NAME = "msc_knowledge"
KNOWLEDGE_VECTOR_SIZE = 768
KNOWLEDGE_DISTANCE = Distance.COSINE


@lru_cache(maxsize=1)
def get_qdrant_client() -> QdrantClient:
    """
    Return the single shared local Qdrant client
    for this application process.
    """
    Path(QDRANT_PATH).mkdir(parents=True, exist_ok=True)
    return QdrantClient(path=QDRANT_PATH)


def _validate_knowledge_collection(client: QdrantClient) -> None:
    """Ensure an existing knowledge collection matches expected vector config."""
    config = client.get_collection(
        KNOWLEDGE_COLLECTION_NAME
    ).config.params.vectors

    if not isinstance(config, VectorParams):
        raise RuntimeError(
            f"Collection '{KNOWLEDGE_COLLECTION_NAME}' must use a single unnamed vector."
        )

    if config.size != KNOWLEDGE_VECTOR_SIZE:
        raise RuntimeError(
            f"Collection '{KNOWLEDGE_COLLECTION_NAME}' must use "
            f"{KNOWLEDGE_VECTOR_SIZE} dimensions, found {config.size}."
        )

    if config.distance != KNOWLEDGE_DISTANCE:
        raise RuntimeError(
            f"Collection '{KNOWLEDGE_COLLECTION_NAME}' must use "
            f"{KNOWLEDGE_DISTANCE} distance, found {config.distance}."
        )


def ensure_knowledge_collection(client: QdrantClient | None = None) -> None:
    """Create the knowledge collection if missing, or validate its schema if present."""
    qdrant_client = client if client is not None else get_qdrant_client()

    existing_names = {
        collection.name
        for collection in qdrant_client.get_collections().collections
    }
    if KNOWLEDGE_COLLECTION_NAME in existing_names:
        _validate_knowledge_collection(qdrant_client)
        return

    qdrant_client.create_collection(
        collection_name=KNOWLEDGE_COLLECTION_NAME,
        vectors_config=VectorParams(
            size=KNOWLEDGE_VECTOR_SIZE,
            distance=KNOWLEDGE_DISTANCE,
        ),
    )
