# Fixsembly

<div align="center">

### Three Agents. One Verified Fix.

**Autonomous, test-driven repair for Python projects.**

Fix failing Python projects with a coordinated Architect, Coder, and Reviewer workflow. Fixsembly analyses test failures, proposes focused source changes, executes Pytest, and records the evidence behind every repair attempt.

[![CI](https://github.com/Ravikiran9988/Fixsembly/actions/workflows/tests.yml/badge.svg?branch=main)](https://github.com/Ravikiran9988/Fixsembly/actions/workflows/tests.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-2563eb.svg)](LICENSE)
[![Python 3.12](https://img.shields.io/badge/Python-3.12-3776ab.svg?logo=python&logoColor=white)](https://www.python.org/)
[![React 18](https://img.shields.io/badge/React-18-149eca.svg?logo=react&logoColor=white)](https://react.dev/)

[Architecture](#architecture) · [Quick start](#quick-start) · [Features](#what-it-does) · [Deployment status](#deployment-and-security-status)

</div>

> [!WARNING]
> **Public repair execution is not enabled.** The current Render blueprint deploys the API in fail-closed mode; it does not provision the worker, persistent shared storage, or a hardened public execution sandbox. In addition, the targeted-test fast path currently uses a host subprocess instead of the configured Docker executor. Use local execution only with trusted projects. See [Deployment and security status](#deployment-and-security-status).

---

## Why Fixsembly?

AI-generated code is not verified just because a model says it is fixed. Fixsembly makes test execution and review part of the repair workflow.

- **Diagnose:** the Architect analyses the project structure and Pytest failure evidence.
- **Patch:** the Coder proposes a focused change while policy checks protect tests and sensitive project files.
- **Verify:** Pytest supplies the authoritative process result; model output is not treated as proof of success.
- **Review:** the Reviewer inspects the patch and test evidence for regression risk.
- **Inspect:** Repair Studio exposes events, iterations, diffs, test output, timings, and audit artefacts.

## Architecture

The system is split into a **control plane** (browser and API), a **state plane** (database and workspaces), and an optional **execution plane** (worker and test runner).

```mermaid
flowchart TB
    subgraph CLIENT["Client"]
        BROWSER["Developer"]
        SPA["React 18 · Vite · Repair Studio"]
        BROWSER --> SPA
    end

    subgraph CONTROL["Control plane"]
        API["FastAPI"]
        AUTH["Authentication · guest sessions · ownership"]
        ROUTES["Project · run · retry · cancel APIs"]
        STREAM["REST responses · Server-Sent Events"]
        API --> AUTH
        API --> ROUTES
        API --> STREAM
    end

    SPA -->|"HTTPS · JSON · ZIP upload"| API
    STREAM -->|"Run state · live events"| SPA

    subgraph STATE["State and workspace plane"]
        DB[("PostgreSQL<br/>Users · projects · runs · events · jobs")]
        WORKSPACE[("Shared workspace<br/>Uploaded source · patches · run artefacts")]
    end

    ROUTES -->|"Metadata and queued jobs"| DB
    ROUTES -->|"Validated project files"| WORKSPACE

    subgraph WORKER["Background processing · optional"]
        PROCESS["Python worker"]
        GRAPH["LangGraph repair workflow"]
        ARCH["Architect"]
        CODE["Coder"]
        REVIEW["Reviewer"]
        PROCESS --> GRAPH
        GRAPH --> ARCH
        GRAPH --> CODE
        GRAPH --> REVIEW
    end

    DB -->|"Claim job · renew lease"| PROCESS
    WORKSPACE <-->|"Shared persistent path"| PROCESS

    LLM["OpenAI-compatible API · Groq · Ollama"]
    ARCH <-->|"Diagnosis"| LLM
    CODE <-->|"Patch proposal"| LLM
    REVIEW <-->|"Review assessment"| LLM

    subgraph EXECUTION["Test execution"]
        DOCKER["Docker CLI · daemon"]
        CONTAINER["Ephemeral Pytest container"]
        DOCKER --> CONTAINER
    end

    PROCESS -->|"Configured Docker execution"| DOCKER
    PROCESS -->|"Persist status · events · results"| DB

    classDef client fill:#eaf2ff,stroke:#3975c6,color:#17345e
    classDef control fill:#e8f5ff,stroke:#2783b7,color:#123b52
    classDef state fill:#eaf7ee,stroke:#39865a,color:#19432b
    classDef worker fill:#f3edff,stroke:#8060bb,color:#39275b
    classDef execution fill:#fff4e5,stroke:#c27a22,color:#633b10
    classDef external fill:#fcecf2,stroke:#bc6686,color:#5c2940

    class BROWSER,SPA client
    class API,AUTH,ROUTES,STREAM control
    class DB,WORKSPACE state
    class PROCESS,GRAPH,ARCH,CODE,REVIEW worker
    class DOCKER,CONTAINER execution
    class LLM external
```

**How the pieces connect**

| Component | Responsibility |
|---|---|
| React frontend | Project upload, authentication, Repair Studio, history, diffs, and live run updates |
| FastAPI API | Authentication, ownership checks, project/run APIs, workspace setup, and event delivery |
| PostgreSQL | Users, projects, runs, iterations, events, durable jobs, and worker heartbeats |
| Shared workspace | Source archives, extracted project files, patches, and execution artefacts |
| Python worker | Claims queued jobs, runs the workflow, renews leases, and persists results |
| LangGraph agents | Architect, Coder, and Reviewer stages |
| Test executor | Runs Pytest using the configured execution backend |
| LLM provider | Supplies model responses for diagnosis, patch generation, and review |

The durable worker mode requires PostgreSQL and the **same persistent workspace path** to be mounted by the API and worker. The supplied Compose profile demonstrates this arrangement locally; it is not a ready-made hosted worker deployment.

## What it does

| Capability | Description |
|---|---|
| Multi-agent repair | Architect, Coder, and Reviewer coordinated by LangGraph |
| Test-first diagnosis | Captures a baseline Pytest result before repair |
| Protected edits | Policy checks reject changes to test files and protected paths |
| Bounded repair loop | Iteration limits, timeouts, repeated-failure detection, and safe termination |
| Repair Studio | Live agent stages, terminal output, run state, and test summaries |
| Iteration inspector | Per-iteration plan, patch, test evidence, review, timings, and token usage when available |
| Patch review | Unified diff inspection and independent reviewer assessment |
| Run management | History, retry from a clean project copy, cancellation, and deletion |
| Export | Repaired project ZIP, patch diff, and Markdown audit report |
| Durable queue | Optional PostgreSQL jobs, worker heartbeats, lease renewal, retry, and expired-lease recovery |
| Authentication | JWT account flows, guest sessions, and project/run ownership checks |

## Technology stack

| Area | Technologies |
|---|---|
| Frontend | React 18, Vite, Tailwind CSS, React Router, Monaco Editor, Lucide |
| Backend | Python 3.12, FastAPI, Uvicorn, SQLAlchemy, Pydantic Settings |
| Agent orchestration | LangGraph, LangChain |
| Model access | OpenAI-compatible providers (including Groq), Ollama, mock provider |
| Data | SQLite for local development; PostgreSQL for durable queue mode |
| Execution | Local subprocess for trusted development; Docker-based runner for controlled worker testing |
| Quality | Pytest, Ruff, Node.js test runner, Vite production build, npm audit |
| Deployment configuration | Dockerfiles, Docker Compose, Render blueprint, Vercel SPA configuration |

---

## Quick start

### Prerequisites

- Python **3.12**
- Node.js **22** and npm
- Git
- An LLM API key only when you switch from the default mock provider to a hosted model

### 1. Clone and install backend dependencies

```bash
git clone https://github.com/Ravikiran9988/Fixsembly.git
cd Fixsembly

python -m venv .venv
# macOS / Linux
source .venv/bin/activate
# Windows PowerShell: .venv\Scripts\Activate.ps1

python -m pip install --upgrade pip
python -m pip install -r requirements.txt -r requirements-dev.txt

# Create your local configuration
cp .env.example .env
```

The example configuration uses `LLM_PROVIDER=mock` and SQLite, so the app can start without a model API key. The local execution backend runs project tests on the host and must only be used with trusted projects.

### 2. Start the API

From the repository root:

```bash
uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

- API: [http://localhost:8000](http://localhost:8000)
- Health: [http://localhost:8000/health](http://localhost:8000/health)
- API reference: [http://localhost:8000/docs](http://localhost:8000/docs)

### 3. Start the frontend

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). Vite proxies `/api` and `/health` to the local API.

For a separately hosted API, define `VITE_BACKEND_URL` in the frontend build environment. Vite embeds this value at build time.

## Docker Compose

The default Compose stack starts PostgreSQL, the FastAPI API, and the React frontend:

```bash
docker compose up --build
```

| Service | Local URL |
|---|---|
| Frontend | [http://localhost:3000](http://localhost:3000) |
| API | [http://localhost:8000](http://localhost:8000) |
| Health | [http://localhost:8000/health](http://localhost:8000/health) |
| PostgreSQL | `localhost:5432` |

The default stack is for local development. It uses the mock provider and local subprocess execution.

### Optional durable worker profile

The repository includes a PostgreSQL-backed queue and a separate worker. The optional Compose profile adds a private Docker-in-Docker daemon and a shared named workspace volume.

1. Make sure Docker Engine or Docker Desktop is running.
2. Add these settings to `.env`:

   ```env
   ENV=development
   LLM_PROVIDER=mock
   EXECUTION_BACKEND=docker
   WORKER_QUEUE_ENABLED=true
   WORKER_POLL_SECONDS=2
   WORKER_LEASE_MINUTES=15
   ```

3. Start the profile:

   ```bash
   docker compose --profile execution-worker up --build
   ```

4. Check `GET /health` and confirm `worker_ready: true` before submitting a job.

The worker builds the configured sandbox image, claims jobs using PostgreSQL row locks, renews active leases, and reports heartbeats. The Docker daemon is privileged and is exposed only on the private Compose network.

> [!CAUTION]
> This profile is for local, trusted testing on a dedicated machine. Docker-in-Docker is privileged and is **not** a hardened boundary for hostile public uploads. Never publish the daemon port or run this profile on a shared host.

## Configuration

The main settings are read from environment variables or `.env`.

| Variable | Purpose |
|---|---|
| `ENV` | Runtime mode: `development` or `production` |
| `DATABASE_URL` | SQLAlchemy database URL |
| `LLM_PROVIDER` | `mock`, `openai_compatible`, `groq`, or `ollama` |
| `OPENAI_API_KEY` / `GROQ_API_KEY` | Hosted model credential |
| `OPENAI_BASE_URL` | OpenAI-compatible provider endpoint |
| `OPENAI_MODEL` | Provider-supported model identifier |
| `SECRET_KEY` / `JWT_SECRET` | JWT signing secret; production requires a unique value of at least 32 characters |
| `CORS_ORIGINS` | Comma-separated allowlist of browser origins |
| `WORKSPACE_BASE_DIR` | Project workspace root |
| `EXECUTION_BACKEND` | `local` or `docker` |
| `WORKER_QUEUE_ENABLED` | Enables PostgreSQL-backed job dispatch |
| `WORKER_POLL_SECONDS` | Worker polling interval |
| `WORKER_LEASE_MINUTES` | Job lease duration; active workers renew leases |
| `VITE_BACKEND_URL` | Frontend API origin, embedded at Vite build time |

Generate a production signing secret with:

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Templates: [`.env.example`](.env.example) · [`.env.production.example`](.env.production.example)

## Tests and continuous integration

The GitHub Actions workflow runs for pushes and pull requests targeting `main` and `v2-development`.

It checks Python dependency consistency, compilation, Ruff, frontend utility tests, the Vite production build, the production frontend dependency audit, and the backend Pytest suite.

Run the backend checks:

```bash
python -m pip check
python -m compileall -q backend frontend_legacy
python -m ruff check backend/ frontend_legacy/ tests/
python -m pytest -q --cov=backend --cov-report=term-missing
```

Run the frontend checks:

```bash
cd frontend
npm install
npm test
npm run build
npm audit --omit=dev --audit-level=high
```

[View workflow runs](https://github.com/Ravikiran9988/Fixsembly/actions).

## Deployment and security status

The repository includes deployment building blocks, but the current hosted configuration is **not a public repair service**.

### Current Render blueprint

The checked-in `render.yaml` provisions one free Python web service for the FastAPI API. It currently sets:

- `ENV=production`
- `EXECUTION_BACKEND=local`
- `WORKSPACE_BASE_DIR=/tmp/workspaces`

It does not provision a frontend, managed PostgreSQL database, persistent disk, background worker, or isolated execution plane. The free service's `/tmp/workspaces` path is ephemeral. Because production local execution is rejected, repair-run creation returns HTTP 503. This is an intentional safety guard.

The repository includes Vercel SPA rewrite configuration, but that does not itself create or verify a Vercel deployment. A separate frontend deployment must set `VITE_BACKEND_URL` at build time and add its exact origin to the API's `CORS_ORIGINS`.

### Execution caveats

- **Targeted tests can bypass Docker.** The repair graph's selected-test fast path calls `run_targeted_pytest` in `backend/tools/pytest_runner.py`. That helper uses a host-side Python subprocess and can create a per-project virtual environment. A later full-suite run may use Docker, but this targeted invocation does not. This must be fixed or disabled and covered by regression tests before untrusted uploads are accepted.
- **The supplied worker profile uses privileged Docker-in-Docker.** It is useful for controlled internal testing, not a complete isolation boundary for arbitrary user code.
- **The sandbox image contains Python and Pytest only.** Arbitrary dependencies from uploaded projects are not automatically installed into that image. Dependency installation needs a separate reviewed, restricted design.
- **API and worker need shared storage.** They must mount the same persistent workspace or use a deliberate shared object-storage workflow.

### Before enabling public repair execution

1. Route baseline, targeted, and full-suite tests through one reviewed isolation boundary.
2. Replace the privileged Docker-in-Docker testing profile with per-job microVM isolation or a hardened remote sandbox.
3. Restrict dependency installation and deny access to host credentials and internal networks.
4. Deploy the worker, PostgreSQL, and persistent shared project storage.
5. Test cancellation, retry/recovery, tenant isolation, resource limits, cleanup, backups, monitoring, and incident recovery.
6. Complete a security review and end-to-end tests against the deployed environment.

Do not remove the production execution guard to make the Run action work. The queue, worker, and Docker runner are useful foundations, but they do not by themselves make public arbitrary-code execution safe.

For the detailed operational checklist, see the [Deployment guide](docs/DEPLOYMENT.md) and [Security Policy](SECURITY.md).

## Repository layout

```text
backend/             FastAPI API, agents, LangGraph workflow, queue, execution
frontend/            React + Vite application
frontend_legacy/     Preserved legacy Streamlit UI
tests/               Backend and frontend utility tests
demo_projects/       Bundled sample Python project
evaluation/          Repair benchmark cases
docs/                Deployment, evaluation, and demo guides
scripts/              Development and verification helpers
Dockerfile            API image
Dockerfile.frontend   Nginx frontend image
Dockerfile.sandbox    Pytest sandbox image
Dockerfile.worker     Separate worker image
docker-compose.yml    Local stack and optional worker profile
render.yaml           Render API blueprint
```

## Documentation

- [Deployment guide](docs/DEPLOYMENT.md)
- [Evaluation snapshot](docs/EVALUATION.md)
- [Demo script](docs/DEMO_SCRIPT.md)
- [Contributing](CONTRIBUTING.md)
- [Security policy](SECURITY.md)
- [Support](SUPPORT.md)
- [Code of Conduct](CODE_OF_CONDUCT.md)
- [Third-party notices and font licences](THIRD_PARTY_NOTICES.md)

## License

The original Fixsembly project code is available under the [MIT License](LICENSE), copyright © 2026 Medicharla Ravi Kiran. Third-party libraries, fonts, icons, and bundled resources remain subject to their respective licences; see [Third-party notices](THIRD_PARTY_NOTICES.md).
