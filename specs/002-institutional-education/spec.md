# SB Cyber Education — institutional core (proposal)

## Outcome
A distinct institutional portal for training centers, reusing BLACKBOX Lab and CyberTrace without duplicating their training engines or modifying personal subscriptions. Initial pilot uses synthetic data only. The product name is provisional.

## Actors and scope
Center administrator manages their own center, seats, invitations and cohorts. Instructor reads only assigned cohorts and creates scoped assignments. Learner reads their own membership, assignments and verified results. Platform support access is not implicit; a separately approved, audited support workflow is out of scope.

## Acceptance
- A user authenticated in one center cannot list, read, mutate or infer records in another center; revoked membership is denied immediately by authoritative server checks.
- The client cannot select its effective role or center authorization, write seat counters, grades, certificates or membership privileges.
- Invite redemption, active-seat allocation, cancellation and retries are transactional and idempotent; simultaneous requests cannot exceed capacity. Billing entitlement is server-owned.
- Instructors cannot manage unrelated cohorts or mutate authoritative results. Students see only their own results; progress from the two learning platforms is imported only from verified server events with provenance and replay protection.
- Audit privileged changes, enforce minimized retention, accessible Arabic RTL and mobile layout, and clearly distinguish training completion from certification.
- Local demo may show synthetic cohorts, seat allocation and role switching; never treat demo permissions as production authorization.

## Non-goals
Real student onboarding, payments, certificate issuance, remote attack infrastructure, production Firebase rules deployment or public institutional launch in phase one. No change to existing account ownership or data.
