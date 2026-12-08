# Repository agent guidance

Follow [SB Engineering Standard constitution](.specify/memory/constitution.md), existing security/release documentation and the existing PR template.

For substantial changes: specify outcomes and acceptance criteria, clarify uncertainties, plan changes and tests, split into tasks, analyze consistency, implement narrowly, verify evidence, then request review. For small fixes, use a concise issue or PR with equivalent checks. Do not bypass existing gates.

- Preserve existing public HTML paths, browser storage and local-lab compatibility. Training actions must remain within authorized isolated environments.
- Preserve source-code release gates for certificate issuance and Suite Pro. Grading, verified scores, membership and identity linking require server-owned authority; browser claims are not proof.
- Run relevant Node/Python tests, repository structure checks, Firestore/Functions emulators and browser checks. Consult docs/suite-pro-release-gate.md and docs/verified-results-security-boundary.md.

Use the [Spec Kit adoption guide](docs/engineering/spec-kit.md) for official CLI bootstrap. If Spec Kit commands are unavailable, use the documented manual workflow and say so; do not claim that tools or tests ran. Keep generated agent instructions consistent with this file. Never run unreviewed external extensions, expose secrets or modify production settings merely to satisfy a specification.
