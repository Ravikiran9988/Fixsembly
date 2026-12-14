# Fixsembly Deployment Guide

This guide documents the deployment configuration currently present in this repository. It distinguishes a deployable API/UI stack from a safe, durable public repair service.

## 1. Deployment architecture

```text
Browser
  |
  v
React SPA (static hosting / Nginx)
  |
  v
FastAPI API
  |             \
  v              v
PostgreSQL       Hosted LLM API
  |
  v
Project metadata, runs, iterations and events

Repair execution:
FastAPI API -> PostgreSQL job queue -> Worker
                              |          |
                              |          v
                              |     Isolated Pytest containers
                              |
                              v
                       Durable run state
```

The React frontend is built with Vite. The API is served by Uvicorn. PostgreSQL is recommended for shared environments; SQLite is intended for local development and tests.

## 2. Current Render blueprint

The checked-in \`render.yaml\` currently provisions one free Python web service for the FastAPI API. It does **not** provision a Render static site, managed PostgreSQL database, persistent disk, background worker, or isolated execution plane.

The blueprint currently sets:

- \`ENV=production\`
- \`EXECUTION_BACKEND=local\`
- \`WORKSPACE_BASE_DIR=/tmp/workspaces\`
- Manual environment values for \`DATABASE_URL\` and \`OPENAI_API_KEY\`
- A generated \`SECRET_KEY\`
- \`/health\` as the health-check endpoint

The free service filesystem is ephemeral, so \`/tmp/workspaces\` must not be treated as persistent project storage. The blueprint does not enable \`WORKER_QUEUE_ENABLED\`; the setting therefore remains disabled unless configured separately. Since production local subprocess execution is rejected, repair-run creation remains fail-closed and returns HTTP 503.

The React application has Vercel SPA rewrite configuration in \`frontend/vercel.json\`, but that file does not provision a Vercel project or prove that a frontend deployment is live. To host the frontend separately, configure the Vercel project to build from \`frontend/\`, set \`VITE_BACKEND_URL\` at build time, and add the exact deployed frontend origin to the API's \`CORS_ORIGINS\`.

Keep the Render blueprint fail-closed. Do not enable queue mode until PostgreSQL, a separate worker, persistent shared storage, and a reviewed execution environment are all deployed and verified.

## 3. Required production configuration

Use your hosting provider's secret manager or environment settings. Do not put live values in Git.

| Variable | Purpose | Production guidance |
|---|---|---|
| `ENV` | Environment mode | Set to `production` |
| `DEBUG` | Debug behavior | Keep `false` |
| `DATABASE_URL` | SQLAlchemy connection | Use managed PostgreSQL and persistent backups |
| `SECRET_KEY` | JWT signing secret | Unique random value, at least 32 characters |
| `LLM_PROVIDER` | Model adapter | Use `openai_compatible` or `groq` for hosted provider access |
| `OPENAI_API_KEY` | Provider credential | Store as a secret; never commit |
| `OPENAI_BASE_URL` | Provider endpoint | Set the provider's HTTPS API base URL |
| `OPENAI_MODEL` | Default model | Use a provider-supported model identifier |
| `CORS_ORIGINS` | Browser origin allowlist | Exact frontend origins, comma-separated |
| `WORKSPACE_BASE_DIR` | Workspace storage | Use a persistent, access-controlled volume |
| `EXECUTION_BACKEND` | Pytest execution engine | `local` only for trusted development; `docker` for the separate worker profile |
| `WORKER_QUEUE_ENABLED` | Durable job dispatch | `false` on the Render blueprint; `true` only after PostgreSQL + worker + shared storage are online |
| `WORKER_POLL_SECONDS` | Worker polling interval | Default `2` seconds |
| `WORKER_LEASE_MINUTES` | Expired job lease recovery | Default `15` minutes; heartbeats renew active job leases |
| `VITE_BACKEND_URL` | Frontend API endpoint | Set at frontend build time to the public API origin |

Generate a signing secret locally with:

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Use a PostgreSQL URL compatible with the installed `psycopg2-binary` driver, for example `postgresql+psycopg2://user:password@host:5432/database`. The exact URL may be supplied by your hosting provider; verify its scheme before deploying.

