# Fixsembly Demo Script

**Title:** Fixsembly — Three Agents. One Verified Fix.  
**Target duration:** approximately 2 minutes 30 seconds  
**Recommended environment:** local development with a trusted sample project

> The current Render blueprint keeps public repair execution disabled. Run this demonstration locally or in a separately configured isolated execution environment; do not imply that the public Render deployment can currently execute uploaded repairs.

## Before recording

1. Follow the [local setup guide](../README.md#run-locally).
2. Start the FastAPI backend and React development server.
3. Configure a hosted model provider if the demonstration requires real model responses. The mock provider is useful for deterministic smoke checks.
4. Use the bundled `demo_projects/buggy_calculator.zip` sample project.
5. Confirm the API reports healthy at `/health` and verify that the configured execution backend is appropriate for the trusted demo environment.

## Demo timeline

### 0:00–0:20 — Problem and product

**Visual:** Fixsembly landing page.

**Narration:**  
“Fixsembly is a multi-agent software engineering system for Python projects. It investigates failing tests, proposes a source change, executes Pytest, and submits the result to an independent review stage. The test runner—not the language model—decides whether the tests passed.”

### 0:20–0:45 — Workflow

**Visual:** Show the Architect, Coder, Pytest, and Reviewer stages.

**Narration:**  
“The Architect analyses the failure and produces a structured plan. The Coder prepares a focused patch. Pytest executes under configured time and resource bounds. The Reviewer then examines the change and test evidence for regression risk.”

### 0:45–1:15 — Start a sample repair

**Visual:** Open Repair Studio, load the bundled calculator project, and start a run.

**Narration:**  
“This sample project contains intentionally incorrect calculator behavior. Fixsembly establishes a baseline, records the failure evidence, and begins a bounded repair iteration.”

### 1:15–1:45 — Inspect the iteration

**Visual:** Show the iteration inspector, agent output, patch, test output, and stage telemetry where available.

**Narration:**  
“The iteration view keeps the plan, code change, test report, and reviewer assessment together. The patch viewer displays the captured unified diff as-is, so the evidence is not reconstructed from incomplete diff fragments.”

### 1:45–2:10 — Verify the result

**Visual:** Show the actual Pytest result and reviewer assessment.

**Narration:**  
“A successful result requires the test process to exit successfully. An agent saying ‘fixed’ is not enough. When the tests do not pass, Fixsembly can retry within its configured limits or stop safely.”

### 2:10–2:30 — Security and deployment honesty

**Visual:** Show Health/Docs and the deployment safety note.

**Narration:**  
“Fixsembly includes archive path checks, protected-file policies, run ownership checks, timeouts, and optional Docker-based test execution. Local subprocess execution is not a security boundary. The checked-in Render blueprint intentionally disables public repair execution until an isolated worker and durable job processing are connected.”

## Recording checklist

- [ ] Use the current React frontend, not the preserved legacy Streamlit UI.
- [ ] Hide all API keys, tokens, user data, and private repository contents.
- [ ] Show real test output; do not substitute a mock success screen for a real verification.
- [ ] Do not claim a 100% repair rate or imply that every benchmark passes.
- [ ] Clearly identify any mock-provider or pre-recorded illustrative content.
