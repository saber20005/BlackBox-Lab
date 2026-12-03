// Server-only account snapshot. Does not count individual login events.
// Provider counts are linked identities, not sign-in method counts.
const zone = 'Asia/Amman';
const dateKey = new Intl.DateTimeFormat('en-CA', {timeZone: zone, year:'numeric', month:'2-digit', day:'2-digit'});
function timestamp(value) {
  const ms = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(ms) ? ms : null;
}
export async function readAuthAccountMetrics(listUsers, {now = Date.now(), maxPages = 20} = {}) {
  if (typeof listUsers !== 'function' || !Number.isFinite(now) || !Number.isInteger(maxPages) || maxPages < 1 || maxPages > 100) throw new Error('invalid-metrics-options');
  const today = dateKey.format(now);
  const metrics = {totalAccounts:0, disabledAccounts:0, accountsCreatedToday:0, accountsLastSignedInToday:0, accountsLastSignedIn7d:0, accountsLastSignedIn30d:0, googleLinkedAccounts:0, passwordLinkedAccounts:0, loginEventsToday:null, googleLoginEventsToday:null, passwordLoginEventsToday:null, asOf:new Date(now).toISOString(), timezone:zone};
  const seen = new Set(), tokens = new Set();
  let pageToken;
  for (let page = 0; page < maxPages; page++) {
    const response = await listUsers(1000, pageToken);
    if (!Array.isArray(response?.users)) throw new Error('invalid-user-page');
    for (const user of response.users) {
      if (typeof user?.uid !== 'string' || !user.uid) throw new Error('invalid-user-record');
      if (seen.has(user.uid)) throw new Error('duplicate-user-record');
      seen.add(user.uid);
      metrics.totalAccounts++;
      if (user.disabled === true) metrics.disabledAccounts++;
      const created = timestamp(user.metadata?.creationTime);
      const signed = timestamp(user.metadata?.lastSignInTime);
      if (created !== null && created <= now && dateKey.format(created) === today) metrics.accountsCreatedToday++;
      if (signed !== null && signed <= now) {
        if (dateKey.format(signed) === today) metrics.accountsLastSignedInToday++;
        if (now - signed < 7 * 86400000) metrics.accountsLastSignedIn7d++;
        if (now - signed < 30 * 86400000) metrics.accountsLastSignedIn30d++;
      }
      const providers = new Set((user.providerData ?? []).map(p => p.providerId));
      if (providers.has('google.com')) metrics.googleLinkedAccounts++;
      if (providers.has('password')) metrics.passwordLinkedAccounts++;
    }
    if (!response.pageToken) return metrics;
    if (typeof response.pageToken !== 'string' || tokens.has(response.pageToken)) throw new Error('invalid-pagination');
    tokens.add(response.pageToken);
    pageToken = response.pageToken;
  }
  throw new Error('account-scan-limit-exceeded');
}

/** Callable handler; the platform validates Firebase ID and App Check tokens. */
export function createAdminMetricsHandler({getAuth, HttpsError, enabled, now = Date.now}) {
  let cache, pending;
  const attempts = new Map();
  const QUOTA_WINDOW_MS = 60000;
  const fail = (code, message) => { throw new HttpsError(code, message); };
  async function assertCurrent(auth, uid, token) {
    let user;
    try { user = await auth.getUser(uid); }
    catch { fail('permission-denied', 'Admin verification failed.'); }
    const validAfter = Date.parse(user?.tokensValidAfterTime ?? '');
    // auth_time has second precision: equality cannot prove sign-in followed revocation.
    // Fail closed for this admin-only endpoint; a later real sign-in is required.
    if (!user || user.disabled || user.customClaims?.admin !== true ||
        !Number.isFinite(validAfter) || !Number.isInteger(token.auth_time) ||
        token.auth_time <= Math.floor(validAfter / 1000)) {
      fail('permission-denied', 'Current admin session required.');
    }
  }
  return async request => {
    const uid = request.auth?.uid, token = request.auth?.token;
    if (!uid || !request.app) fail('unauthenticated', 'Valid Auth and App Check required.');
    if (token?.admin !== true) fail('permission-denied', 'Admin required.');
    if (!request.data || typeof request.data !== 'object' || Array.isArray(request.data) ||
        Object.keys(request.data).length !== 0) fail('invalid-argument', 'No arguments accepted.');
    // Best-effort per-instance quota, not a distributed abuse prevention control.
    const time = now();
    for (const [identity, times] of attempts) {
      const recent = times.filter(t => time - t < QUOTA_WINDOW_MS);
      if (recent.length) attempts.set(identity, recent);
      else attempts.delete(identity);
    }
    const recent = attempts.get(uid) ?? [];
    if ((!attempts.has(uid) && attempts.size >= 128) || recent.length >= 12) {
      fail('resource-exhausted', 'Admin metrics rate limit reached.');
    }
    attempts.set(uid, [...recent, time]);
    const auth = getAuth();
    await assertCurrent(auth, uid, token);
    if (!enabled()) return {status:'data_source_not_configured',metrics:null};
    if (cache && now() < cache.expires && dateKey.format(now()) === dateKey.format(Date.parse(cache.metrics.asOf))) {
      return {status:'ready',metrics:cache.metrics};
    }
    let metrics;
    try {
      pending ??= readAuthAccountMetrics((size, cursor) => auth.listUsers(size, cursor), {now:now()})
        .then(value => { cache = {metrics:value, expires:now()+60000}; return value; })
        .finally(() => { pending = undefined; });
      metrics = await pending;
    } catch { fail('unavailable', 'Account statistics unavailable.'); }
    // A scan can outlive a grant. Check again before releasing its result.
    await assertCurrent(auth, uid, token);
    if (!enabled()) return {status:'data_source_not_configured',metrics:null};
    // Never label yesterday's snapshot as today's numbers after midnight.
    if (dateKey.format(now()) !== dateKey.format(Date.parse(metrics.asOf))) {
      cache = undefined;
      fail('unavailable', 'Account statistics unavailable; retry.');
    }
    return {status:'ready',metrics};
  };
}
