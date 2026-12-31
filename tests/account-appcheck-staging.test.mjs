import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { prepareAccountAppCheck } from '../firebase-client.js';
import { accountConfig } from '../account-config.js';

const source = readFileSync(new URL('../firebase-client.js', import.meta.url), 'utf8');
const enabled = { accountAppCheck: { enabled: true }, grading: { enabled: false, appCheckSiteKey: 'public-test-key' } };

test('account attestation is staged independently; default release never imports SDK', async () => {
  assert.equal(accountConfig.accountAppCheck.enabled, false);
  assert.equal(accountConfig.grading.enabled, false);
  assert.equal(await prepareAccountAppCheck({}, accountConfig, () => { throw Error('unexpected import'); }), false);
  await assert.rejects(prepareAccountAppCheck({}, { accountAppCheck: { enabled: true } }, () => { throw Error('unexpected import'); }), { code: 'account/app-check-unconfigured' });
});

test('staging initializes Enterprise on the exact account app and reuses existing provider', async () => {
  const app = { name: 'blackbox-accounts' };
  let calls = 0;
  const sdk = {
    ReCaptchaEnterpriseProvider: class Provider { constructor(key) { this.key = key; } },
    initializeAppCheck(a, options) { assert.equal(a, app); assert.equal(options.provider.key, 'public-test-key'); assert.equal(options.isTokenAutoRefreshEnabled, true); calls++; return options.provider; },
  };
  assert.deepEqual(await Promise.all([
    prepareAccountAppCheck(app, enabled, async () => sdk),
    prepareAccountAppCheck(app, enabled, async () => sdk),
  ]), [true, true]);
  assert.equal(calls, 1);
  await assert.rejects(prepareAccountAppCheck(app, { ...enabled, grading: { appCheckSiteKey: 'different' } }, async () => sdk), { code: 'account/app-check-key-changed' });
});

test('provider failure is visible and cannot silently mark attestation initialized', async () => {
  const app = {};
  const failure = Object.assign(Error('unexpected'), { code: 'appCheck/storage-open' });
  await assert.rejects(prepareAccountAppCheck(app, enabled, async () => ({
    ReCaptchaEnterpriseProvider: class {},
    initializeAppCheck() { throw failure; },
  })), error => error === failure);
  assert.equal(await prepareAccountAppCheck(app, enabled, async () => ({
    ReCaptchaEnterpriseProvider: class {},
    initializeAppCheck() { return {}; },
  })), true);
});

test('account path initializes attestation before Auth and lazy Firestore; emulator stays independent', () => {
  const call = source.indexOf('if (!(config.emulators && isLocal)) await prepareAccountAppCheck(app, config);');
  assert.ok(call >= 0);
  assert.ok(call < source.indexOf('const auth = authSDK.getAuth(app);'));
  assert.ok(call < source.indexOf('const getStore = () =>'));
});