For a reference template, see [`.env.production.example`](../.env.production.example).

## 4. Frontend runtime and dependency baseline

- Node.js 22 is used in CI and local development. React Router 7 requires Node.js 20 or newer; keep the build environment on a supported Node 22+ release.
- React Router is pinned to the 7.18.7 security-fixed line. The application uses the declarative SPA router APIs; validate all navigation routes after dependency updates.
- Monaco Editor is pinned to 0.58.0. Its package manifest still names a bundled DOMPurify 3.4.17 copy; the application also pins the npm DOMPurify dependency to 3.5.1 and uses an npm override so the dependency graph/audit resolves the patched release. The override does not rewrite Monaco's vendored browser bundle. Monaco is used as a read-only code/diff viewer here, not with DOMPurify's `SAFE_FOR_TEMPLATES` mode. Re-check the vendored version and usage whenever Monaco is upgraded.

## 5. Frontend configuration

The frontend reads `VITE_BACKEND_URL` at build time. Set it in the static hosting provider before the build:

```text
VITE_BACKEND_URL=https://your-api.example.com
```

Set the backend's `CORS_ORIGINS` to the exact browser origin serving the SPA. Do not rely on wildcard origin strings for credentialed CORS. Preview deployments should use a narrowly scoped allowlist or a separately reviewed preview policy.

## 6. Database and workspace operations

- Use managed PostgreSQL for shared deployments.
- Enable automated backups and periodically test restoration.
- Keep the workspace directory on persistent storage when run history/workspaces must survive redeploys.
- Restrict filesystem permissions on workspace storage.
- Configure workspace TTL and cleanup intervals to match retention requirements.
- Do not treat workspace files as durable backups; retain the source ZIP and application database according to your own retention policy.

## 7. Execution isolation requirements

The local backend executes Python in a subprocess on the API host. It is for trusted local development only and is blocked in production.

### Durable worker queue

The repository now includes a PostgreSQL-backed queue in `backend/jobs.py` and a separate worker entry point. Active workers renew their job lease during processing; the default lease is 15 minutes so abandoned jobs become reclaimable without waiting several hours:

```bash
python -m backend.worker
```

The API commits baseline/repair jobs to the same database as run state. Workers claim jobs using PostgreSQL `SELECT ... FOR UPDATE SKIP LOCKED`, retry failed jobs with bounded backoff, renew active leases from owner heartbeats, reclaim expired leases, and publish readiness heartbeats. The API requires a recent heartbeat before it accepts queued work. Queue mode requires PostgreSQL; SQLite is for single-process development/tests only.

The optional Compose profile places the privileged Docker-in-Docker daemon on a dedicated bridge network shared only with the worker. The API is not connected to that daemon network, and no host port is published. The daemon needs outbound access to pull the base image during the initial sandbox-image build; the worker builds the configured sandbox image before starting its polling loop.

API and worker must share the same persistent `WORKSPACE_BASE_DIR`. If they do not share the same storage, the worker cannot access the uploaded project workspace and its outputs. Preserve this directory across worker restarts and keep its mount path identical in both containers.

### Docker execution

The separate worker uses the Docker CLI to start ephemeral test containers. The container configuration disables networking, drops Linux capabilities, sets `no-new-privileges`, applies PID/CPU/memory/time limits, uses a read-only root filesystem and read-only project mount, and runs as UID/GID 65534. The sandbox image contains Python and Pytest only; project dependencies are not automatically installed from uploaded archives.

The optional Compose profile uses a private Docker-in-Docker daemon and a shared named workspace volume. Docker-in-Docker is **privileged**. It is useful for isolated development and trusted internal testing on a dedicated host, but must not be treated as a complete hostile-code boundary. For a public multi-tenant service, use a separately reviewed per-job microVM or hardened remote sandbox (for example, gVisor/Kata), with no access to host credentials or internal networks.

