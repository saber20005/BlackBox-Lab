# BlackBox-Lab Constitution — SB Engineering Standard

## Core Principles

### I. Specifications before implementation
For nontrivial features or fixes, record the problem, scope, non-goals, measurable acceptance criteria, affected components, security/privacy risks and verification plan. Small fixes may use a concise issue or PR specification; never fabricate results or block emergency containment on paperwork.

### II. Security and privacy by design
Authentication, authorization, ownership, input validation, least privilege and server-side trust boundaries are mandatory where applicable. Keep secrets and real user data out of code, logs, test fixtures and specifications. Do not weaken protections to make tests pass. Security education and testing must remain authorized, isolated and defensive.

### III. Compatibility and accessible experience
Preserve user progress, account links, public routes, Arabic RTL, mobile usability, accessibility and the established visual identity. Any intentional migration requires a documented compatibility and rollback plan.

### IV. Evidence-driven quality
Use relevant positive and negative tests, CI and emulator checks. Record actual results with commit SHA and links; distinguish local, preview and production evidence. Do not report a passed test without evidence. A successful build is not a security audit.

### V. Controlled delivery
Work on scoped branches and reviewed PRs. Never bypass required checks or merge failing changes. Separate source merge, Vercel production deployment and Firebase deployment verification. Verify exact deployed revision, run appropriate smoke checks and retain a rollback path. Do not activate billing, certificates or staged features without their independent release gates and owner approval.

## Project-specific constraints
- Preserve existing public HTML paths, browser storage and local-lab compatibility. Training actions must remain within authorized isolated environments.
- Preserve source-code release gates for certificate issuance and Suite Pro. Grading, verified scores, membership and identity linking require server-owned authority; browser claims are not proof.
- Run relevant Node/Python tests, repository structure checks, Firestore/Functions emulators and browser checks. Consult docs/suite-pro-release-gate.md and docs/verified-results-security-boundary.md.

## Governance
This constitution supplements existing repository policies, not a replacement. Changes require documented rationale, affected policy review and normal PR checks. Unresolved conflicts or missing live evidence remain explicit blockers. Review proportionality: use a lightweight path for docs and small fixes, full specifications for substantial features and high-risk changes.

**Version**: 1.0.0 | **Ratified**: pending maintainer approval | **Last Amended**: 2026-12-08
