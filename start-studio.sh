#!/usr/bin/env bash
set -euo pipefail

# Resolve project root dynamically from script location
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
PROJECT_DIR="$SCRIPT_DIR"
cd "$PROJECT_DIR"

RUNTIME_DIR="$PROJECT_DIR/.studio.local"
OLLAMA_LOG="$RUNTIME_DIR/ollama.log"
FASTAPI_LOG="$RUNTIME_DIR/fastapi.log"
OLLAMA_PID_FILE="$RUNTIME_DIR/ollama.pid"
FASTAPI_PID_FILE="$RUNTIME_DIR/fastapi.pid"
LOCK_FILE="$RUNTIME_DIR/start-studio.lock"
LOCK_DIR_FALLBACK="$RUNTIME_DIR/start-studio.lock.d"

OLLAMA_HOST_ADDR="127.0.0.1"
OLLAMA_PORT="11434"
OLLAMA_BASE_URL="http://${OLLAMA_HOST_ADDR}:${OLLAMA_PORT}"
OLLAMA_MODEL="qwen2.5:1.5b"
EMBED_MODEL="nomic-embed-text:latest"

FASTAPI_HOST="0.0.0.0"
FASTAPI_PORT="7860"
FASTAPI_LOCAL_URL="http://127.0.0.1:${FASTAPI_PORT}"

OLLAMA_START_TIMEOUT="${OLLAMA_START_TIMEOUT:-30}"
FASTAPI_START_TIMEOUT="${FASTAPI_START_TIMEOUT:-45}"
STOP_TIMEOUT="${STOP_TIMEOUT:-15}"

mkdir -p "$RUNTIME_DIR"

log() {
  printf '[%s] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*"
}

err() {
  printf '[%s] ERROR: %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*" >&2
}

usage() {
  cat <<EOF
Usage: $(basename "$0") [start|stop|status]

Commands:
  start   Start Ollama and FastAPI if not already running (default)
  stop    Gracefully stop FastAPI and Ollama processes started by this script
  status  Show current status of Ollama and FastAPI
EOF
}

acquire_lock() {
  if command -v flock >/dev/null 2>&1; then
    exec 9>"$LOCK_FILE"
    if ! flock -n 9; then
      err "Another instance of $(basename "$0") is already running."
      exit 1
    fi
  else
    if ! mkdir "$LOCK_DIR_FALLBACK" 2>/dev/null; then
      err "Another instance of $(basename "$0") is already running (lock: $LOCK_DIR_FALLBACK)."
      exit 1
    fi
    trap 'rmdir "$LOCK_DIR_FALLBACK" 2>/dev/null || true' EXIT
  fi
}

find_python() {
  if [[ -x "$PROJECT_DIR/.venv/bin/python" ]]; then
    printf '%s\n' "$PROJECT_DIR/.venv/bin/python"
    return 0
  fi
  if command -v python3 >/dev/null 2>&1; then
    command -v python3
    return 0
  fi
  if command -v python >/dev/null 2>&1; then
    command -v python
    return 0
  fi
  return 1
}

find_ollama() {
  if [[ -x "$HOME/ollama/bin/ollama" ]]; then
    printf '%s\n' "$HOME/ollama/bin/ollama"
    return 0
  fi
  if command -v ollama >/dev/null 2>&1; then
    command -v ollama
    return 0
  fi
  return 1
}

get_process_user() {
  local pid="$1"
  ps -o user= -p "$pid" 2>/dev/null | awk '{print $1}' || true
}

get_process_start_time() {
  local pid="$1"
  if [[ -r "/proc/${pid}/stat" ]]; then
    awk '{print $22}' "/proc/${pid}/stat" 2>/dev/null || true
    return 0
  fi
  ps -o lstart= -p "$pid" 2>/dev/null | sed 's/^[[:space:]]*//;s/[[:space:]]*$//' || true
}

