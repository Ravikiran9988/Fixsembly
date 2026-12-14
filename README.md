# Fixsembly

[![CI](https://github.com/Ravikiran9988/Fixsembly/actions/workflows/tests.yml/badge.svg?branch=main)](https://github.com/Ravikiran9988/Fixsembly/actions/workflows/tests.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=20232A)](https://react.dev/)

> **Three Agents. One Verified Fix.**
>
> A self-healing, multi-agent software engineering system for diagnosing and repairing failing Python projects.

Fixsembly combines test-driven diagnosis, focused source edits, real Pytest execution, and an independent regression review. Its Architect, Coder, and Reviewer agents are orchestrated with LangGraph. A model cannot declare its own work successful: the Pytest process exit code is the authoritative test signal, and a passing test run is followed by a reviewer audit.

> [!IMPORTANT]
> **Project status: production-oriented engineering, not a publicly launched repair service.**
>
> The repository contains a React frontend, FastAPI API, authentication, project/run history, a LangGraph repair workflow, and an optional PostgreSQL-backed worker queue with Docker test execution. However, the checked-in Render blueprint currently deploys only the API in fail-closed mode. It does not provision the worker, persistent shared workspace, or public-grade execution sandbox. There is also a targeted-test execution path that currently bypasses the Docker runner; see [Execution limitations](#execution-limitations-and-public-deployment).
>
> Do not expose the current worker configuration to arbitrary internet uploads. Do not remove the production execution guard to make repair submissions succeed.

## Contents

- [What Fixsembly does](#what-fixsembly-does)
- [Repair lifecycle](#repair-lifecycle)
- [Features](#features)
- [Architecture](#architecture)
- [Technology stack](#technology-stack)
- [Requirements](#requirements)
- [Run locally](#run-locally)
- [Run with Docker Compose](#run-with-docker-compose)
- [Optional durable worker mode](#optional-durable-worker-mode)
- [Configuration](#configuration)
- [Tests and CI](#tests-and-ci)
- [Execution limitations and public deployment](#execution-limitations-and-public-deployment)
- [Repository layout](#repository-layout)
- [Documentation](#documentation)
- [Security](#security)
- [License](#license)

## What Fixsembly does

Give Fixsembly a ZIP archive of a Python project with failing tests. It establishes a baseline, analyses the failure evidence, proposes a focused patch, runs tests again, and asks a separate reviewer agent to assess the change.

Fixsembly is designed to make repair attempts inspectable. The UI exposes the run state, agent activity, test output, patch diff, review result, per-iteration history, and operational metrics when the model provider supplies token-usage data.

## Repair lifecycle

\`\`\`text
Python project ZIP
       |
       v
Archive validation and workspace setup
       |
       v
Baseline Pytest execution
       |
       v
Architect -> root-cause analysis and repair plan
       |
       v
Coder -> focused source patch
       |
       v
Pytest -> process exit code and test report
       |
       v
Reviewer -> patch and regression-risk audit
       |
       +---- verified ----> export patch / repaired project
       |
       +---- not verified -> bounded retry or safe stop
\`\`\`

The workflow has configurable iteration and execution limits. A successful test process is necessary but not sufficient for a verified repair: the reviewer also evaluates the patch and available test evidence.

## Features

- **Three-agent repair workflow:** Architect, Coder, and Reviewer roles coordinated by a LangGraph state machine.
- **Test-gated verification:** Pytest process results, including the exit code and captured output, determine whether tests passed.
- **Protected-file policy:** Agent edits are checked against path rules that protect tests, environment files, Git metadata, secrets, and system/deployment files.
- **Archive validation:** ZIP validation, path-boundary checks, file-count and size limits, and workspace containment controls.
- **Repair Studio:** Live run events, agent stages, terminal output, test summaries, patch inspection, and reviewer findings.
- **Iteration inspector:** Review the plan, patch, test evidence, timing, and status associated with each repair iteration.
- **Guided repairs:** Add custom instructions to constrain the repair attempt.
- **Retry and history:** Inspect previous runs, create a fresh retry workspace, cancel work, and delete run data.
- **Exports:** Download the project archive, patch diff, and Markdown audit report.
- **Operational telemetry:** Stage timings and provider-reported token usage when available.
- **Authentication and guest sessions:** JWT-based account flows, guest access, and ownership checks for projects and runs.
- **Durable job queue:** Optional PostgreSQL queue with worker heartbeats, bounded retries, lease renewal, expired-lease recovery, and worker-ownership checks.
- **Frontend safeguards:** A production build, frontend utility tests, and a production dependency audit in CI.

## Architecture

\`\`\`text
Browser
  |
  v
React + Vite frontend
  |
  v
FastAPI API ----------------------> Hosted LLM provider
  |
  +----> SQLAlchemy persistence
  |          |
  |          +---- SQLite (local development)
  |          +---- PostgreSQL (shared / durable queue)
  |
  +----> Project workspaces
  |
  +----> PostgreSQL job queue (optional)
                |
                v
          Separate worker
                |
                v
        Configured test executor
          +-----+----------------+
          |                      |
          v                      v
   Local subprocess       Ephemeral Docker
   trusted development   test container
\`\`\`

| Layer | Implementation |
|---|---|
| Frontend | React 18, Vite, Tailwind CSS, React Router, Monaco diff viewer, Lucide icons |
| API | FastAPI, Starlette, Pydantic Settings, Uvicorn |
| Agent orchestration | LangGraph and LangChain |
| Agents | Architect, Coder, Reviewer |
| Model providers | OpenAI-compatible APIs (including Groq), Ollama, deterministic mock provider |
| Persistence | SQLAlchemy; SQLite for local development, PostgreSQL for shared deployments and durable queue mode |
| Background processing | PostgreSQL-backed queue and standalone Python worker |
| Execution | Local subprocess runner for trusted development; Docker-based Pytest runner for controlled worker testing |
| Frontend hosting configuration | Vercel SPA rewrites are included in \`frontend/vercel.json\` |
| Backend hosting configuration | Render blueprint in \`render.yaml\` (API only; repair execution disabled) |

In durable mode, the API and worker must use the same PostgreSQL database and the same persistent \`WORKSPACE_BASE_DIR\`. The worker needs access to the uploaded project workspace and must retain it for the duration of a job.

## Technology stack

**Backend:** Python 3.12, FastAPI, SQLAlchemy, Pydantic Settings, LangGraph, LangChain, Pytest.

**Frontend:** Node.js 22, React 18, Vite, Tailwind CSS, React Router 7, Monaco Editor, Lucide React.

**Infrastructure:** PostgreSQL, Docker Engine, Docker Compose, Nginx, Vercel configuration, Render blueprint.

## Requirements

| Requirement | Needed for |
|---|---|
| Python 3.12 | API, agents, worker, backend tests |
| Node.js 22 and npm | React development, tests, and production build |
| PostgreSQL | Required for the durable queue and multi-process worker mode |
| Docker Engine | Required only for the optional Docker execution profile |
| LLM API key | Not required for local mock-provider smoke tests; required for hosted model calls |

SQLite is suitable for local development and tests. Do not use SQLite for the multi-process durable worker queue.

## Run locally

### 1. Clone the repository

\`\`\`bash
git clone https://github.com/Ravikiran9988/Fixsembly.git
cd Fixsembly
\`\`\`

### 2. Create the Python environment

**Windows PowerShell**

\`\`\`powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirements.txt -r requirements-dev.txt
Copy-Item .env.example .env
\`\`\`

**macOS / Linux**

\`\`\`bash
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r requirements.txt -r requirements-dev.txt
cp .env.example .env
\`\`\`

The example environment uses \`LLM_PROVIDER=mock\`, SQLite, and the local execution backend. This lets you start the application without a paid model key. The local runner executes uploaded project tests on the same host and is intended only for trusted projects.

### 3. Start the API

From the repository root:

\`\`\`bash
uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
\`\`\`

- API health: [http://localhost:8000/health](http://localhost:8000/health)
- Interactive API docs: [http://localhost:8000/docs](http://localhost:8000/docs)

### 4. Start the React frontend

In a second terminal:

\`\`\`bash
cd frontend
npm install
npm run dev
\`\`\`

Open [http://localhost:5173](http://localhost:5173). The Vite development server proxies \`/api\` and \`/health\` requests to \`http://127.0.0.1:8000\`.

For a separately hosted API, set \`VITE_BACKEND_URL\` in the frontend build environment. This is a Vite build-time variable; it is not read from the backend process at runtime.

## Run with Docker Compose

The default Compose stack starts PostgreSQL, the FastAPI API, and the React frontend:

\`\`\`bash
docker compose up --build
\`\`\`

| Service | Local address |
|---|---|
| React frontend | [http://localhost:3000](http://localhost:3000) |
| FastAPI API | [http://localhost:8000](http://localhost:8000) |
| API health | [http://localhost:8000/health](http://localhost:8000/health) |
| PostgreSQL | \`localhost:5432\` |

The default Compose configuration uses the mock LLM provider, PostgreSQL, and local subprocess execution. It is a development stack, not a public execution deployment. Local subprocess execution must only be used with trusted input.

## Optional durable worker mode

The repository includes a PostgreSQL-backed queue and a separate worker process. In the supplied Compose profile, the worker communicates with a private Docker-in-Docker daemon and uses the shared \`workspaces_data\` volume.

This profile is intended for local, isolated testing on a dedicated, trusted machine. The Docker-in-Docker service is privileged; it is not a hardened security boundary for arbitrary public uploads.

### Start the worker profile

1. Install and start Docker Engine or Docker Desktop.
2. In \`.env\`, set:

   \`\`\`env
   ENV=development
   LLM_PROVIDER=mock
   EXECUTION_BACKEND=docker
   WORKER_QUEUE_ENABLED=true
   WORKER_POLL_SECONDS=2
   WORKER_LEASE_MINUTES=15
   \`\`\`

3. Start the profile:

   \`\`\`bash
   docker compose --profile execution-worker up --build
   \`\`\`

4. Check [http://localhost:8000/health](http://localhost:8000/health). Confirm that \`worker_ready\` is \`true\` before submitting a project.

The worker builds the configured sandbox image into the private Docker daemon before polling the queue. The queue uses PostgreSQL row locks to claim jobs, bounded retries, active lease renewal, expired-lease recovery, and worker heartbeats. The API refuses queued work when it cannot see a recent worker heartbeat.

**Do not publish the Docker daemon port or run this privileged Compose profile on a shared host.** Use only trusted projects while evaluating this setup.

## Configuration

Copy \`.env.example\` for local development. Use the hosting provider's secret manager for production values. Never commit real credentials.

| Variable | Purpose | Guidance |
|---|---|---|
| \`ENV\` | Runtime environment | Use \`development\` locally; \`production\` for deployed services |
| \`DATABASE_URL\` | SQLAlchemy database connection | SQLite locally; PostgreSQL for the durable queue |
| \`LLM_PROVIDER\` | Model adapter | \`mock\`, \`openai_compatible\`, \`groq\`, or \`ollama\` |
| \`OPENAI_API_KEY\` / \`GROQ_API_KEY\` | Hosted model credential | Keep in secret storage; never commit |
| \`OPENAI_BASE_URL\` | OpenAI-compatible endpoint | Use the provider's HTTPS API base URL |
| \`OPENAI_MODEL\` | Default model identifier | Must be supported by the selected provider |
| \`SECRET_KEY\` or \`JWT_SECRET\` | JWT signing secret | Production requires a unique value of at least 32 characters |
| \`CORS_ORIGINS\` | Browser origin allowlist | Comma-separated exact trusted origins |
| \`WORKSPACE_BASE_DIR\` | Project workspace location | Must be persistent and shared by API and worker in durable mode |
| \`EXECUTION_BACKEND\` | Test execution engine | \`local\` for trusted development; \`docker\` for the optional worker profile |
| \`WORKER_QUEUE_ENABLED\` | Durable queue switch | Enable only with PostgreSQL, a running worker, and shared workspace storage |
| \`WORKER_POLL_SECONDS\` | Worker polling interval | Defaults to 2 seconds |
| \`WORKER_LEASE_MINUTES\` | Job lease duration | Defaults to 15 minutes; active workers renew their lease |
| \`VITE_BACKEND_URL\` | Frontend API endpoint | Set at frontend build time for a separately hosted API |

Generate a production signing secret locally:

\`\`\`bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
\`\`\`

See [\`.env.example\`](.env.example) and [\`.env.production.example\`](.env.production.example) for configuration templates. The production template is a reference only; it does not mean the corresponding worker and sandbox infrastructure has been deployed.

## Tests and CI

The GitHub Actions workflow runs on pushes and pull requests targeting \`main\` and \`v2-development\`. It checks:

- Python dependency consistency and package compilation.
- Ruff linting.
- Frontend utility tests and Vite production build.
- High-severity production frontend dependency audit.
- Backend Pytest suite with coverage output.

Run the backend checks locally:

\`\`\`bash
python -m pip check
python -m compileall -q backend frontend_legacy
python -m ruff check backend/ frontend_legacy/ tests/
python -m pytest -q --cov=backend --cov-report=term-missing
\`\`\`

Run the frontend checks:

\`\`\`bash
cd frontend
npm install
npm test
npm run build
npm audit --omit=dev --audit-level=high
\`\`\`

At the audited \`main\` revision \`27f8bc1\` (13 December 2026), the CI workflow completed successfully: 338 backend tests passed, 2 were skipped, and 2 warnings were reported. The same run completed the dependency check, compile, Ruff, frontend utility tests, production build, and production dependency audit. CI success verifies that workflow revision; it is not a security certification or proof of hosted repair readiness.

[View GitHub Actions](https://github.com/Ravikiran9988/Fixsembly/actions).

## Execution limitations and public deployment

This section describes important boundaries in the current implementation.

### Current Render blueprint

The checked-in \`render.yaml\` provisions one free Python web service for the FastAPI API. It does not provision a frontend, managed PostgreSQL database, persistent disk, background worker, or isolated execution plane. It sets:

- \`ENV=production\`
- \`EXECUTION_BACKEND=local\`
- \`WORKSPACE_BASE_DIR=/tmp/workspaces\`

The workspace path is ephemeral on the free service. The durable queue is disabled unless explicitly configured, and the production execution guard rejects local subprocess execution. Consequently, repair-run creation returns HTTP 503 in this blueprint. This is deliberate fail-closed behavior, not a missing frontend button.

The frontend contains Vercel SPA rewrite configuration, but that is hosting configuration—not proof of a live Vercel deployment. For hosted use, set \`VITE_BACKEND_URL\` during the Vercel build and set the API's \`CORS_ORIGINS\` to the exact frontend origin.

### Docker runner limits

The Docker execution backend launches an ephemeral container with network access disabled, a read-only root filesystem, a read-only project mount, a non-root UID/GID, dropped Linux capabilities, no-new-privileges, CPU/memory/PID limits, and a timeout. It requires a reachable Docker daemon. The supplied sandbox image includes Python and Pytest; it does not automatically install arbitrary dependencies declared by uploaded projects.

### Targeted-test execution caveat

The repair graph has a fast path for rerunning selected failing test files. In the current code, that path calls \`run_targeted_pytest\` in \`backend/tools/pytest_runner.py\`, which uses a host-side Python subprocess and can provision a per-project virtual environment. It does not use the configured Docker execution backend for that targeted invocation. The later full-suite run may use Docker, but the targeted pass has already run outside the container.

**This is a production security blocker.** Until the targeted path is changed to use the configured isolated executor (or is disabled for Docker/production mode) and the behavior is tested, configuring \`EXECUTION_BACKEND=docker\` does not guarantee that every uploaded test is contained by Docker. Do not accept untrusted public uploads through the worker configuration.

### What is still required before public repair execution

- Route every baseline, targeted, and full-suite test invocation through the same reviewed isolation boundary.
- Replace the privileged Docker-in-Docker testing profile with a reviewed per-job microVM or hardened remote sandbox for arbitrary untrusted code.
- Define a safe dependency strategy. Do not install arbitrary uploaded dependencies on the worker host; use reviewed packages, a controlled wheelhouse, or a network-restricted per-job environment.
- Deploy a durable worker and persistent shared workspace/object storage accessible to the API and worker.
- Verify queue recovery, cancellation, idempotency, tenant ownership, archive handling, resource quotas, cleanup, observability, database backups, and incident recovery.
- Perform a security review and end-to-end tests against the actual deployed configuration.

The worker queue and Docker runner are useful engineering foundations for controlled testing. They should not be represented as a production-safe public code-execution service until the items above are resolved.

## Repository layout

\`\`\`text
backend/                 FastAPI API, agents, graph, persistence and execution
frontend/                React + Vite application
frontend_legacy/         Preserved legacy Streamlit UI
tests/                   Backend and frontend utility tests
demo_projects/           Bundled sample Python project
evaluation/               Deterministic repair benchmark cases
docs/                    Deployment, evaluation and demo documentation
scripts/                 Development and verification helpers
Dockerfile               FastAPI backend image
Dockerfile.frontend      Nginx-served React frontend image
Dockerfile.sandbox       Minimal Pytest execution image
Dockerfile.worker        Separate worker image with Docker CLI
docker-compose.yml       Local application and optional worker stack
render.yaml              Render API blueprint (repair execution disabled)
pyproject.toml            Pytest and Ruff configuration
\`\`\`

## Documentation

- [Deployment guide](docs/DEPLOYMENT.md)
- [Evaluation snapshot and limitations](docs/EVALUATION.md)
- [Demo script](docs/DEMO_SCRIPT.md)
- [Security policy](SECURITY.md)
- [Contributing guide](CONTRIBUTING.md)
- [Support](SUPPORT.md)
- [Code of Conduct](CODE_OF_CONDUCT.md)
- [Third-party notices and font licences](THIRD_PARTY_NOTICES.md)

## Security

Fixsembly processes uploaded archives and may execute project tests. Treat uploaded repositories, source files, comments, README files, tests, and dependency manifests as untrusted input to the agents and execution system.

- Do not upload credentials, private keys, production configuration, or secrets.
- Review generated patches and test output before using a repaired project.
- Keep the local runner restricted to trusted development projects.
- Keep production execution fail-closed until every execution path has been isolated and reviewed.
- Never commit \`.env\` files, signing keys, database credentials, or model-provider API keys.
- Report vulnerabilities privately according to [SECURITY.md](SECURITY.md), not in a public issue.

Fixsembly does not guarantee that a project can be repaired, that every test suite is supported, or that a generated patch is safe to merge without human review.

## License

Original Fixsembly project code is released under the [MIT License](LICENSE), copyright © 2026 Medicharla Ravi Kiran. Third-party libraries, fonts, icons, and bundled resources remain subject to their respective licences; see [Third-party notices](THIRD_PARTY_NOTICES.md).
