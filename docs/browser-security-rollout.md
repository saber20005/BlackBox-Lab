# Browser script policy — report-only rollout

This is a diagnostic policy, not an enforced XSS defense. Existing enforced
CSP, HSTS, framing, MIME and permissions controls are unchanged. The trial
covers script sources and inline event-handler attributes only; it is not a
complete resource policy. No reporting endpoint, report sampling, external
collector, account telemetry, or database writes are introduced. Inspect
browser DevTools locally (browser support for console diagnostics varies).

Candidate sources: same-origin scripts (including the Vercel Insights path),
Google reCAPTCHA script paths, Google API loader, Google Tag Manager gtag
and the versioned Firebase Web SDK CDN path used by existing modules.
These are a starting allowlist, not a verified production dependency inventory.
Google reCAPTCHA guidance: https://developers.google.com/recaptcha/docs/faq
CSP trial semantics: https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy-Report-Only

## Release gate
1. Verify preview headers with a fresh GET, including both policies. Verify the
   exact tested Git SHA; do not rely on a successful build alone.
2. Fresh Chromium and Firefox profiles, phone and desktop: guest onboarding,
   navigation/search, local simulations, reload, resume and export.
3. With dedicated test accounts only: Google sign-in/logout, account switching,
   sync, linked account, enabled App Check and any permitted assessment flows.
   Do not enable staged billing, grading or certificates for this test.
4. Review script-related report-only diagnostics. Record only directive,
   sanitized source origin/path and test case; redact user IDs, query strings,
   access tokens and evidence. Never collect user browsing reports by default.
5. Fix legitimate violations explicitly; prefer removing inline handlers or
   narrow hashes/nonces where appropriate. Do not add unsafe-inline, unsafe-eval,
   wildcard or blanket https sources. Re-test in preview with enforcement and
   confirm functionality and negative blocking tests before separate approval.
6. Production header check and authenticated smoke check are required before
   enforcement. Roll back the trial independently if it creates operational noise.

## Performance and commercial acceptance
Measure baseline and candidate using the same device/network/profile, at least
three cold and three warm runs; compare median LCP, CLS, transfer bytes and
script execution, and investigate Firebase startup independently. Use INP
field data only when enough real-user data exists. No measurements are claimed
by this change. Existing CI, rules emulators and deployment health are not
proof of production security or performance. Keep staged features disabled
until live identity, grading, payment and credential release gates are met.