get_process_cmdline() {
  local pid="$1"
  if [[ -r "/proc/${pid}/cmdline" ]]; then
    tr '\0' ' ' < "/proc/${pid}/cmdline" 2>/dev/null | sed 's/[[:space:]]*$//' || true
    return 0
  fi
  ps -o args= -p "$pid" 2>/dev/null | sed 's/^[[:space:]]*//;s/[[:space:]]*$//' || true
}

write_pid_metadata() {
  local pid_file="$1"
  local pid="$2"
  local user start_time cmdline
  user="$(id -un)"
  start_time="$(get_process_start_time "$pid")"
  cmdline="$(get_process_cmdline "$pid")"
  {
    printf 'PID=%s\n' "$pid"
    printf 'USER=%s\n' "$user"
    printf 'START_TIME=%s\n' "$start_time"
    printf 'CMDLINE=%s\n' "$cmdline"
  } > "$pid_file"
}

read_pid_metadata() {
  local pid_file="$1"
  META_PID=""
  META_USER=""
  META_START_TIME=""
  META_CMDLINE=""
  [[ -f "$pid_file" ]] || return 1
  while IFS='=' read -r key val; do
    case "$key" in
      PID) META_PID="$val" ;;
      USER) META_USER="$val" ;;
      START_TIME) META_START_TIME="$val" ;;
      CMDLINE) META_CMDLINE="$val" ;;
    esac
  done < "$pid_file"
  [[ "$META_PID" =~ ^[0-9]+$ ]]
}

# Returns:
#   0 = running and verified as managed by this script
#   1 = no PID file
#   2 = stale / dead / PID reused / ownership or cmdline mismatch
verify_managed_pid() {
  local pid_file="$1"
  local expected_regex="$2"

  if [[ ! -f "$pid_file" ]]; then
    return 1
  fi
  if ! read_pid_metadata "$pid_file"; then
    return 2
  fi
  if ! kill -0 "$META_PID" 2>/dev/null; then
    return 2
  fi

  local current_user current_start current_cmd
  current_user="$(get_process_user "$META_PID")"
  if [[ -n "$META_USER" && -n "$current_user" && "$current_user" != "$META_USER" ]]; then
    return 2
  fi

  current_start="$(get_process_start_time "$META_PID")"
  if [[ -n "$META_START_TIME" && -n "$current_start" && "$current_start" != "$META_START_TIME" ]]; then
    return 2
  fi

  current_cmd="$(get_process_cmdline "$META_PID")"
  if [[ -n "$current_cmd" && ! "$current_cmd" =~ $expected_regex ]]; then
    return 2
  fi

  return 0
}

is_port_listening() {
  local host="$1"
  local port="$2"
  local py_bin="$3"
  "$py_bin" -c '
import socket, sys
host, port = sys.argv[1], int(sys.argv[2])
s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
s.settimeout(1.5)
try:
    s.connect((host, port))
    sys.exit(0)
except OSError:
    sys.exit(1)
finally:
    s.close()
' "$host" "$port"
}

check_ollama_api() {
  curl -sf --connect-timeout 2 --max-time 4 "${OLLAMA_BASE_URL}/api/tags"
}

verify_ollama_models() {
  local py_bin="$1"
  local tags_json
  if ! tags_json="$(check_ollama_api)"; then
    err "Failed to query Ollama API at ${OLLAMA_BASE_URL}/api/tags."
    return 1
  fi

  if ! "$py_bin" -c '
import json, sys
required = sys.argv[1:]
data = json.loads(sys.stdin.read())
models = data.get("models") or []
names = set()
for m in models:
    for key in ("name", "model"):
        val = m.get(key)
        if val:
            names.add(val)
missing = [r for r in required if r not in names]
if missing:
    sys.stderr.write("Missing Ollama models: " + ", ".join(missing) + "\n")
    sys.exit(1)
' "$OLLAMA_MODEL" "$EMBED_MODEL" <<< "$tags_json"; then
    err "Required Ollama models are not available in ${OLLAMA_MODELS}."
    err "Recover manually with:"
    err "  OLLAMA_MODELS=\"${OLLAMA_MODELS}\" \"${OLLAMA_BIN}\" pull ${OLLAMA_MODEL}"
    err "  OLLAMA_MODELS=\"${OLLAMA_MODELS}\" \"${OLLAMA_BIN}\" pull ${EMBED_MODEL}"
    return 1
  fi
  return 0
}

