# December 23 guest demonstration acceptance

Scope: one independent guest journey only. No accounts, sync, XP, verified certificates, AI, billing or Institutional Core changes.

Candidate entry: https://blackboxlab.dev/training-kit/browser-terminal/?demo=dec23
Candidate destination: https://www.cybertracelab.dev/demo/dec23/index.html
Candidate independent fallback (deploy CyberTrace first): https://www.cybertracelab.dev/demo/dec23/fallback.html
The current default is independent free-text investigation, NOT the older guided checklist. Guided mode (`guided=1`) is a separate regression path.

## Release order
1. Verify exact deployed production SHA against reviewed main in both repositories; ensure CyberTrace serves the actual exercise (not the SPA fallback).
2. Verify BLACKBOX default guest report gate and both onward links. Then complete both CyberTrace cases without signing in.
3. Run mobile and desktop browser regression; repeat on a physical phone and desktop with clean/incognito guest sessions. Record device type, deployed SHA, results and blockers.
4. If the destination fails, verify the standalone INC-0417 Terminal fallback independently (not the legacy choice-based case); do not equate a fallback-only run with full demo readiness.

## Acceptance checklist
- BLACKBOX entry opens without login. Discover files using commands (`pwd`, `ls`, `cd lab`, `cat logs/auth.log`, `grep -c FAILED logs/auth.log`, `grep SUCCESS logs/auth.log`).
- Default mode hides the guided checklist and requires inspection of the authentication log plus an independent report of 30–2000 characters and typed factual answers (failed count and success time). Compare objective facts only after submission; wrong values do not lock progression or assert an official grade. The report states events, evidence and limits; no required multiple-choice decisions or `handoff` command.
- Both the main investigation link and the explicit INC-0417 fallback are hidden before valid local submission and visible afterward. Reset cancellation preserves the report; confirmed reset hides both again.
- The older guided route remains separately available at `?guided=1` (legacy five tasks, or nine in guided demo mode); it is not the presentation's default path.
- CyberTrace opens as a guest. Use `ls`, `cat auth.log`, `cat context.log`, `grep FAILED auth.log` and free-text reports. Both sources must be examined in each case; both require typed count, success time and a context identifier. Missing evidence, missing facts, or too-short text must not permit submission. Incorrect facts are reviewed after completion; no proficiency score or transfer of guest responses.
- Submit both cases in sequence. Only after submission show the reference reasoning, via final report/self-review. No automated proficiency claim and no multiple-choice question.
- No horizontal overflow, trapped focus or obstructed controls at 320/390/1440px and on real phone/desktop. Inspect reset cancel/confirm, back, reload and fallback. Reload restarts the session by design.
- Neither submitted answers nor identifying information should be transmitted or persisted by the guest exercise; inspect network/storage. The handoff is a transition between synthetic scenarios, not transfer of trusted evidence.
- If five students are available, collect aggregate only: started (0–5), completed (0–5), justified both cases according to human review (0–5), blocker counts by step. Do not equate nonempty text with correct reasoning.
- Dec 21–23: fix blockers only; re-run failed and full end-to-end checks; freeze verified links. No announcement before approval.

## Evidence as of 2026-12-16
- Production Vercel READY and matching main at the observed check: BLACKBOX `6a9b1f5fec3a3bc1e7342aa440526b56b9c58a5c`; CyberTrace `0ae36ecc9bc3c11cdf6a8dd580830c6ec1b71bfd`.
- A cloud desktop guest browser successfully read BLACKBOX synthetic logs, submitted a free-text report, then opened the CyberTrace destination directly and completed both cases with independent reports and local self-review. This does not establish the link click end-to-end (the browser did not navigate on that click), physical-device readiness, fallback functionality, storage/network inspection or a student pilot.
- Found: BLACKBOX advertised a fallback but hid it in default demo mode after submission. The corresponding UI fix and browser regression in this candidate must pass CI and live verification before approval.
- Firebase Functions production parity remains a separate blocker (#110); guest demo work does not close it or authorize billing/activation.

The previous form at /demo/dec23/form.html and the traditional `?case=INC-0417` investigation are legacy routes; neither is an equivalent independent fallback. The proposed independent fallback retains a distinct, synthetic training incident and requires reading both logs plus a free-text report with citations. Do not publish its BLACKBOX link before confirming the CyberTrace destination is live and works without login.


## Evidence update — 2026-12-19 (post-merge)
- [BLACKBOX PR #181](https://github.com/saber20005/BlackBox-Lab/pull/181) and [CyberTrace PR #151](https://github.com/saber20005/CyberTrace/pull/151) merged after quality gates. Production observed READY at BLACKBOX `b7aa20e0bf1719455f8460788548a590ef0680fd` and CyberTrace `b9e9974d70221e4e61488c69e8c0b7a958c7976a` on both deployment and main.
- Live cloud desktop guest test performed on those builds: read synthetic BLACKBOX auth evidence, submitted original report with correct count and intentionally incorrect success time, observed factual feedback, clicked the actual primary link (not direct navigation), then read both CyberTrace sources in each case, typed answers, completed the two cases and observed appropriate factual feedback for correct and incorrect values plus distinct reference reasoning. No sign-in required. This supersedes the Dec 16 primary-link uncertainty for those exact SHAs.
- CI tested 320/390/1440px simulated viewports and local browser reset/guest flows, not physical hardware. Actual phone/PC independent sessions, production fallback opening, live storage/network inspection and five-student pilot remain pending. A protected Institutional Core static preview is not evidence of live receipt transfer; staged flags remain off.
- For physical-device confirmation, record date, OS/browser, entry and destination URLs, guest status, case 1/2 completion, fact feedback, reset cancel/confirm, fallback, overflow and any blocking error. Use synthetic data only. Report aggregate human-review findings; do not claim an official score or persist guest identities.

- The BLACKBOX Firebase Functions console on Dec 19 displayed the Blaze billing upgrade requirement rather than a deployed revision listing. This prevents substantiation of a live cloud report workflow; do not upgrade billing to unblock the independent guest demonstration.

## Production guest privacy verification and manual sign-off
- Run `scripts/test-live-guest-privacy.mjs` using the isolated Chromium CI workflow. It visits the actual fixed production entry and primary link at 390×844 (mobile emulation) and 1440×900. It permits only GET/HEAD documents/static assets and expected Google font loads; blocks and fails on attempted unexpected requests (including any synthetic report tag, API/beacon writes or WebSocket). No credentials or actual student data. Inspect cookies, local/session storage, IndexedDB, Cache Storage and service-worker registrations before/after submission/transition/reset/reload. This is a bounded fresh guest browser check, not a packet-level audit, long-duration monitoring, physical device test or general privacy certification.
- Google Fonts on BLACKBOX may generate ordinary font resource requests; do not claim zero network requests. No transfer of trusted evidence or scoring.
- Physical sign-off: operator opens the entry URL on a real Android/iOS phone and laptop/desktop with an incognito browser; records model/OS/browser without device identifiers, completion and display/keyboard/reset/fallback issues. Do not enter real identities or actual logs.
- Five-student pilot: ask volunteers to attempt the same guest path without coaching on answers; collect aggregate started/completed/justified-both and issues (0–5). No names, report texts, or official grades in public tracker. If unavailable, record not conducted; do not substitute actors or simulated accounts.
- Institutional Cloud Functions/Blaze activation remains separate and blocked pending cost/owner approval, live cross-project verification and release gates; do not close #110 merely because guest privacy passes.
