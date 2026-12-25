# Paddle Sandbox — staged ingress

No checkout, deployed webhook, real payment, entitlement grant or live secret is introduced. The module verifies raw signed requests and routes recognized events to a future authoritative refresh. Timestamp verification is NOT durable replay prevention.

## Owner setup (sandbox only)

1. Open https://sandbox.paddle.com/ and create a separate test account.
2. Create a sandbox test product and recurring price(s). Record approved price IDs, currency and period in server configuration; do not use production price IDs.
3. Create a least-privilege sandbox API key for subscription, transaction and adjustment reads. Store the key and the distinct notification destination secret in a dedicated staging secret manager, never GitHub or browser configuration. No live key is accepted by this adapter.
4. Use a separate demo/staging Firebase project with no production users or entitlement documents. Do not deploy this module to production or configure a public notification destination until the receiver and durable inbox are reviewed.

## Next implementation gates

- Verify raw signature at ingress, create immutable event-id inbox entries transactionally, acknowledge only after durable enqueue. Handle retries and duplicate payloads, bounded retention, backoff/dead-letter and monitoring without raw PII logs.
- Serialize refresh per subscription with fencing and durable revision. Verify approved SKU, currency, customer/subscription binding, completed paid transaction and its covered billing period, all relevant refund/chargeback adjustments and subscription status using sandbox APIs. Do not assign ordering from arrival timestamps. Reject browser-supplied UID and custom data as authorization.
- Scheduled cancellation preserves paid period; cancellation/paused/past-due/expired and confirmed refunds deny under the existing conservative policy. Refunds require separate adjustment lookup, not merely an active subscription record. Never write sandbox state into live suiteMemberships.
- Test checkout success/failure, 3DS, renewals, cancellations, duplicate/out-of-order webhooks, partial/full refunds, pending/approved/rejected adjustments, and cross-account isolation with synthetic sandbox users. Document exact evidence before enabling any endpoint.
- No price or merchant approval is assumed. Review provider acceptance and commercial hosting before live launch. Existing Suite release gate remains not-for-sale.

References: https://developer.paddle.com/sdks/sandbox/ ; https://developer.paddle.com/webhooks/about/signature-verification/ ; https://developer.paddle.com/webhooks/about/respond-to-webhooks/ ; https://developer.paddle.com/api-reference/adjustments/list-adjustments/ .