check_fastapi_health() {
  local py_bin="$1"
  local body
  if ! body="$(curl -sf --connect-timeout 2 --max-time 4 "${FASTAPI_LOCAL_URL}/api/health")"; then
    return 1
  fi
  "$py_bin" -c '
import json, sys
try:
    data = json.loads(sys.stdin.read())
except Exception:
    sys.exit(1)
sys.exit(0 if isinstance(data, dict) and data.get("status") == "ok" else 1)
' <<< "$body"
}

start_ollama() {
  local py_bin="$1"

  if check_ollama_api >/dev/null 2>&1; then
    log "Ollama is already running at ${OLLAMA_BASE_URL} (preserving existing service)."
    verify_ollama_models "$py_bin"
    return 0
  fi

  if is_port_listening "$OLLAMA_HOST_ADDR" "$OLLAMA_PORT" "$py_bin"; then
    err "Port ${OLLAMA_PORT} on ${OLLAMA_HOST_ADDR} is already occupied by an unexpected service."
    err "Stop the conflicting service or free port ${OLLAMA_PORT} before running $(basename "$0")."
    exit 1
  fi

  if [[ -f "$OLLAMA_PID_FILE" ]]; then
    if ! verify_managed_pid "$OLLAMA_PID_FILE" "ollama.*serve"; then
      log "Removing stale Ollama PID file: $OLLAMA_PID_FILE"
      rm -f "$OLLAMA_PID_FILE"
    fi
  fi

  log "Starting Ollama on ${OLLAMA_HOST_ADDR}:${OLLAMA_PORT} (OLLAMA_MODELS=${OLLAMA_MODELS})..."
  OLLAMA_HOST="${OLLAMA_HOST_ADDR}:${OLLAMA_PORT}" \
  OLLAMA_MODELS="${OLLAMA_MODELS}" \
    nohup "$OLLAMA_BIN" serve </dev/null >>"$OLLAMA_LOG" 2>&1 9>&- &
  local pid=$!
  write_pid_metadata "$OLLAMA_PID_FILE" "$pid"

  local elapsed=0
  while (( elapsed < OLLAMA_START_TIMEOUT )); do
    if ! kill -0 "$pid" 2>/dev/null; then
      err "Ollama terminated early during startup. Check log: $OLLAMA_LOG"
      rm -f "$OLLAMA_PID_FILE"
      exit 1
    fi
    if check_ollama_api >/dev/null 2>&1; then
      log "Ollama is ready (PID ${pid})."
      verify_ollama_models "$py_bin"
      return 0
    fi
    sleep 1
    elapsed=$((elapsed + 1))
  done

  err "Timed out after ${OLLAMA_START_TIMEOUT}s waiting for Ollama readiness. Check log: $OLLAMA_LOG"
  exit 1
}

