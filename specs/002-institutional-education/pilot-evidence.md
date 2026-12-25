# Institutional Core — local pilot evidence

2026-12-10. Product name remains provisional: Cybermentis is already used by a cybersecurity training provider (https://www.cybermentis.com/). Do not publish or adopt it as our commercial brand.

A separate local Python/SQLite reference implementation was built with synthetic fixtures and loopback-only HTTP API. Local tests: 23/23 passed (16 domain tests, 7 API tests). Tested cross-center access denial, role-scoped reads, unauthorized invites, invitation expiry and identity binding, replay/idempotency, immediate revocation, three concurrent claims for one remaining seat, audit events and strict request fields. No grade-writing endpoint. Existing frontend remains a separate simulation, not yet API-connected.

This evidence is local and not an independent GitHub CI run. SQLite transactions demonstrate reference behavior, not Firebase transaction/rules parity. Production identity integration, center creation/onboarding, invitation cancellation, cohort administration, grade verification, App Check, Firestore emulator tests, privacy review, real device tests and independent repository/hosting remain pending. Do not use real student data or public exposure. No runtime files added to BLACKBOX; no production changes.
