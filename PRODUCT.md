# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary users are technical evaluators, engineering reviewers, and developers trying Fixsembly via the live landing demo and Repair Studio. They arrive wanting immediate proof of how the multi-agent repair pipeline works—by launching the built-in Buggy Calculator benchmark or uploading a small failing Python `.zip` archive in Guest Mode—without creating an account first. Secondary usage covers solo Python engineers running iterative repair runs, inspecting unified diffs, monitoring live Pytest output, and downloading verified `.zip` patches.

## Product Purpose

Fixsembly is an autonomous, self-healing multi-agent software engineering platform that diagnoses failing Python projects, synthesizes minimal code repairs, executes real Pytest suites in an isolated subprocess, and audits changes for regression safety before packaging a verified fix for download. Success means an evaluator or developer can move from arrival to watching a live repair run (or inspecting diffs, Pytest stdout, and review audits) within seconds, with full clarity on why a patch passed or failed.

## Positioning

Unlike single-prompt coding assistants that guess or claim a fix works, Fixsembly enforces a three-agent verification loop (**Architect → Coder → Subprocess Pytest → Reviewer**) orchestrated by a LangGraph `StateGraph`, where **actual OS subprocess Pytest exit codes** are the sole source of truth and test files remain strictly immutable.

## Operating Context

- **Evaluation & Entry Flow**: Landing view (`/`) offers instant Guest Mode entry, quick demo launch, and product proof; authenticated or guest users enter the Workspace Shell (`Navbar` + `Sidebar` / mobile nav) spanning Control Center (`/overview`), New Repair (`/repair/new`), Repair Studio (`/repair/:runId`), Repair History (`/history`), System Health (`/health`), and Architecture & Docs (`/docs`).
- **Live Telemetry**: Active runs stream updates via Server-Sent Events (`/api/runs/{run_id}/stream`) with automatic REST polling fallback, updating the 5-stage pipeline stepper (`Baseline Pytest`, `Architect Agent`, `Coder Agent`, `Pytest Verification`, `Reviewer Agent`), Monaco side-by-side/inline diff viewer, filterable Pytest console, Reviewer Audit Gate, and agent execution timeline.
- **Tech Stack**: React 18 SPA (`frontend/`), Vite, Tailwind CSS, React Router v6, Lucide icons, `@monaco-editor/react`, backed by FastAPI + SQLAlchemy + LangGraph.

## Capabilities and Constraints

- **Implemented Capabilities**: Guest session & JWT email/password auth; `.zip` project upload (up to 50 MB) or built-in demo load (`POST /api/projects/demo`); configurable max repair iterations (1–10); loop detection for stalled runs; run cancellation; downloadable verified `.zip` archive (`GET /api/runs/{run_id}/download`); run history filtering; backend health & LLM provider telemetry (`/health`).
- **Security & Policy Guardrails**: Test file immutability (`test_*.py`, `*_test.py` cannot be edited by Coder); directory traversal defenses confining reads/writes to isolated ephemeral Git workspaces; hard Pytest execution timeouts.
- **Technical & Scope Constraints**: Keep all existing frontend routes, API endpoints, SSE streaming, Monaco diff functionality, and local/prod proxy setup intact. Do not invent unsupported backends, unshipped demos, or commercial claims.

## Brand Commitments

- **Name**: `Fixsembly`
- **Confirmed Taglines**: `"Three Agents. One Verified Fix."` and `"Red to green, automatically."`
- **Core Concept**: Tripartite engineering convergence (Architect, Coder, Reviewer) gated by Pytest execution truth.
- **Visual Flexibility**: No legacy visual palette, typography, or layout is locked as binding; dark/light support and icon styling may adapt to the chosen visual world.

## Evidence on Hand

- **Built-in Benchmark Project**: `demo_projects/buggy_calculator.zip` (`calculator.py` with intentional bugs in `subtract`, `multiply`, and `divide`; `test_calculator.py` with 4 test functions).
- **Existing SVG Assets**: `frontend/public/favicon.svg` and `frontend/src/assets/logo.jsx` (`FixsemblyIcon`, `FixsemblyWordmark`, `FixsemblyLoader`).
- **Absences (Do Not Fabricate)**: There is NO `Async API` demo project in `demo_projects/` or `backend/api/projects.py`. There are no customer logos, external testimonials, pricing tiers, or live production SLAs in the repository.

## Product Principles

1. **Execution Truth Over Model Claims**: Pytest exit codes—not LLM confidence—decide whether a repair succeeded.
2. **Role Isolation & Anti-Tamper Clarity**: Make the boundaries between Architect (diagnose), Coder (patch within policy), Pytest (verify), and Reviewer (audit risk) legible throughout the interface.
3. **Zero-Friction Proof**: Evaluators should experience a real repair loop in one click via Guest Mode and the Buggy Calculator benchmark without registration walls.
4. **Honest Telemetry & Empty States**: Never display synthetic pass rates, durations, or phantom demo benchmarks when no runs or assets exist.
