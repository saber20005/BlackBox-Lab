# Implementation plan — proposed

1. Separate private repository and isolated non-production Firebase project; separate environments, deny-by-default access. No copying production user records. Confirm hosting region, privacy and identity integration before collecting data.
2. Server-owned model: organizations/{orgId}, memberships/{uid}, cohorts/{cohortId}, assignments/{assignmentId}, results/{resultId}, invites/{inviteId}, audit/{eventId}; nested under organization. Membership and cohort ownership are checked from trusted records, not client claims alone. Invite token stored as hash, short expiry, one use; capacity maintained in a transaction; audit records server-write only. Cross-org operations denied by default.
3. Add emulator and integration tests for cross-tenant access, revoked membership, forged role, direct grade write, parallel invite redemption, seat exhaustion, expiry and replay. Add UI desktop/mobile/RTL tests. Review Firebase Auth, App Check, IAM, rules and Functions independently before deployment.
4. Define versioned lab catalog and signed server-to-server completion contracts for BLACKBOX/CyberTrace, stable source event IDs, dedupe, authorization, and failure handling. Do not reuse personal progress as institutional truth without consent and verification.
5. Pilot with synthetic data first; production requires approved retention/deletion policies, center contract, support, billing, backups, rollback, exact SHA and independent live tests.

Rollback: stop pilot without modifying personal platform accounts, revoke institutional access and retain only authorized audit data. No production deployment in this proposal.
