# Security Policy

## Supported code line

Security fixes are made against the current `main` branch. Users deploying older commits should update to a supported revision and review the deployment notes.

## Reporting a vulnerability

Please do not publish exploitable vulnerability details, credentials, proof-of-concept archives, or private user data in a public issue.

Use GitHub's **private vulnerability reporting** feature from the repository Security tab when it is available. If private reporting is not enabled, contact the repository owner through the GitHub profile and request a private disclosure channel. Include the affected commit/ref, impact, reproduction steps, and any safe mitigation you have identified.

Reports are reviewed on a best-effort basis. This project does not currently publish a guaranteed response or remediation SLA.

## Security boundaries

Fixsembly processes uploaded source archives and can execute project tests. Treat uploaded files and their contents as untrusted.

- The local subprocess backend is for trusted development projects only; it is not an isolation boundary.
- Production mode rejects local execution. Do not remove this fail-closed behavior to enable public runs.
- The optional Docker backend requires a reachable Docker daemon and a reviewed sandbox image. Review the host, daemon access, image provenance, mounts, network policy, and resource limits before use.
- The current Render blueprint disables repair execution. A dedicated isolated worker and durable job processing are required before enabling public repair workloads.
- Keep API keys, JWT signing secrets, database credentials, and private source code out of issues, pull requests, logs, and screenshots.

## Scope

Security reports may cover authentication and authorization, guest/run ownership, archive extraction, filesystem boundaries, execution isolation, secret handling, data exposure, and dependency or deployment configuration.
