import json
import logging
import os
from collections.abc import Iterator

import httpx

logger = logging.getLogger(__name__)


class OllamaTransientError(RuntimeError):
    """Raised for transient Ollama failures (timeouts, connection errors, 5xx)."""

OLLAMA_BASE_URL = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434").rstrip("/")
OLLAMA_URL = f"{OLLAMA_BASE_URL}/api/generate"
MODEL = os.getenv("OLLAMA_MODEL", "qwen2.5:1.5b")

REQUEST_TIMEOUT = 120
DEFAULT_KEEP_ALIVE = "30m"
DEFAULT_NUM_CTX = 2048

_http_client = httpx.Client(timeout=REQUEST_TIMEOUT)


def _build_payload(
    prompt: str,
    *,
    stream: bool,
    format_json: bool = False,
    format_schema: dict | None = None,
    num_predict: int | None = None,
    num_ctx: int | None = None,
    temperature: float | None = None,
    repeat_penalty: float | None = None,
    repeat_last_n: int | None = None,
) -> dict:
    options: dict = {
        "temperature": 0.2 if temperature is None else temperature,
        "num_ctx": num_ctx if num_ctx is not None else DEFAULT_NUM_CTX,
    }
    if num_predict is not None:
        options["num_predict"] = num_predict
    if repeat_penalty is not None:
        options["repeat_penalty"] = repeat_penalty
    if repeat_last_n is not None:
        options["repeat_last_n"] = repeat_last_n

    payload: dict = {
        "model": MODEL,
        "prompt": prompt,
        "stream": stream,
        "keep_alive": DEFAULT_KEEP_ALIVE,
        "options": options,
    }
    if format_schema is not None:
        payload["format"] = format_schema
    elif format_json:
        payload["format"] = "json"
    return payload


def _post_generate(payload: dict, timeout: int) -> dict:
    try:
        response = _http_client.post(
            OLLAMA_URL,
            json=payload,
            timeout=timeout,
        )
        response.raise_for_status()
        return response.json()
    except (httpx.TimeoutException, httpx.ConnectError, httpx.RemoteProtocolError) as error:
        logger.warning("Transient Ollama error (%s): %s", type(error).__name__, error)
        raise OllamaTransientError(f"Ollama request failed transiently: {error}") from error
    except httpx.HTTPStatusError as error:
        status_code = error.response.status_code if error.response is not None else 0
        if status_code >= 500:
            logger.warning("Transient Ollama HTTP %s: %s", status_code, error)
            raise OllamaTransientError(f"Ollama server error ({status_code}): {error}") from error
        logger.error("Permanent Ollama HTTP %s: %s", status_code, error)
        raise RuntimeError(f"Ollama request failed ({status_code}): {error}") from error
    except httpx.HTTPError as error:
        logger.error("Ollama HTTP error: %s", error)
        raise RuntimeError(f"Ollama request failed: {error}") from error


def generate_answer(
    prompt: str,
    timeout: int = REQUEST_TIMEOUT,
    *,
    format_json: bool = False,
    format_schema: dict | None = None,
    num_predict: int | None = None,
    num_ctx: int | None = None,
    temperature: float | None = None,
    repeat_penalty: float | None = None,
    repeat_last_n: int | None = None,
) -> str:
    """Generate an answer using the local Qwen model."""
    payload = _build_payload(
        prompt,
        stream=False,
        format_json=format_json,
        format_schema=format_schema,
        num_predict=num_predict,
        num_ctx=num_ctx,
        temperature=temperature,
        repeat_penalty=repeat_penalty,
        repeat_last_n=repeat_last_n,
    )
    data = _post_generate(payload, timeout)
    return data.get("response", "").strip()


def generate_answer_with_metadata(
    prompt: str,
    timeout: int = REQUEST_TIMEOUT,
    *,
    format_json: bool = False,
    format_schema: dict | None = None,
    num_predict: int | None = None,
    num_ctx: int | None = None,
    temperature: float | None = None,
    repeat_penalty: float | None = None,
    repeat_last_n: int | None = None,
) -> tuple[str, str | None]:
    """Generate an answer and return `(response_text, done_reason)`."""
    payload = _build_payload(
        prompt,
        stream=False,
        format_json=format_json,
        format_schema=format_schema,
        num_predict=num_predict,
        num_ctx=num_ctx,
        temperature=temperature,
        repeat_penalty=repeat_penalty,
        repeat_last_n=repeat_last_n,
    )
    data = _post_generate(payload, timeout)
    return data.get("response", "").strip(), data.get("done_reason")


def stream_answer(
    prompt: str,
    timeout: int = REQUEST_TIMEOUT,
    *,
    num_predict: int | None = 350,
) -> Iterator[str]:
    """Stream answer tokens from the local Qwen model."""
    payload = _build_payload(
        prompt,
        stream=True,
        num_predict=num_predict,
    )

    try:
        with _http_client.stream(
            "POST",
            OLLAMA_URL,
            json=payload,
            timeout=timeout,
        ) as response:
            response.raise_for_status()
            for line in response.iter_lines():
                if not line:
                    continue
                chunk = json.loads(line)
                token = chunk.get("response", "")
                if token:
                    yield token
                if chunk.get("done"):
                    break
    except httpx.HTTPError as error:
        raise RuntimeError(f"Ollama request failed: {error}") from error