start_fastapi() {
  local py_bin="$1"

  if check_fastapi_health "$py_bin"; then
    log "FastAPI is already running and healthy on port ${FASTAPI_PORT} (preserving existing service)."
    return 0
  fi

  if is_port_listening "127.0.0.1" "$FASTAPI_PORT" "$py_bin"; then
    err "Port ${FASTAPI_PORT} is already occupied by an unexpected service."
    err "Stop the conflicting service or free port ${FASTAPI_PORT} before running $(basename "$0")."
    exit 1
  fi

  if [[ -f "$FASTAPI_PID_FILE" ]]; then
    if ! verify_managed_pid "$FASTAPI_PID_FILE" "uvicorn.*app\.api\.main:app"; then
      log "Removing stale FastAPI PID file: $FASTAPI_PID_FILE"
      rm -f "$FASTAPI_PID_FILE"
    fi
  fi

  log "Starting FastAPI on ${FASTAPI_HOST}:${FASTAPI_PORT} (workers=1, SERVE_FRONTEND=true)..."
  SERVE_FRONTEND=true \
  OLLAMA_BASE_URL="${OLLAMA_BASE_URL}" \
  OLLAMA_MODEL="${OLLAMA_MODEL}" \
  OLLAMA_MODELS="${OLLAMA_MODELS}" \
    nohup "$py_bin" -m uvicorn app.api.main:app \
      --host "$FASTAPI_HOST" \
      --port "$FASTAPI_PORT" \
      --workers 1 </dev/null >>"$FASTAPI_LOG" 2>&1 9>&- &
  local pid=$!
  write_pid_metadata "$FASTAPI_PID_FILE" "$pid"

  local elapsed=0
  while (( elapsed < FASTAPI_START_TIMEOUT )); do
    if ! kill -0 "$pid" 2>/dev/null; then
      err "FastAPI terminated early during startup. Check log: $FASTAPI_LOG"
      rm -f "$FASTAPI_PID_FILE"
      exit 1
    fi
    if check_fastapi_health "$py_bin"; then
      log "FastAPI is healthy at ${FASTAPI_LOCAL_URL}/api/health (PID ${pid})."
      return 0
    fi
    sleep 1
    elapsed=$((elapsed + 1))
  done

  err "Timed out after ${FASTAPI_START_TIMEOUT}s waiting for ${FASTAPI_LOCAL_URL}/api/health. Check log: $FASTAPI_LOG"
  exit 1
}

cmd_start() {
  acquire_lock

  local py_bin
  if ! py_bin="$(find_python)"; then
    err "No Python interpreter found (.venv/bin/python, python3, or python)."
    exit 1
  fi

  local resolved_py=""
  if ! resolved_py="$("$py_bin" -c 'import sys; print(sys.executable)' 2>/dev/null)" || [[ -z "$resolved_py" ]]; then
    err "Failed to resolve Python executable from: $py_bin"
    exit 1
  fi
  if [[ ! -x "$resolved_py" ]]; then
    err "Resolved Python executable does not exist or is not executable: $resolved_py"
    exit 1
  fi
  py_bin="$resolved_py"

  if ! command -v curl >/dev/null 2>&1; then
    err "curl is required but not installed."
    exit 1
  fi

  if ! OLLAMA_BIN="$(find_ollama)"; then
    err "Ollama binary not found at \$HOME/ollama/bin/ollama or on PATH."
    err "Install Ollama or ensure it is on PATH before running $(basename "$0")."
    exit 1
  fi

  if [[ ! -d "$PROJECT_DIR/data/ollama_models" ]]; then
    err "Missing models directory: $PROJECT_DIR/data/ollama_models"
    err "Ensure the existing data/ollama_models directory is present."
    exit 1
  fi
  export OLLAMA_MODELS="$PROJECT_DIR/data/ollama_models"
  export OLLAMA_HOST="${OLLAMA_HOST_ADDR}:${OLLAMA_PORT}"
  export OLLAMA_BASE_URL
  export OLLAMA_MODEL

  if ! "$py_bin" -c "import fastapi, uvicorn, qdrant_client" >/dev/null 2>&1; then
    err "Missing required Python runtime dependencies (fastapi, uvicorn, qdrant_client) in: $py_bin"
    err "Recover manually by activating your Studio environment or running:"
    err "  \"$py_bin\" -m pip install -r \"$PROJECT_DIR/requirements.txt\""
    exit 1
  fi

  if [[ ! -f "$PROJECT_DIR/frontend/dist/index.html" ]]; then
    err "Missing frontend production build: $PROJECT_DIR/frontend/dist/index.html"
    err "Recover manually with:"
    err "  cd \"$PROJECT_DIR/frontend\" && npm ci && VITE_API_BASE_URL=/api npm run build"
    exit 1
  fi

  start_ollama "$py_bin"
  start_fastapi "$py_bin"

  log "subZero is running."
  log "  App URL:      http://localhost:${FASTAPI_PORT}"
  log "  Ollama log:   $OLLAMA_LOG"
  log "  FastAPI log:  $FASTAPI_LOG"
}

