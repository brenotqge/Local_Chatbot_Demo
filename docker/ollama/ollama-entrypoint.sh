#!/usr/bin/env bash
set -euo pipefail

echo "[ollama-entrypoint] Starting Ollama server..."
ollama serve &
OLLAMA_PID=$!

# Ensure the CLI targets the local server we just started
export OLLAMA_HOST="http://127.0.0.1:11434"

echo "[ollama-entrypoint] Waiting for Ollama API..."
until ollama list >/dev/null 2>&1; do
  echo "[ollama-entrypoint] Ollama not ready yet, retrying in 2s..."
  sleep 2
done

echo "[ollama-entrypoint] Ollama is up."

# Read required models from environment variable:
# e.g. "llama3.2:3b,embeddinggemma:300m"
REQUIRED_MODELS="${OLLAMA_REQUIRED_MODELS:-}"

IFS=',' read -ra MODELS <<< "${REQUIRED_MODELS}"

for MODEL in "${MODELS[@]}"; do
  TRIMMED="$(echo "$MODEL" | xargs)"
  [ -z "$TRIMMED" ] && continue

  echo "[ollama-entrypoint] Checking model '$TRIMMED'..."
  if ollama show "$TRIMMED" >/dev/null 2>&1; then
    echo "[ollama-entrypoint] Model '$TRIMMED' already present."
  else
    echo "[ollama-entrypoint] Model '$TRIMMED' not found. Pulling..."
    ollama pull "$TRIMMED"
    echo "[ollama-entrypoint] Finished pulling '$TRIMMED'."
  fi
done

echo "[ollama-entrypoint] All required models are present. Following Ollama logs..."
wait "$OLLAMA_PID"
