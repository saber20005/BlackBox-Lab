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
