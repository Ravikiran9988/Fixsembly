#!/usr/bin/env bash
# Start the current React + Vite frontend.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR/frontend"

if [[ ! -d node_modules ]]; then
    echo "Frontend dependencies are missing. Run 'npm ci' in frontend/ first." >&2
    exit 1
fi

echo "Starting Fixsembly React frontend..."
exec npm run dev -- --host 127.0.0.1
