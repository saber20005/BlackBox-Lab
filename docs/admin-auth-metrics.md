# Admin account metrics — release checklist

The dashboard returns aggregates only from this site's own Firebase Authentication project. Counts include existing accounts (including disabled), new existing accounts today, distinct accounts with last sign-in today/rolling 7 or 30 days, linked Google and password providers, and disabled accounts. Calendar day: Asia/Amman. Provider counts overlap. Deletions and snapshot races affect counts; these are not historic registration or event totals.

Individual login counts remain null. Enable user activity logging only with owner approval after reviewing cost/retention: https://cloud.google.com/identity-platform/docs/activity-logging . Validate real successful password and Google sign-in examples and failed attempts, linking, MFA, token refresh and sign-up before deriving event counts. Never treat a request or a provider link as a successful login. Do not expose raw activity logs, UIDs, emails, tokens, IP addresses, or passwords in the UI.

Release gates: run CI, verify guest and non-admin denial, revoke/remove admin role and test stale token denial, check project isolation, compare counts to Firebase console, check mobile and desktop, ensure no loss of progress. Default is disabled. Do not enable logging or change IAM automatically; never publish service-account keys. No changes to existing Auth flow or Firestore Rules.

## BLACKBOX (black-box-lab)
- Standalone page: /admin/ (sign into BLACKBOX first).
- Deploy only the reviewed getAdminAuthMetrics callable after ensuring the runtime service account has read-only firebaseauth.users.get in black-box-lab, current custom admin claim, and working App Check. Set ADMIN_AUTH_METRICS_ENABLED=true in the approved Functions environment only after tests. No need to enable grading. Function is limited to two instances, reads current admin state on every call, coalesces scans and caches aggregate for 60 seconds per instance. Never enable unrelated functions or rules as part of this release.

## PR #100 acceptance evidence (do not mark complete without a link)
- Automated: run `node --test functions/tests/admin-auth-metrics*.test.mjs` and full quality gates on the exact PR head. Handler unit tests use mocks; they do not prove Firebase token/App Check signature or project validation.
- Browser: on a protected preview/test Firebase project, use guest, ordinary user, admin and a second account. Verify direct callable denial, switching accounts during a delayed response, hiding on background/offline, rechecking on focus/return and every 30 seconds while visible. Remove admin claim, disable account, revoke sessions (including same-second boundary), verify denied on next server check and UI clears. Previously viewed data cannot be un-disclosed. Record desktop/mobile screenshots without personal data.
- Production owner: verify deployed function/runtime project, least-privilege read-only IAM and App Check, cross-project token rejection, accurate counts against Firebase console, feature flag disabled by default, and rollback to disabled. Do not change permissions or deploy unrelated functions. Record Vercel source SHA and Firebase function revision; smoke-test Auth/progress/CyberTrace sync.
- Rate limiting: 12 requests per admin per rolling 60-second window per instance (bounded 128 active identities); two instances mean this is not a distributed quota. Monitor usage; evaluate stricter shared limits separately if needed.
- Keep login event counts null; enabling activity logging, cost and retention require owner decision. No production enablement or merge until evidence is recorded.

- Revocation boundary policy (admin metrics only): reject auth_time at or before the second containing tokensValidAfterTime, including cached or in-flight responses. This is deliberately stricter than a less-than comparison; a legitimate sign-in in that same second can also be rejected. Sign out and sign in again in a later second (refreshing an ID token alone does not change auth_time). Validate this behavior against real Firebase Auth before release.

- Cache is invalidated at Asia/Amman midnight; a scan spanning midnight returns unavailable and must be retried. Scans exceeding 20 pages fail closed, never returning partial totals. Monitor capacity before approaching 20,000 accounts; do not increase permissions or scan limits automatically.
- Browser lifecycle: offline and pagehide invalidate outstanding reads, visibility/pageshow/online resume with fresh token checks, and stale responses must not render. The UI deliberately clears sensitive values while verifying; keep this protection even if the loading transition is later refined.

## Automated release evidence
- Full repository quality gates now also run on pushes to this feature branch. The real Chromium admin page smoke test uses synthetic SDK modules and blocks all third-party requests. It verifies guest/non-admin/admin rendering, desktop/mobile sizing, permission denial, account switch races, disabled source and page lifecycle. It does not verify live Firebase or a physical device.
- The existing Functions/Auth emulator suite now also rejects anonymous, forged-token and missing-App-Check admin metrics requests. The emulator does not establish real App Check signatures, live IAM, or production revocation. Keep the feature disabled until those independent checks are recorded.
