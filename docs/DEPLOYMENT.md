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
FastAPI -> isolated execution backend -> Pytest
             (requires a separate,
              hardened execution plane)
```

The React frontend is built with Vite. The API is served by Uvicorn. PostgreSQL is recommended for shared environments; SQLite is intended for local development and tests.

## 2. Current Render blueprint

The checked-in `render.yaml` provisions:

- A Python web service for the FastAPI API.
- A persistent disk mounted at `/app/workspaces`.
- A managed PostgreSQL database.
- A static React frontend built with `npm ci && npm run build`.
- A Vite build-time `VITE_BACKEND_URL` reference to the backend service.

**Repair execution is deliberately disabled in this blueprint.** The API runs with `ENV=production` and `EXECUTION_BACKEND=local`. Production local execution is rejected, so repair-run creation returns HTTP 503 until a separately isolated execution service is integrated. The public UI/API and health endpoint can still be deployed, but do not describe this configuration as a hosted repair service.

The Render web service does not provide a Docker daemon for the optional Docker runner. Do not change `EXECUTION_BACKEND` to `docker` unless the service has a reachable, hardened Docker execution plane and the sandbox image is available there.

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
| `EXECUTION_BACKEND` | Pytest execution engine | Keep `local` to fail closed until a secure worker is integrated |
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

The optional Docker backend requires a Docker daemon reachable from the API/worker process. Its execution container disables network access, uses a read-only root filesystem and read-only project mount, runs as a non-root user, and applies CPU, memory, and time limits. The provided `Dockerfile.sandbox` contains Python and Pytest only; project dependencies are not automatically installed from uploaded archives.

Before enabling public repair execution:

1. Move execution to a dedicated worker or isolated execution service, separate from the API and database.
2. Use per-job isolation, resource limits, network denial by default, and explicit filesystem mounts.
3. Add an authenticated, authorization-checked API-to-worker contract.
4. Ensure untrusted dependency installation cannot reach internal networks or host credentials.
5. Add job cancellation, timeout enforcement, cleanup, and audit logging.
6. Replace in-process background tasks with a durable queue and worker model.
7. Test tenant isolation and malicious-archive cases against the deployed execution environment.

The current repository does not yet provide a durable queue/worker integration. FastAPI in-process background tasks may be interrupted by restarts and are not a delivery guarantee.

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
- [ ] Production API does not use local subprocess execution.
- [ ] Isolated worker, durable queue, cancellation, and resource quotas implemented before enabling public repairs.
- [ ] Monitoring, alerting, incident handling, and backup recovery tested.
- [ ] Security review and end-to-end tests completed against the deployed configuration.
