# Suite Pro staged billing lifecycle — BLACKBOX + CyberTrace

This module is intentionally disconnected from runtime entry points. No payment provider, checkout, webhook, scheduler, secrets, admin grant or live write is introduced. SUITE_RELEASE remains not-for-sale. CyberTrace uses BLACKBOX Auth membership, not native CyberTrace UID, email, XP or local storage. Existing free training stays free.

## Reconciliation contract
A future trusted adapter must verify provider signatures, fetch the authoritative subscription, validate the purchased SKU, currency, actual payment/refund state, and assign a durable strictly increasing revision per subscription. Arrival time is not a revision. If provider revisions are unavailable, implement serialized reconciliation and authoritative refresh first. Never accept checkout redirects or browser-supplied snapshots.

Pre-provision both server-only mappings: suiteBillingBindings/{hashed provider+subscription} -> UID and suiteBillingOwners/{uid} -> bindingKey. Both must agree before a Firestore transaction can write suiteMemberships/{uid}. No auto-binding, account transfer or legacy-record migration. Existing catch-all rules deny clients; verify deployed rules independently. No card data is stored.

Active renewal updates expiry; scheduled cancellation preserves the paid period until expiry once live. Past due, canceled, expired, trialing and refunded deny entitlement. Refund handling is conservatively revocation pending a reviewed partial-refund policy. Identical revision is a no-op, older is ignored, conflicting equal revision rejects. The hard launch gate still denies even valid active records.

## Remaining gates
- Select provider compatible with merchant country, business status, settlement, tax and refund terms; approve prices and currency.
- Build sandbox-only verified provider adapter, binding provisioning, durable ordering, event replay protection, reconciliation and retry/dead-letter handling. Test concurrent, duplicate, delayed and forged events against real emulator transactions; mock tests are not emulator proof.
- Implement authenticated checkout, invoice/cancellation portal and least-privilege subscription administration with audit. Review cancellation, refunds and data retention.
- Verify private premium content is never bundled publicly and every premium action checks membership. Independently verify deployed Firebase rules, App Check, IAM, two-user isolation and signed-in cross-site flows.
- Confirm exact production SHA and test sandbox payment/refund receipts. Separate approval required to enable live payment or change SUITE_RELEASE.
