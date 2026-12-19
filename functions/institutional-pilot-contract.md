# Institutional report pilot — server contract v1

Default OFF: `INSTITUTIONAL_PILOT_ENABLED` must remain unset in production. This is a staged authenticated report exchange, not proof of lab execution or a certificate service. Do not deploy or enable until staging identity, App Check, Firestore rules, member provisioning and cross-account tests succeed.

Callable: `institutionalPilotAttempt`, us-central1, BLACKBOX Firebase Auth + enforced App Check. Revocation checked on every request. No caller UID, center, client score, deadline or arbitrary scenario accepted.

Admin-only provisioning (out of band, synthetic test identities only):
- institutionalPilotCenters/{centerId}/members/{blackboxUid}: {active:true, role:"student"|"instructor"|"admin", cohortIds:["g1"]}. Instructors restricted to assigned cohorts. Admins restricted to center.
- institutionalPilotAssignments/{attemptId}: {schemaVersion:1,enabled:true,centerId,cohortId,studentUid,scenario:"auth"|"network"|"linux"|"web",minutes:30,availableUntilMs:<server timestamp as integer ms>}. Random opaque attempt IDs; authorization does not rely on secrecy. Create once; do not reassign.
- institutionalAttemptReceipts/{attemptId}: server writes only. Never provision a receipt from a client.

Operations (exact keys):
- read/start: {action,attemptId}. Start creates a single deadline, repeated start cannot extend it.
- blackbox: {action:"blackbox",attemptId,report,consent:true}.
- cybertrace: {action:"cybertrace",attemptId,report,consent:true,cybertraceIdToken}. Native CyberTrace token verified against its project, current dual-account link verified in transaction. Never persist tokens, put them in URLs, or log them.
- review: {action:"review",attemptId,score,feedback}. Reviewer role rechecked; only after both reports received.

Reports are immutable, ordered, bounded; identical retries return the existing record. Responses expose state, scenario, deadline, reports, review, and provenance "student-authored-unverified-execution". No XP, billing, certificate or legacy progress mutation. Stage labels are declarations, not trusted source-of-execution attestations.

Next: connect signed-in BLACKBOX and CyberTrace submission flows and institutional reviewer interface. Preserve guest paths and explicit consent. The local SQLite pilot remains separate until a vetted enrollment migration exists. Test two centers, two distinct users, revocation, deadline, duplicates and denied direct Firestore reads/writes in staging before any activation. Do not paste service keys or personal reports into GitHub.


## Automated staging evidence gate (2026-12-19)
- CI keeps the default-off callable test separate from an explicit opt-in local `demo-blackbox-account-tests` Functions/Auth/Firestore emulator job. The opt-in environment is CI-only; never set the flag in production based on local evidence.
- Confirm the callable rejects unauthenticated, unattested, forged, wrong-project and out-of-scope actor requests; authenticates a local demo student and reviewer, limits grading until both reports exist and rechecks membership. Synthetic App Check tokens are emulator fixtures, NOT actual App Check.
- A separate real Firestore SDK emulator test covers the complete service transaction including parallel start/submit/review, immutable retries, bilateral link removal, role/cohort/center isolation, deadline and no legacy progression writes. CyberTrace uid in this service test is injected at the trusted server seam; a successful run does NOT prove actual independently minted CyberTrace token or live dual-project authentication.
- Direct Firestore reads and writes to centers, members, assignments and receipts must be denied even with a client admin claim. No deployment or credentials are needed for these tests.
- Live staging remains a separate release gate: identify dedicated source projects and trusted application IDs, verify deployed Functions revision and dependency parity (#110), confirm restricted Auth domains, App Check enforcement, server-owned provisioned synthetic members and assignments, bilateral identity links, revocation and actual two-center isolation; test the protected reviewer interface with explicit consent. The current callable verifier and CyberTrace client are pinned to the existing BLACKBOX/CyberTrace projects, not the independent Institutional Core staging project. Do not point a staged client at production to simulate a successful integration. No live enablement before this boundary is reviewed and explicitly approved.

- Console observation on 2026-12-19: the BLACKBOX Firebase project's Functions view displays `Functions requires a billing account (Blaze)` and offers an upgrade instead of a deployed function listing. Thus no deployed Functions revision or lockfile parity is attested; this is not permission to enable billing or deploy. The independent guest demo does not depend on Cloud Functions. Review cost controls and explicit operator approval separately if proceeding to live authenticated pilot.
