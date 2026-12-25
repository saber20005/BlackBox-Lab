import test from 'node:test';
import assert from 'node:assert/strict';
import { watchOwnedCybertrace } from '../firebase-client.js';

const tick = () => new Promise(resolve => setImmediate(resolve));
function fixture() {
  const auth = { currentUser: { uid: 'owner-a' } };
  const calls = { load: 0, collections: [], subscriptions: 0, unsubscribe: 0, data: [], errors: [] };
  let resolveStore, rejectStore, receive, fail;
  const store = new Promise((resolve, reject) => { resolveStore = resolve; rejectStore = reject; });
  const database = {};
  const sdk = {
    collection(db, ...path) { assert.equal(db, database); calls.collections.push(path); return path; },
    onSnapshot(ref, options, onData, onError) {
      calls.subscriptions++;
      assert.deepEqual(ref, ['blackboxUsers', 'owner-a', 'cybertrace']);
      assert.equal(options.includeMetadataChanges, true);
      receive = onData; fail = onError;
      return () => { calls.unsubscribe++; };
    },
  };
  return { auth, calls, open: () => resolveStore({storeSDK: sdk, database}),
    reject: rejectStore, emit: snap => receive(snap), error: err => fail(err),
    watch: (uid = 'owner-a') => watchOwnedCybertrace(auth, uid, () => { calls.load++; return store; },
      data => calls.data.push(data), err => calls.errors.push(err)) };
}
const date = '2026-01-01T00:00:00.000Z';
const receipt = {schemaVersion:1,source:'cybertrace',caseId:'INC-0417',bestScore:40,firstSyncedAt:date,updatedAt:date};
const snapshot = (fromCache = false, hasPendingWrites = false, data = () => receipt) => ({
  metadata:{fromCache,hasPendingWrites}, docs:[{id:'INC-0417',data}],
});

test('stale, missing, or signed-out owner cannot initiate a lazy Firestore listener', async () => {
  const f = fixture();
  f.watch('owner-b')();
  f.auth.currentUser = null;
  f.watch()();
  await tick();
  assert.equal(f.calls.load, 0);
  assert.equal(f.calls.subscriptions, 0);
  assert.deepEqual(f.calls.data, []);
});

test('an account change while loading Firestore prevents collection access and subscription', async () => {
  const f = fixture();
  const stop = f.watch();
  f.auth.currentUser = {uid:'owner-b'};
  f.open();
  await tick();
  assert.equal(f.calls.load, 1);
  assert.deepEqual(f.calls.collections, []);
  assert.equal(f.calls.subscriptions, 0);
  assert.deepEqual(f.calls.errors, []);
  stop();
});

test('same-owner receipts preserve cache-to-server transition; switched owner cannot receive data or errors', async () => {
  const f = fixture();
  const stop = f.watch();
  f.open();
  await tick();
  f.emit(snapshot(true));
  f.emit(snapshot(true));
  f.emit(snapshot(false,true));
  f.emit(snapshot(false));
  assert.deepEqual(f.calls.data.map(x => [x.fromCache,x.receipts['INC-0417'].bestScore]), [[true,40],[false,40]]);
  f.auth.currentUser = {uid:'owner-b'};
  f.emit(snapshot(false,false,() => ({...receipt,bestScore:55})));
  f.error(Error('stale listener'));
  assert.equal(f.calls.data.length, 2);
  assert.deepEqual(f.calls.errors, []);
  assert.equal(f.calls.unsubscribe, 1);
  stop();
  assert.equal(f.calls.unsubscribe, 1);
});

test('owner is rechecked after normalization before delivering a result', async () => {
  const f = fixture();
  f.watch();
  f.open();
  await tick();
  f.emit(snapshot(false,false,() => { f.auth.currentUser = null; return receipt; }));
  assert.deepEqual(f.calls.data, []);
  assert.deepEqual(f.calls.errors, []);
  assert.equal(f.calls.unsubscribe, 1);
});

test('late SDK import rejection is not delivered to an unrelated account', async () => {
  const f = fixture();
  f.watch();
  f.auth.currentUser = {uid:'owner-b'};
  f.reject(Error('offline'));
  await tick();
  assert.deepEqual(f.calls.errors, []);
});

test('same-owner SDK errors still reach the current caller', async () => {
  const f = fixture();
  const failure = Error('offline');
  f.watch();
  f.reject(failure);
  await tick();
  assert.deepEqual(f.calls.errors, [failure]);
});

test('explicit cancellation prevents late subscription even while the same owner remains', async () => {
  const f = fixture();
  f.watch()();
  f.open();
  await tick();
  assert.equal(f.calls.subscriptions, 0);
});
