# Lab Engine v1 — Purple Team

Two offline Python 3 training missions share one public catalog in BLACKBOX and CyberTrace.
- PT-001 / INC-1101: SQLite parameterized queries and least-privilege control test.
- PT-002 / INC-0417: in-memory simulation of revoking all sessions for one invented identity while preserving another user's session. This is not production authentication code.

The BLACKBOX workspace supports category, difficulty and text filtering, downloadable scripts, explicit local execution, JSONL file review (32 KiB maximum), and an independent historical synthetic incident replay. A file is checked against the exact expected event sequence and fields; matching a deterministic fixture is not proof of execution. No raw files are uploaded or saved; no XP, certificates, account linking, or Firebase rules change. CyberTrace displays the corresponding catalog and existing investigations without modifying their scoring.

The catalogs must remain byte-identical across repositories. The incident files are synthetic; PT-002 uses documentation IP addresses in place of the scenario's original addresses. Local program outputs are not incident logs.

Release gates: execute both Python scripts; test malformed, duplicated, reordered, oversized and cross-lab results; browser check mobile/desktop, deep links, local file review and no external requests. Verify production downloadable assets after coordinated deployment. No hosted VM, shell access, cloud execution, server-verified scoring, or account-level mission completion is included in this phase. Existing CyberTrace training-sync PR #99 remains independent and requires live rule verification.
