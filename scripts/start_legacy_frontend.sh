#!/usr/bin/env bash
# Start the preserved legacy Streamlit frontend.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "Starting Fixsembly legacy Streamlit frontend..."
exec streamlit run frontend_legacy/app.py \
    --server.port 8501 \
    --server.address 127.0.0.1
