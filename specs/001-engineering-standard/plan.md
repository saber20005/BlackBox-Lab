# Implementation plan
1. Inspect existing release and security policies and repository structure.
2. Add constitution, AGENTS.md, adoption guide and pilot spec/plan/tasks; extend existing PR template without removing checks.
3. Review diff and run normal repository CI. Do not merge if relevant checks fail.
4. In separate local Codex branch, bootstrap official Spec Kit pinned release, review generated files and demonstrate skills.
5. Merge only after review and checks; no production behavior changes expected from foundation.
Rollback: revert the foundation PR and any separate bootstrap PR independently; no user data migration.
