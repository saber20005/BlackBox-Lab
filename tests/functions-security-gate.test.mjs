import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyAuditReport, verifyDriverLock} from '../scripts/check-functions-security.mjs';

const zero = () => ({
  metadata: {vulnerabilities: {info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0}},
  vulnerabilities: {}
});
const lock = () => ({
  packages: {
    'node_modules/websocket-driver': {version: '0.8.3', integrity: 'sha512-fixture'},
    'node_modules/faye-websocket': {version: '0.11.4', dependencies: {'websocket-driver': '>=0.5.1'}}
  }
});
const manifest = () => ({overrides: {'websocket-driver': '0.8.3'}});
const installed = () => ({version: '0.8.3'});

test('complete zero-vulnerability audit passes', () => {
  assert.equal(verifyAuditReport(zero()).total, 0);
});

test('low/moderate vulnerability totals remain visible but do not block P0 gate', () => {
  const audit = zero();
  audit.metadata.vulnerabilities.low = 1;
  audit.metadata.vulnerabilities.total = 1;
  audit.vulnerabilities.sample = {severity: 'low'};
  assert.equal(verifyAuditReport(audit).low, 1);
});

test('high/critical advisories fail even if metadata incorrectly says zero', () => {
  for (const severity of ['high', 'critical']) {
    const audit = zero();
    audit.vulnerabilities['websocket-driver'] = {severity};
    assert.throws(() => verifyAuditReport(audit), /vulnerability/);
  }
});

test('nonzero high/critical counts fail the release gate', () => {
  for (const severity of ['high', 'critical']) {
    const audit = zero();
    audit.metadata.vulnerabilities[severity] = 1;
    audit.metadata.vulnerabilities.total = 1;
    assert.throws(() => verifyAuditReport(audit), /high\/critical/);
  }
});

test('missing, malformed, partial or failed audit results fail closed', () => {
  assert.throws(() => verifyAuditReport({}), /missing/);
  assert.throws(() => verifyAuditReport({...zero(), error: {code: 'ENOTFOUND'}}), /reported an error/);
  assert.throws(() => verifyAuditReport({...zero(), metadata: {vulnerabilities: {total: 0}}}), /valid count/);
  const audit = zero();
  audit.metadata.vulnerabilities.total = 1;
  assert.throws(() => verifyAuditReport(audit), /reconcile/);
});

test('installed and locked websocket-driver must match the reviewed patched pin', () => {
  assert.deepEqual(verifyDriverLock(manifest(), lock(), installed()), {version: '0.8.3', lockedCopies: 1});
  assert.throws(() => verifyDriverLock({overrides: {'websocket-driver': '0.8.0'}}, lock(), installed()), /override/);
  assert.throws(() => verifyDriverLock(manifest(), lock(), {version: '0.8.0'}), /Installed/);
  const bad = lock();
  bad.packages['node_modules/websocket-driver'].version = '0.8.0';
  assert.throws(() => verifyDriverLock(manifest(), bad, installed()), /Unpatched/);
  const duplicate = lock();
  duplicate.packages['node_modules/a/node_modules/websocket-driver'] = {version: '0.8.0', integrity: 'sha512-fixture'};
  assert.throws(() => verifyDriverLock(manifest(), duplicate, installed()), /Unpatched/);
});