**Targeted-test execution caveat:** The repair graph currently calls \`run_targeted_pytest\` for its selected-test fast path. That helper uses the host-side subprocess runner in \`backend/tools/pytest_runner.py\` rather than the configured Docker backend. Therefore a Docker-enabled worker does not currently guarantee that every test invocation runs inside a container. Disable or refactor this path before accepting untrusted uploads, then add regression tests proving baseline, targeted, and full-suite execution all use the reviewed isolation boundary.


### Enable the optional Compose worker

1. Use PostgreSQL and set `WORKER_QUEUE_ENABLED=true`, `EXECUTION_BACKEND=docker`, and a real hosted LLM credential in the secret environment.
2. Ensure API, worker and Docker daemon containers mount the same `workspaces_data` volume at `/app/workspaces`.
3. Start the profile with `docker compose --profile execution-worker up --build`.
4. Confirm `GET /health` reports `worker_ready: true` before submitting work.
5. Verify baseline execution, repair, cancellation, restart recovery, download/export, and expired-lease retry on the deployed environment.

Do not expose the worker's Docker daemon. The Compose profile does not publish its port. Keep the worker on a dedicated host because its Docker daemon is privileged.

Before enabling public repair execution:

1. Replace the trusted-host Docker-in-Docker profile with a hardened per-job microVM or remote sandbox for arbitrary user uploads.
2. Restrict dependency installation to reviewed packages or a controlled wheelhouse; deny access to internal networks and host credentials.
3. Verify API/worker authorization, tenant isolation, job cancellation, timeout enforcement, cleanup, audit logging, and idempotent recovery.
4. Provision database backups, persistent workspace storage, monitoring, alerting, and an incident/recovery runbook.
5. Run security testing against malicious archives, symlinks, resource exhaustion, prompt injection, and sandbox escape scenarios.

The Render blueprint intentionally does not enable queue mode or repair execution. It remains a UI/API preview until an execution plane appropriate for public untrusted uploads has been deployed and verified.

## 8. Container and local development options

For local development:

```bash
docker compose up --build
```

The backend container is built from `Dockerfile`; the React SPA uses `Dockerfile.frontend`; the optional Pytest image is built separately:

```bash
docker build -f Dockerfile.sandbox -t fixsembly-pytest-sandbox:latest .
```

The Docker sandbox image must be available to the machine that runs the Docker execution backend. Build and test custom images in a controlled pipeline; do not install arbitrary uploaded packages into a shared production image at request time.

## 9. Health checks and operations

- Liveness/readiness endpoint: `GET /health`
- OpenAPI documentation: `/docs` (disable or protect it if your deployment policy requires)
- API logs: send structured application logs to the hosting provider's log aggregation.
- Monitor database availability, model-provider errors/rate limits, request latency, worker queue depth, disk usage, and execution timeouts.
- Never log bearer tokens, passwords, provider keys, or uploaded source contents by default.

## 10. Pre-launch checklist

- [ ] Production database provisioned, backups enabled, and restoration tested.
- [ ] Unique `SECRET_KEY` configured in secret storage.
- [ ] Hosted LLM provider credentials configured and validated.
- [ ] Exact CORS origins configured.
- [ ] Persistent workspace storage and retention policy configured.
- [ ] Production API does not use local subprocess execution or have Docker daemon access.
- [ ] PostgreSQL-backed queue, independent worker, shared persistent workspace, leases, retries, and worker readiness verified.
- [ ] Public uploaded-code execution runs in a reviewed per-job microVM or hardened remote sandbox—not the privileged Compose Docker-in-Docker profile.
- [ ] Cancellation, resource quotas, dependency controls, tenant isolation, and malicious-archive tests pass.
- [ ] Monitoring, alerting, incident handling, and backup recovery tested.
- [ ] Security review and end-to-end tests completed against the deployed configuration.