stop_managed_service() {
  local name="$1"
  local pid_file="$2"
  local expected_regex="$3"

  local rc=0
  verify_managed_pid "$pid_file" "$expected_regex" || rc=$?

  if [[ "$rc" -eq 1 ]]; then
    log "${name}: no PID file found (not managed or already stopped)."
    return 0
  elif [[ "$rc" -eq 2 ]]; then
    log "${name}: PID file is stale or does not match a process started by this script; removing PID file without terminating any process."
    rm -f "$pid_file"
    return 0
  fi

  local pid="$META_PID"
  log "Stopping ${name} (PID ${pid})..."
  if ! kill -TERM "$pid" 2>/dev/null; then
    err "Failed to send SIGTERM to ${name} (PID ${pid})."
    return 1
  fi

  local elapsed=0
  while (( elapsed < STOP_TIMEOUT )); do
    if ! kill -0 "$pid" 2>/dev/null; then
      rm -f "$pid_file"
      log "${name} stopped."
      return 0
    fi
    sleep 1
    elapsed=$((elapsed + 1))
  done

  err "${name} (PID ${pid}) did not exit within ${STOP_TIMEOUT}s after SIGTERM. Not sending SIGKILL; inspect process manually."
  return 1
}

cmd_stop() {
  acquire_lock
  local status=0
  local py_bin=""
  py_bin="$(find_python 2>/dev/null || true)"

  # Stop FastAPI before Ollama
  stop_managed_service "FastAPI" "$FASTAPI_PID_FILE" "uvicorn.*app\.api\.main:app" || status=1
  if [[ -n "$py_bin" ]] && check_fastapi_health "$py_bin"; then
    err "FastAPI backend is still running at ${FASTAPI_LOCAL_URL}/api/health."
    status=1
  fi
  stop_managed_service "Ollama" "$OLLAMA_PID_FILE" "ollama.*serve" || status=1
  return "$status"
}

cmd_status() {
  local py_bin=""
  py_bin="$(find_python 2>/dev/null || true)"

  local rc=0
  verify_managed_pid "$OLLAMA_PID_FILE" "ollama.*serve" || rc=$?
  if [[ "$rc" -eq 0 ]]; then
    log "Ollama: running (managed PID ${META_PID})"
  elif check_ollama_api >/dev/null 2>&1; then
    log "Ollama: running at ${OLLAMA_BASE_URL} (external/unmanaged)"
  else
    log "Ollama: stopped"
  fi

  rc=0
  verify_managed_pid "$FASTAPI_PID_FILE" "uvicorn.*app\.api\.main:app" || rc=$?
  if [[ "$rc" -eq 0 ]]; then
    log "FastAPI: running (managed PID ${META_PID})"
  elif [[ -n "$py_bin" ]] && check_fastapi_health "$py_bin"; then
    log "FastAPI: running at ${FASTAPI_LOCAL_URL} (external/unmanaged)"
  else
    log "FastAPI: stopped"
  fi

  log "Logs: $OLLAMA_LOG | $FASTAPI_LOG"
}

ACTION="${1:-start}"
case "$ACTION" in
  start)
    cmd_start
    ;;
  stop)
    cmd_stop
    ;;
  status)
    cmd_status
    ;;
  -h|--help|help)
    usage
    ;;
  *)
    err "Unknown command: $ACTION"
    usage
    exit 1
    ;;
esac
