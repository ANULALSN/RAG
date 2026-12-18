import os
from functools import lru_cache
from pathlib import Path

from qdrant_client import QdrantClient

BASE_DIR = Path(__file__).resolve().parents[2]
QDRANT_PATH = os.getenv("QDRANT_PATH") or str(BASE_DIR / "data" / "processed" / "qdrant")


@lru_cache(maxsize=1)
def get_qdrant_client() -> QdrantClient:
    """
    Return the single shared local Qdrant client
    for this application process.
    """
    Path(QDRANT_PATH).mkdir(parents=True, exist_ok=True)
    return QdrantClient(path=QDRANT_PATH)
