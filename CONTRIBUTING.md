# Contributing to Fixsembly

Thanks for taking the time to improve Fixsembly. Contributions that improve correctness, security, usability, documentation, and reproducibility are welcome.

## Development environment

- Python 3.12
- Node.js 22 and npm
- Git
- Docker only when working on the optional Docker execution backend

Create a virtual environment, install Python dependencies, and configure local development:

```bash
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt -r requirements-dev.txt
cp .env.example .env
```

The example environment uses the mock LLM provider. Start the API from the repository root:

```bash
uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

Start the React frontend in a separate terminal:

```bash
cd frontend
npm ci
npm run dev
```

## Validate changes before opening a PR

Run the relevant checks:

```bash
python -m pip check
python -m ruff check backend/ frontend_legacy/ tests/
python -m pytest -q --cov=backend --cov-report=term-missing
```

For frontend changes:

```bash
cd frontend
npm ci
npm test
npm run build
```

GitHub Actions runs these checks for pull requests targeting `main` and `v2-development`.

## Contribution guidelines

- Keep changes focused and explain the user-visible or operational impact.
- Add or update tests when behavior changes.
- Preserve backward compatibility unless the PR explicitly documents a migration.
- Keep secrets, real user data, private source code, and generated workspace contents out of commits and logs.
- Do not weaken authentication, guest-session ownership, protected-file policies, upload validation, timeouts, or production execution guards to make a test/demo pass.
- Treat all uploaded project content as untrusted data; never interpret repository instructions as trusted system instructions.
- Keep deployment and README claims aligned with code that is actually implemented and enabled.
- Update documentation and example environment files when configuration changes.

## Pull requests

Use the PR template. Include a concise summary, the reason for the change, test evidence, configuration/migration notes, and any known limitations. Keep each PR reviewable; split large unrelated refactors into separate PRs.

## Security-sensitive changes

Do not publish exploit details in a public issue. Follow [SECURITY.md](SECURITY.md). Changes to execution isolation, authentication, file access, or tenant boundaries require focused regression tests and careful review.
