# December 23 guest demonstration acceptance

Scope: one guest journey only. No accounts, sync, XP, certificates, AI, billing or Institutional Core changes.

Candidate entry: https://blackboxlab.dev/training-kit/browser-terminal/?demo=dec23
Candidate destination: https://www.cybertracelab.dev/demo/dec23/index.html
Do not advertise either candidate as ready until production and device checks pass.

## Release order
1. CyberTrace guest-demo PR: review, CI, deploy and verify the destination returns the actual exercise (not the SPA fallback).
2. BLACKBOX guest-demo PR: review, CI, deploy and verify exact deployed SHA on both projects.
3. Guest browser tests on real phone and desktop, clean/incognito sessions. Record device type, deployment SHA, pass/fail and blocker only.
4. If the new exercise fails the acceptance gate, verify the unchanged terminal and INC-0417 fallback journey instead.

## Acceptance checklist
- Entry opens without login; complete the nine mission tasks, including cat logs/auth.log, grep -c FAILED logs/auth.log, grep SUCCESS logs/auth.log and handoff, in addition to the five foundation commands.
- Before completing all nine tasks and running handoff, no demo handoff; after completion, handoff visible. Reset hides it again. Ordinary entry without query retains original five tasks and link.
- Open CyberTrace with no login/account linking. Both cases have the same alert and independent context.
- CyberTrace command-only entry: ls, cat auth.log, cat context.log, grep FAILED auth.log, evidence, note supports, note limits, decide, submit, next, report. Hint is opt-in. Missing or unread evidence, blank notes or missing decision cannot submit. Feedback only appears on valid submission. No multiple-choice UI.
- Both cases can be submitted in order; next completes the mission and report displays local explanations and decisions. Reset returns to case 1 with empty state. No verified proficiency claim.
- No horizontal overflow, trapped focus or obstructed controls on phone/desktop. Check back, reload and fallback. Reload restarts the session by design.
- No learner answers or identifying information are transmitted or persisted by the exercise; inspect network/storage.
- Verify fallback separately: https://blackboxlab.dev/training-kit/browser-terminal/ and https://www.cybertracelab.dev/?case=INC-0417.
- If five students are available, collect aggregate only: started (0–5), completed (0–5), justified both cases according to human review (0–5), blocker counts by step. Do not equate nonempty text with correct reasoning.
- Dec 21–23: fix blockers only; re-run failed and full end-to-end checks; freeze verified links. External IEEE appointment is independent. No announcement before approval.

Evidence status: pending CI, deployed SHA, physical phone, desktop guest run, optional student pilot. No claim of production readiness yet.

The handoff is a learning transition between synthetic scenarios, not a transfer of actual evidence, account data or trusted results. Keep the previous form at /demo/dec23/form.html only as a fallback; the default demo entry must be the command terminal.
