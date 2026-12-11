#!/usr/bin/env bash
# Start the Fixsembly FastAPI backend with hot reload.
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"

echo "Starting Fixsembly API..."
exec uvicorn backend.main:app \
    --host 127.0.0.1 \
    --port 8000 \
    --reload \
    --reload-dir backend \
    --log-level info
