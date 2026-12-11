# Fixsembly

[![CI](https://github.com/Ravikiran9988/Fixsembly/actions/workflows/tests.yml/badge.svg?branch=main)](https://github.com/Ravikiran9988/Fixsembly/actions/workflows/tests.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![React](https://img.shields.io/badge/Frontend-React%2018-61DAFB?logo=react&logoColor=20232A)](https://react.dev/)

> **Three Agents. One Verified Fix.**  
> Self-healing multi-agent software engineering for Python projects.

Fixsembly analyses failing Python projects, proposes focused source changes, executes Pytest, and independently reviews the result. A LangGraph workflow coordinates the **Architect**, **Coder**, and **Reviewer** agents. The test runner—not an LLM's description of its own work—is the authority for whether tests pass.

## Project status and deployment safety

Fixsembly includes a React application, FastAPI API, authentication, project/run history, a multi-agent repair workflow, and local/Docker execution backends. The repository is production-hardened in several important areas, but **the hosted Render blueprint does not currently enable public repair execution**.

The checked-in Render configuration deliberately sets `ENV=production` and `EXECUTION_BACKEND=local`. The API fails closed and returns **HTTP 503 for repair-run creation** until a separately isolated execution service is connected. This prevents untrusted uploaded Python from running inside the public API process.

There are two additional deployment constraints to understand before opening the service to public workloads:

- The Docker backend requires a reachable Docker daemon and a reviewed sandbox image. A normal Render web service does not provide that execution plane. The sandbox image includes Pytest but does not automatically install arbitrary dependencies from uploaded projects.
- Repair jobs currently use in-process FastAPI background tasks. A durable queue and separately managed worker are required before promising that long-running jobs survive service restarts or scale-out.

Do not remove the production execution guard simply to make the Run button work. See [Deployment](docs/DEPLOYMENT.md) for the current deployment model and the requirements for enabling repairs safely.

## How a repair works

```text
Python project ZIP
       |
       v
Archive validation and workspace setup
       |
       v
Baseline Pytest run
       |
       v
Architect -> root-cause analysis and repair plan
       |
       v
Coder -> focused source patch
       |
       v
Pytest -> authoritative process exit code and test report
       |
       v
Reviewer -> diff and regression-risk review
       |
       +---- verified ----> export patch / repaired project
       |
       +---- not verified -> bounded retry or safe stop
```

The workflow is bounded by iteration and execution limits. Test files and protected paths are guarded by policy checks; passing status is based on the Pytest process result, not on an agent's claim.

## Capabilities

- **Three-agent workflow:** Architect, Coder, and independent Reviewer roles coordinated by LangGraph.
- **Test-gated repairs:** baseline and post-patch Pytest execution with bounded timeouts.
- **Iteration inspector:** inspect each repair iteration, its test output, patch, review, and inherited plan.
- **Guided repairs:** provide custom repair instructions to constrain the agents' work.
- **Operational telemetry:** stage timings and token usage where the provider returns usage data.
- **Retry and history:** retry runs, inspect previous runs, and delete run data.
- **Patch and report export:** inspect and export patches/reports, including partial-run artefacts where available.
- **Workspace lifecycle:** bounded uploads, path validation, dependency-isolation support, and expiry cleanup.
- **Live UI updates:** Server-Sent Events with REST polling fallback.
- **Dependency hygiene:** pinned React Router 7 security fixes and a production dependency audit in CI.
- **Authentication:** account and guest-session flows with ownership checks.

## Architecture

| Layer | Main components |
|---|---|
| Frontend | React, Vite, Tailwind CSS, React Router 7, Monaco Editor 0.58, Lucide React |
| API | FastAPI, Starlette, Pydantic Settings |
| Agent orchestration | LangGraph, LangChain |
| Model access | OpenAI-compatible providers (including Groq), Ollama, and mock provider |
| Persistence | SQLAlchemy; SQLite for local development and PostgreSQL for hosted deployments |
| Execution | bounded local subprocess runner for trusted development; optional Docker runner |
| Quality | Pytest, Ruff, Node's built-in test runner, Vite production build |

## Repository layout

```text
backend/                 FastAPI API, agents, graph, persistence and execution
frontend/                React + Vite application
frontend_legacy/         Preserved legacy Streamlit UI
tests/                   Backend and frontend utility tests
demo_projects/           Small sample Python project
evaluation/               Deterministic repair benchmark cases
docs/                    Deployment, evaluation and demo documentation
scripts/                 Local development and verification helpers
Dockerfile                Backend container
Dockerfile.frontend       Nginx-served frontend container
Dockerfile.sandbox        Minimal Pytest sandbox image
docker-compose.yml        Local development stack
render.yaml               Render blueprint (repair execution disabled by default)
pyproject.toml            Pytest and Ruff configuration
```

## Requirements

- Python **3.12**
- Node.js **22** and npm
- PostgreSQL for shared/hosted deployments (SQLite is suitable for local development)
- Docker Engine only when using the Docker execution backend

## Run locally

### 1. Clone and create a Python environment

```bash
git clone https://github.com/Ravikiran9988/Fixsembly.git
cd Fixsembly

python3.12 -m venv .venv
# macOS / Linux
source .venv/bin/activate
# Windows PowerShell
# .venv\Scripts\Activate.ps1

python -m pip install --upgrade pip
python -m pip install -r requirements.txt -r requirements-dev.txt
cp .env.example .env
```

The example configuration uses `LLM_PROVIDER=mock` so a local smoke test does not require a paid model key. To use a hosted model, set `LLM_PROVIDER=openai_compatible`, provide `OPENAI_API_KEY`, and configure `OPENAI_BASE_URL` for your provider.

### 2. Start the API

From the repository root:

```bash
uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

API health: [http://localhost:8000/health](http://localhost:8000/health)  
Interactive API docs: [http://localhost:8000/docs](http://localhost:8000/docs)

### 3. Start the React frontend

In a second terminal:

```bash
cd frontend
npm ci
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). The Vite development proxy routes API requests to the local backend. For a different backend, set `VITE_BACKEND_URL` in the frontend build environment.

### Docker Compose alternative

```bash
docker compose up --build
```

The compose stack exposes the React frontend on port **3000** and the API on port **8000**. It uses the mock LLM provider for local development. Its local execution setting is intended for trusted projects only.

## Tests and quality checks

Run the checks from the repository root:

```bash
python -m pip check
python -m ruff check backend/ frontend_legacy/ tests/
python -m pytest -q --cov=backend --cov-report=term-missing
```

Run frontend utility tests and the production build:

```bash
cd frontend
npm ci
npm test
npm run build
```

The same core checks run in GitHub Actions for pushes and pull requests targeting `main` and `v2-development`.

## Execution and security model

**Local execution is not a security boundary.** The local backend starts a host subprocess and is suitable only for trusted development projects. Do not expose it to untrusted uploads or public multi-tenant traffic.

The Docker backend runs Pytest in an ephemeral container with network disabled, a read-only root filesystem, a read-only project mount, non-root execution, and CPU/memory/time limits. It still requires a reachable Docker daemon. The supplied sandbox image contains Python and Pytest; add only reviewed, trusted dependencies to a custom image when required.

Other important boundaries:

- Never commit `.env` files, signing keys, database credentials, or provider API keys.
- Use a unique production `SECRET_KEY` of at least 32 characters.
- Set `CORS_ORIGINS` to exact trusted frontend origins.
- Keep the production execution backend fail-closed until an isolated execution worker and durable job processing are in place.
- Treat uploaded repositories, README files, comments, tests, and source files as untrusted input to the agents.

See [Security Policy](SECURITY.md) and [Deployment](docs/DEPLOYMENT.md).

## Documentation and project policies

- [Deployment guide](docs/DEPLOYMENT.md)
- [Evaluation snapshot and limitations](docs/EVALUATION.md)
- [Demo script](docs/DEMO_SCRIPT.md)
- [Contributing](CONTRIBUTING.md)
- [Security policy](SECURITY.md)
- [Support](SUPPORT.md)
- [Code of Conduct](CODE_OF_CONDUCT.md)
- [Third-party notices and font licences](THIRD_PARTY_NOTICES.md)

## License

The original Fixsembly project code is released under the [MIT License](LICENSE), copyright © 2026 Medicharla Ravi Kiran. Third-party libraries, fonts, icons, and bundled resources remain subject to their respective licenses; see [Third-party notices](THIRD_PARTY_NOTICES.md).
