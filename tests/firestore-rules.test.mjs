import test, { before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createInitialState, parseBackup } from '../progress.js';
import { CASE_IDS } from '../cybertrace-catalog.js';
import { tracks } from '../data.js';

// No production requests or accounts are used by this suite. Without an
// explicit emulator address it skips instead of falling back to live Firebase.
if (!process.env.FIRESTORE_EMULATOR_HOST) {
  test('Firestore security rules require an explicitly running local emulator', { skip: true }, () => {});
} else {
  const dependencyRoot = process.env.BLACKBOX_FIREBASE_TEST_DEPS;
  const require = dependencyRoot
    ? createRequire(`${dependencyRoot.replace(/\/$/, '')}/package.json`)
    : createRequire(import.meta.url);
  const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
  const { doc, collection, collectionGroup, getDoc, getDocs, setDoc, updateDoc, deleteDoc, serverTimestamp, Timestamp } = require('firebase/firestore');
  let environment;
  const path = uid => `blackboxUsers/${uid}/state/progress`;
  const snapshot = (revision = 1, progress = createInitialState()) => ({
    schemaVersion: 1, revision, progress, updatedAt: serverTimestamp(),
  });
  const receiptPath = (uid, caseId = CASE_IDS[0]) => `blackboxUsers/${uid}/cybertrace/${caseId}`;
  const receipt = (caseId = CASE_IDS[0], bestScore = 40) => ({
    schemaVersion: 1, source: 'cybertrace', caseId, bestScore,
    firstSyncedAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
  const originalTracks = ['recon', 'nmap', 'network', 'webgoat', 'proxy', 'metasploit'];
  const defensiveTracks = ['logs', 'integrity', 'headers', 'email'];
  const keysFor = trackIds => trackIds.flatMap(trackId => [0, 1, 2].map(index => `${trackId}-${index}`));
  const originalStageKeys = keysFor(originalTracks);
  const defensiveStageKeys = keysFor(defensiveTracks);
  const allStageKeys = [...originalStageKeys, ...defensiveStageKeys];
  const at = '2026-11-18T12:00:00.000Z';
  const progressFor = stageKeys => {
    const progress = createInitialState();
    progress.checks = {};
    for (const key of stageKeys) {
      progress.checks[key] = [0, 1, 2];
      progress.notes[key] = `ملاحظة أصلية محفوظة: ${key}`;
      progress.results[key] = `دليل تدريب محلي: ${key}`;
      progress.completed[key] = at;
      progress.stageUpdatedAt[key] = at;
    }
    const last = stageKeys.at(-1);
    progress.lastActivity = { trackId: last.slice(0, -2), stageIndex: Number(last.at(-1)), at };
    progress.updatedAt = at;
    return progress;
  };

  before(async () => {
    const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
    assert(['localhost', '127.0.0.1', '::1'].includes(host), 'Rule tests must target localhost only');
    environment = await initializeTestEnvironment({
      projectId: 'demo-blackbox-account-tests',
      firestore: { host, port: Number(port), rules: await readFile(new URL('../firestore.rules', import.meta.url), 'utf8') },
    });
  });
  beforeEach(async () => environment.clearFirestore());
  after(async () => environment?.cleanup());

  test('unauthenticated visitors cannot read or write account progress', async () => {
    const guest = environment.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(guest, path('alice'))));
    await assertFails(setDoc(doc(guest, path('alice')), snapshot()));
  });

  test('the learner cannot read private capstone records but retains access to their evidence', async () => {
    const result = 'blackboxUsers/alice/defenseFinalResults/defensive-analysis_v1';
    const evidence = 'blackboxUsers/alice/defenseFinalEvidence/defensive-analysis';
    await environment.withSecurityRulesDisabled(async context => {
      await setDoc(doc(context.firestore(), result), { passed: true, rubricDigest: 'private-fixture' });
      await setDoc(doc(context.firestore(), evidence), { status: 'pending' });
    });
    const alice = environment.authenticatedContext('alice').firestore();
    const bob = environment.authenticatedContext('bob').firestore();
    await assertFails(getDoc(doc(alice, result)));
    await assertFails(getDoc(doc(bob, result)));
    await assertSucceeds(getDoc(doc(alice, evidence)));
    await assertFails(getDoc(doc(bob, evidence)));
  });

  test('an owner can create, read and advance exactly one revision at a time', async () => {
    const alice = environment.authenticatedContext('alice').firestore();
    const reference = doc(alice, path('alice'));
    await assertSucceeds(setDoc(reference, snapshot()));
    const stored = await assertSucceeds(getDoc(reference));
    assert.equal(stored.data().revision, 1);
    const progress = createInitialState();
    progress.notes['recon-0'] = 'ملاحظة خاصة بحساب أليس';
    await assertSucceeds(setDoc(reference, snapshot(2, progress)));
    assert.equal((await getDoc(reference)).data().progress.notes['recon-0'], progress.notes['recon-0']);
    await assertFails(setDoc(reference, snapshot(2, progress)));
    await assertFails(setDoc(reference, snapshot(4, progress)));
  });

  test('two devices resume one owner without losing stages; matching email is not authorization',async()=>{
    const ownerId='suite-two-device-owner';
    const deviceA=environment.authenticatedContext(ownerId,{email:'shared@example.test'}).firestore();
    const deviceB=environment.authenticatedContext(ownerId,{email:'shared@example.test'}).firestore();
    const differentUid=environment.authenticatedContext('suite-other-owner',{email:'shared@example.test'}).firestore();
    const guest=environment.unauthenticatedContext().firestore();
    const aRef=doc(deviceA,path(ownerId)),bRef=doc(deviceB,path(ownerId));
    const first=progressFor(['recon-0']);
    await assertSucceeds(setDoc(aRef,snapshot(1,first)));
    const restored=(await assertSucceeds(getDoc(bRef))).data();
    assert.equal(restored.revision,1);
    assert.equal(restored.progress.completed['recon-0'],at);
    assert.equal(restored.progress.notes['recon-0'],first.notes['recon-0']);
    const second=structuredClone(restored.progress);
    second.checks['nmap-0']=[0,1,2];
    second.notes['nmap-0']='ملاحظة الجهاز الثاني';
    second.results['nmap-0']='نتيجة مختبر الجهاز الثاني';
    second.completed['nmap-0']=at;
    second.stageUpdatedAt['nmap-0']=at;
    second.lastActivity={trackId:'nmap',stageIndex:0,at};
    await assertSucceeds(setDoc(bRef,snapshot(2,second)));
    const latest=(await assertSucceeds(getDoc(aRef))).data();
    assert.equal(latest.revision,2);
    assert.equal(latest.progress.completed['recon-0'],at);
    assert.equal(latest.progress.completed['nmap-0'],at);
    assert.equal(latest.progress.notes['recon-0'],first.notes['recon-0']);
    assert.equal(latest.progress.notes['nmap-0'],'ملاحظة الجهاز الثاني');
    await assertFails(getDoc(doc(differentUid,path(ownerId))));
    await assertFails(setDoc(doc(differentUid,path(ownerId)),snapshot(3,second)));
    await assertFails(getDoc(doc(guest,path(ownerId))));
    await assertFails(setDoc(doc(guest,path(ownerId)),snapshot(3,second)));
    // Old devices cannot silently replay an already applied revision.
    await assertFails(setDoc(aRef,snapshot(2,second)));
    assert.equal((await getDoc(aRef)).data().revision,2);
  });

  test('another signed-in user cannot read, overwrite or delete the owner document', async () => {
    const alice = environment.authenticatedContext('alice').firestore();
    await setDoc(doc(alice, path('alice')), snapshot());
    const bob = environment.authenticatedContext('bob').firestore();
    const aliceFromBob = doc(bob, path('alice'));
    await assertFails(getDoc(aliceFromBob));
    await assertFails(setDoc(aliceFromBob, snapshot(2)));
    await assertFails(updateDoc(aliceFromBob, { revision: 2, updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(aliceFromBob));
    await assertSucceeds(setDoc(doc(bob, path('bob')), snapshot()));
  });

  test('all thirty published stages are owner-writable and each defensive stage can be resumed', async () => {
    const clientStageKeys = tracks.flatMap(track => track.stages.map((_, index) => `${track.id}-${index}`));
    assert.deepEqual([...clientStageKeys].sort(), [...allStageKeys].sort(), 'the client catalogue must match the reviewed thirty-stage contract');
    const alice = environment.authenticatedContext('alice').firestore();
    const bob = environment.authenticatedContext('bob').firestore();
    const reference = doc(alice, path('alice'));
    const progress = progressFor(allStageKeys);
    await assertSucceeds(setDoc(reference, snapshot(1, progress)));
    const stored = (await assertSucceeds(getDoc(reference))).data();
    for (const field of ['checks', 'notes', 'results', 'completed', 'stageUpdatedAt']) {
      assert.deepEqual(Object.keys(stored.progress[field]).sort(), [...allStageKeys].sort());
    }
    let revision = 2;
    for (const trackId of defensiveTracks) {
      for (const stageIndex of [0, 1, 2]) {
        progress.lastActivity = { trackId, stageIndex, at };
        await assertSucceeds(setDoc(reference, snapshot(revision++, progress)));
        assert.deepEqual((await getDoc(reference)).data().progress.lastActivity, progress.lastActivity);
      }
    }
    await assertFails(getDoc(doc(bob, path('alice'))));
    await assertFails(setDoc(doc(bob, path('alice')), snapshot(revision, progress)));
    await assertFails(setDoc(doc(alice, `blackboxUsers/alice/verifiedCybertrace/${CASE_IDS[0]}`), {
      caseId: CASE_IDS[0], bestScore: 70, verification: 'server',
    }));
  });

  test('an eighteen-stage cloud snapshot and backup migrate without replacing earned work', async () => {
    const alice = environment.authenticatedContext('alice').firestore();
    const reference = doc(alice, path('alice'));
    const legacy = progressFor(originalStageKeys);
    assert.equal(Object.keys(legacy.checks).length, 18);
    await assertSucceeds(setDoc(reference, snapshot(1, legacy)));

    // An old unversioned export gains empty checklists for new stages, but keeps
    // every existing completion, note, result and date exactly as exported.
    const expanded = parseBackup(JSON.stringify(legacy));
    assert.equal(Object.keys(expanded.checks).length, 30);
    for (const key of defensiveStageKeys) assert.deepEqual(expanded.checks[key], []);
    expanded.checks['headers-2'] = [0, 1, 2];
    expanded.notes['headers-2'] = 'ملاحظة مرحلة جديدة بجوار العمل السابق';
    expanded.results['headers-2'] = 'دليل جديد بعد استعادة النسخة القديمة';
    expanded.completed['headers-2'] = at;
    expanded.stageUpdatedAt['headers-2'] = at;
    expanded.lastActivity = { trackId: 'headers', stageIndex: 2, at };
    await assertSucceeds(setDoc(reference, snapshot(2, expanded)));
    const saved = (await assertSucceeds(getDoc(reference))).data();
    assert.equal(saved.revision, 2);
    for (const field of ['checks', 'notes', 'results', 'completed', 'stageUpdatedAt']) {
      for (const key of originalStageKeys) assert.deepEqual(saved.progress[field][key], legacy[field][key]);
    }
    assert.equal(Object.keys(saved.progress.completed).length, 19);
    assert.equal(saved.progress.results['headers-2'], expanded.results['headers-2']);
    for (const outsider of [environment.unauthenticatedContext().firestore(), environment.authenticatedContext('bob').firestore()]) {
      await assertFails(setDoc(doc(outsider, path('alice')), snapshot(3, expanded)));
    }
  });

  test('the expansion does not admit unknown stage IDs or invalid defensive resume positions', async () => {
    const alice = environment.authenticatedContext('alice').firestore();
    const reference = doc(alice, path('alice'));
    const progress = progressFor(allStageKeys);
    await assertSucceeds(setDoc(reference, snapshot(1, progress)));
    for (const trackId of defensiveTracks) {
      for (const field of ['checks', 'notes', 'results', 'completed', 'stageUpdatedAt']) {
        const invalid = structuredClone(progress);
        invalid[field][`${trackId}-3`] = field === 'checks' ? [] : at;
        await assertFails(setDoc(reference, snapshot(2, invalid)));
      }
      for (const stageIndex of [-1, 3, 0.5, '0']) {
        const invalid = { ...progress, lastActivity: { trackId, stageIndex, at } };
        await assertFails(setDoc(reference, snapshot(2, invalid)));
      }
    }
    for (const trackId of ['unknown', 'logs-shadow']) {
      await assertFails(setDoc(reference, snapshot(2, { ...progress, lastActivity: { trackId, stageIndex: 0, at } })));
    }
    await assertFails(setDoc(reference, snapshot(2, { ...progress, lastActivity: { trackId: 'logs', stageIndex: 0, at, extra: true } })));
  });

  test('collection listing and unrelated paths remain denied even for an owner', async () => {
    const alice = environment.authenticatedContext('alice').firestore();
    await setDoc(doc(alice, path('alice')), snapshot());
    await assertFails(getDocs(collection(alice, 'blackboxUsers')));
    await assertFails(getDocs(collection(alice, 'blackboxUsers/alice/state')));
    await assertFails(setDoc(doc(alice, 'blackboxUsers/alice/state/other'), snapshot()));
    await assertFails(setDoc(doc(alice, 'otherCollection/alice'), snapshot()));
    await assertFails(deleteDoc(doc(alice, path('alice'))));
  });

  test('wrong versions, unknown fields, client timestamps and invalid revisions are denied', async () => {
    const alice = environment.authenticatedContext('alice').firestore();
    const reference = doc(alice, path('alice'));
    for (const value of [
      { ...snapshot(), schemaVersion: 2 },
      { ...snapshot(), extra: true },
      { ...snapshot(), revision: 0 },
      { ...snapshot(), revision: 2 },
      { ...snapshot(), revision: 1.5 },
      { ...snapshot(), updatedAt: Timestamp.fromMillis(0) },
    ]) await assertFails(setDoc(reference, value));
  });

  test('invalid progress map shape, unknown stage keys and excessive logs are denied', async () => {
    const alice = environment.authenticatedContext('alice').firestore();
    const reference = doc(alice, path('alice'));
    const candidates = [];
    for (const field of ['checks', 'notes', 'results', 'completed', 'stageUpdatedAt']) {
      candidates.push({ ...createInitialState(), [field]: [] });
      candidates.push({ ...createInitialState(), [field]: { 'unknown-0': 'unexpected' } });
    }
    candidates.push({ ...createInitialState(), extra: true });
    candidates.push({ ...createInitialState(), devices: { kali: 'on', windows: 'on', target: 'on', network: 'public' } });
    candidates.push({ ...createInitialState(), logs: Array.from({ length: 101 }, () => ({ msg: 'x', at: '2026-11-09T00:00:00Z' })) });
    candidates.push({ ...createInitialState(), lastActivity: { trackId: 'recon', stageIndex: 9, at: '2026-11-09T00:00:00Z' } });
    for (const progress of candidates) await assertFails(setDoc(reference, snapshot(1, progress)));
  });

  test('an owner can create and list receipts for every case in the shared catalogue', async () => {
    const alice = environment.authenticatedContext('alice').firestore();
    for (const caseId of CASE_IDS) {
      const reference = doc(alice, receiptPath('alice', caseId));
      await assertSucceeds(setDoc(reference, receipt(caseId)));
      const saved = await assertSucceeds(getDoc(reference));
      assert.equal(saved.data().caseId, caseId);
      assert.equal(saved.data().source, 'cybertrace');
      assert(saved.data().firstSyncedAt instanceof Timestamp);
      assert(saved.data().updatedAt instanceof Timestamp);
    }
    const list = await assertSucceeds(getDocs(collection(alice, 'blackboxUsers/alice/cybertrace')));
    assert.deepEqual(list.docs.map(item => item.id).sort(), [...CASE_IDS].sort());
  });

  test('visitors and another UID cannot read, list or write receipt data', async () => {
    const alice = environment.authenticatedContext('alice').firestore();
    await setDoc(doc(alice, receiptPath('alice')), receipt());
    for (const viewer of [environment.unauthenticatedContext().firestore(), environment.authenticatedContext('bob').firestore()]) {
      const reference = doc(viewer, receiptPath('alice'));
      await assertFails(getDoc(reference));
      await assertFails(getDocs(collection(viewer, 'blackboxUsers/alice/cybertrace')));
      await assertFails(setDoc(reference, receipt(CASE_IDS[0], 50)));
      await assertFails(setDoc(doc(viewer, receiptPath('alice', CASE_IDS[1])), receipt(CASE_IDS[1])));
      await assertFails(updateDoc(reference, { bestScore: 70, updatedAt: serverTimestamp() }));
      await assertFails(deleteDoc(reference));
    }
    const bob = environment.authenticatedContext('bob').firestore();
    await assertSucceeds(setDoc(doc(bob, receiptPath('bob')), receipt()));
    await assertSucceeds(getDocs(collection(bob, 'blackboxUsers/bob/cybertrace')));
    await assertFails(getDocs(collectionGroup(alice, 'cybertrace')));
    await assertFails(getDocs(collection(alice, 'blackboxUsers')));
  });

  test('a receipt only accepts a strictly improved score and preserves its first sync time', async () => {
    const alice = environment.authenticatedContext('alice').firestore();
    const reference = doc(alice, receiptPath('alice'));
    await setDoc(reference, receipt(CASE_IDS[0], 20));
    const firstSyncedAt = (await getDoc(reference)).data().firstSyncedAt;
    await assertSucceeds(updateDoc(reference, { bestScore: 50, updatedAt: serverTimestamp() }));
    assert.equal((await getDoc(reference)).data().firstSyncedAt.toMillis(), firstSyncedAt.toMillis());
    for (const bestScore of [50, 20, 0]) {
      await assertFails(updateDoc(reference, { bestScore, updatedAt: serverTimestamp() }));
    }
    await assertFails(updateDoc(reference, { bestScore: 60, firstSyncedAt: Timestamp.fromMillis(0), updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(reference, { bestScore: 60, firstSyncedAt: serverTimestamp(), updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(reference, { bestScore: 70, updatedAt: serverTimestamp() }));
    assert.equal((await getDoc(reference)).data().bestScore, 70);
    await assertFails(deleteDoc(reference));
  });

  test('unknown cases, forged envelopes, unbounded scores and client timestamps are denied', async () => {
    const alice = environment.authenticatedContext('alice').firestore();
    const reference = doc(alice, receiptPath('alice'));
    const missingField = receipt();
    delete missingField.firstSyncedAt;
    const candidates = [
      { ...receipt(), schemaVersion: 2 },
      { ...receipt(), source: 'other-site' },
      { ...receipt(), caseId: CASE_IDS[1] },
      { ...receipt(), bestScore: -1 },
      { ...receipt(), bestScore: 71 },
      { ...receipt(), bestScore: 40.5 },
      { ...receipt(), bestScore: '70' },
      { ...receipt(), bestScore: Number.NaN },
      { ...receipt(), firstSyncedAt: Timestamp.fromMillis(0) },
      { ...receipt(), updatedAt: Timestamp.fromMillis(0) },
      { ...receipt(), unexpected: true },
      missingField,
    ];
    for (const value of candidates) await assertFails(setDoc(reference, value));
    await assertFails(setDoc(doc(alice, receiptPath('alice', 'INC-9999')), receipt('INC-9999')));
    await setDoc(reference, receipt());
    for (const value of [
      { source: 'other-site' }, { schemaVersion: 2 }, { caseId: CASE_IDS[1] },
      { bestScore: 71 }, { updatedAt: Timestamp.fromMillis(0) }, { unexpected: true },
    ]) await assertFails(updateDoc(reference, { bestScore: 50, updatedAt: serverTimestamp(), ...value }));
  });

  test('receipt credits cannot mutate or complete practical training progress', async () => {
    const alice = environment.authenticatedContext('alice').firestore();
    const practical = createInitialState();
    practical.notes['recon-0'] = 'العمل العملي مستقل عن تحقيقات CyberTrace';
    const reference = doc(alice, path('alice'));
    await setDoc(reference, snapshot(1, practical));
    await setDoc(doc(alice, receiptPath('alice')), receipt(CASE_IDS[0], 70));
    const afterCredit = (await getDoc(reference)).data();
    assert.equal(afterCredit.revision, 1);
    assert.deepEqual(afterCredit.progress, practical);
    const progress = { ...practical, notes: { ...practical.notes, 'recon-0': 'تعديل عملي بعد المزامنة' } };
    await assertSucceeds(setDoc(reference, snapshot(2, progress)));
    assert.equal((await getDoc(doc(alice, receiptPath('alice')))).data().bestScore, 70);
    await assertFails(setDoc(doc(alice, 'blackboxUsers/alice/integrations/cybertrace'), receipt()));
  });

  test('security finding: legacy client-reported score cannot forge verified proof or certificates', async () => {
    // Only the local Firestore emulator is accessed. This documents the boundary:
    // user-supplied legacy results are NOT a verified assessment.
    const alice = environment.authenticatedContext('legacy-auditor').firestore();
    const caseId = CASE_IDS[0];
    const legacy = doc(alice, receiptPath('legacy-auditor', caseId));
    await assertSucceeds(setDoc(legacy, receipt(caseId, 70)));
    assert.equal((await assertSucceeds(getDoc(legacy))).data().bestScore, 70);
    await assertFails(setDoc(doc(alice, `blackboxUsers/legacy-auditor/verifiedCybertrace/${caseId}`), {
      schemaVersion: 1, source: 'server-grading', caseId, bestScore: 70,
    }));
    await assertFails(setDoc(doc(alice, 'blackboxUsers/legacy-auditor/certificateAwards/fake'), {
      schemaVersion: 1, certificateId: 'ffffffffffffffffffffffffffffffff', status: 'active',
    }));
    await assertFails(setDoc(doc(alice, 'certificateRegistry/ffffffffffffffffffffffffffffffff'), {
      issuer: 'blackbox', source: 'user-supplied', status: 'active',
    }));
    const stranger = environment.authenticatedContext('different-user').firestore();
    await assertFails(setDoc(doc(stranger, receiptPath('legacy-auditor', caseId)), receipt(caseId, 70)));
  });

  test('verified results are readable only by their owner and never writable by client SDK', async () => {
    const verifiedPath = uid => `blackboxUsers/${uid}/verifiedCybertrace/${CASE_IDS[0]}`;
    const verified = { schemaVersion: 1, caseId: CASE_IDS[0], bestScore: 70, verification: 'server', evidenceDigest: 'example' };
    await environment.withSecurityRulesDisabled(async context => {
      await setDoc(doc(context.firestore(), verifiedPath('alice')), verified);
    });
    const alice = environment.authenticatedContext('alice').firestore();
    const bob = environment.authenticatedContext('bob').firestore();
    const guest = environment.unauthenticatedContext().firestore();
    const ownerDoc = doc(alice, verifiedPath('alice'));
    assert.deepEqual((await assertSucceeds(getDoc(ownerDoc))).data(), verified);
    await assertSucceeds(getDocs(collection(alice, 'blackboxUsers/alice/verifiedCybertrace')));
    for (const outsider of [bob, guest]) {
      await assertFails(getDoc(doc(outsider, verifiedPath('alice'))));
      await assertFails(getDocs(collection(outsider, 'blackboxUsers/alice/verifiedCybertrace')));
    }
    await assertFails(setDoc(ownerDoc, verified));
    await assertFails(updateDoc(ownerDoc, { bestScore: 10 }));
    await assertFails(deleteDoc(ownerDoc));
    await assertFails(setDoc(doc(alice, `blackboxUsers/alice/verifiedCybertrace/${CASE_IDS[1]}`), verified));
    await assertFails(setDoc(doc(bob, verifiedPath('bob')), verified));
  });

  test('SOC challenges, private rubrics and sessions are invisible; verified SOC receipt is owner-read-only', async () => {
    const shiftId = 'SOC-VERIFY-01';
    const sensitive = [
      `socVerifiedCatalog/${shiftId}`,
      `socVerifiedRubrics/${shiftId}`,
      'socVerifiedSessions/00000000-0000-0000-0000-000000000001',
      'socVerifiedQuotas/alice',
    ];
    const verifiedPath = uid => `blackboxUsers/${uid}/verifiedSocShifts/${shiftId}`;
    await environment.withSecurityRulesDisabled(async context => {
      const db = context.firestore();
      for (const entry of sensitive) await setDoc(doc(db,entry), { private: true, answerKey: 'server-only' });
      await setDoc(doc(db,verifiedPath('alice')), { schemaVersion:1, shiftId, source:'server-grading', bestScore:88 });
    });
    const alice=environment.authenticatedContext('alice').firestore();
    const bob=environment.authenticatedContext('bob').firestore();
    const guest=environment.unauthenticatedContext().firestore();
    for(const db of [alice,bob,guest]){
      for(const entry of sensitive){
        await assertFails(getDoc(doc(db,entry)));
        await assertFails(setDoc(doc(db,entry), { private:false }));
        await assertFails(updateDoc(doc(db,entry), { answerKey:'tampered' }));
        await assertFails(deleteDoc(doc(db,entry)));
      }
    }
    const result=doc(alice,verifiedPath('alice'));
    assert.equal((await assertSucceeds(getDoc(result))).data().bestScore,88);
    await assertSucceeds(getDocs(collection(alice,'blackboxUsers/alice/verifiedSocShifts')));
    await assertFails(getDoc(doc(bob,verifiedPath('alice'))));
    await assertFails(getDoc(doc(guest,verifiedPath('alice'))));
    await assertFails(getDocs(collection(bob,'blackboxUsers/alice/verifiedSocShifts')));
    await assertFails(setDoc(result,{source:'client',bestScore:100}));
    await assertFails(updateDoc(result,{bestScore:100}));
    await assertFails(deleteDoc(result));
    await assertFails(setDoc(doc(bob,verifiedPath('bob')),{bestScore:100}));
  });


  test('certificate registry is unreadable and immutable by guests and all account holders', async () => {
    const id = '0123456789abcdef0123456789abcdef';
    const path = `certificateRegistry/${id}`;
    await environment.withSecurityRulesDisabled(async context => {
      await setDoc(doc(context.firestore(), path), {
        schemaVersion: 1, issuer: 'blackbox', groupTitle: 'الشبكات والاستطلاع',
        groupId: 'network-foundations', status: 'active', proofType: 'server-assessment',
        issuerAuthority: 'trusted-backend', issuedAt: Timestamp.now(), uid: 'alice',
      });
    });
    for (const database of [
      environment.unauthenticatedContext().firestore(),
      environment.authenticatedContext('alice').firestore(),
      environment.authenticatedContext('bob').firestore(),
    ]) {
      const reference = doc(database, path);
      await assertFails(getDoc(reference));
      await assertFails(getDocs(collection(database, 'certificateRegistry')));
      await assertFails(setDoc(reference, { status: 'active' }));
      await assertFails(updateDoc(reference, { status: 'revoked' }));
      await assertFails(deleteDoc(reference));
      await assertFails(setDoc(doc(database, 'certificateRegistry/ffffffffffffffffffffffffffffffff'), {
        proofType: 'server-assessment', issuerAuthority: 'trusted-backend',
      }));
    }
  });

  test('certificate policy, award pointers and revocation audit never accept client forgery', async () => {
    const aid='cybertrace_email_v1',cid='0123456789abcdef0123456789abcdef';
    const awardPath='blackboxUsers/alice/certificateAwards/'+aid;
    const policyPath='certificatePolicies/'+aid;
    const auditPath='certificateRevocationAudit/'+cid;
    await environment.withSecurityRulesDisabled(async context=>{
      const admin=context.firestore();
      await setDoc(doc(admin,awardPath),{schemaVersion:1,certificateId:cid,status:'active',uid:'alice'});
      await setDoc(doc(admin,policyPath),{enabled:true,reviewed:true,minimumScore:70});
      await setDoc(doc(admin,auditPath),{schemaVersion:1,actor:'admin'});
    });
    const alice=environment.authenticatedContext('alice').firestore();
    const bob=environment.authenticatedContext('bob').firestore();
    const guest=environment.unauthenticatedContext().firestore();
    assert.equal((await assertSucceeds(getDoc(doc(alice,awardPath)))).data().certificateId,cid);
    await assertSucceeds(getDocs(collection(alice,'blackboxUsers/alice/certificateAwards')));
    for (const db of [bob,guest]){
      await assertFails(getDoc(doc(db,awardPath)));
      await assertFails(getDocs(collection(db,'blackboxUsers/alice/certificateAwards')));
    }
    for (const db of [alice,bob,guest]){
      for(const path of [policyPath,auditPath]){
        const ref=doc(db,path);
        await assertFails(getDoc(ref));
        await assertFails(setDoc(ref,{enabled:true}));
        await assertFails(updateDoc(ref,{enabled:false}));
        await assertFails(deleteDoc(ref));
      }
      const ownerAward=doc(db,awardPath);
      await assertFails(setDoc(ownerAward,{status:'active'}));
      await assertFails(updateDoc(ownerAward,{status:'revoked'}));
      await assertFails(deleteDoc(ownerAward));
      await assertFails(setDoc(doc(db,'blackboxUsers/alice/certificateAwards/cybertrace_web_v1'),{
        certificateId:'ffffffffffffffffffffffffffffffff',status:'active',
      }));
    }
  });

  test('identity claims and paid memberships reject all client writes including admin claims', async () => {
    const link = 'blackboxUsers/alice/identityLinks/cybertrace';
    const privatePaths = ['cybertraceIdentityClaims/test-claim', 'suiteMemberships/alice'];
    await environment.withSecurityRulesDisabled(async context => {
      for (const p of [link, ...privatePaths]) await setDoc(doc(context.firestore(), p), { uid: 'alice', active: true });
    });
    const owner = environment.authenticatedContext('alice').firestore();
    await assertSucceeds(getDoc(doc(owner, link)));
    for (const db of [owner, environment.authenticatedContext('bob').firestore(), environment.authenticatedContext('alice', { admin: true }).firestore(), environment.unauthenticatedContext().firestore()]) {
      for (const p of [link, ...privatePaths]) {
        const ref = doc(db, p);
        await assertFails(setDoc(ref, { uid: 'bob', active: true }));
        await assertFails(updateDoc(ref, { active: false }));
        await assertFails(deleteDoc(ref));
      }
      for (const p of privatePaths) await assertFails(getDoc(doc(db, p)));
      await assertFails(setDoc(doc(db, 'suiteMemberships/bob'), { active: true }));
      await assertFails(setDoc(doc(db, 'cybertraceIdentityClaims/new-claim'), { uid: 'bob' }));
    }
    await assertFails(getDoc(doc(environment.authenticatedContext('bob').firestore(), link)));
    await assertFails(getDocs(collection(owner, 'blackboxUsers/alice/identityLinks')));
  });

  test('Purple assessment rubrics, sessions and quotas are server-only; receipts are owner read-only',async()=>{
    const uid='purple-owner',id='PT-001-practical';
    const paths=['purpleAssessmentCatalog/'+id,'purpleAssessmentRubrics/'+id,'purpleAssessmentSessions/test-session','purpleAssessmentQuotas/'+uid];
    const result='blackboxUsers/'+uid+'/verifiedPurpleAssessments/'+id;
    await environment.withSecurityRulesDisabled(async context=>{
      const db=context.firestore();
      for(const path of paths)await setDoc(doc(db,path),{fixture:true});
      await setDoc(doc(db,result),{assessmentId:id,bestScore:20,maxScore:30});
    });
    const owner=environment.authenticatedContext(uid).firestore();
    const other=environment.authenticatedContext('purple-other').firestore();
    const guest=environment.unauthenticatedContext().firestore();
    for(const db of [owner,other,guest]){
      for(const path of paths){
        await assertFails(getDoc(doc(db,path)));
        await assertFails(setDoc(doc(db,path),{fixture:false}));
        await assertFails(deleteDoc(doc(db,path)));
      }
      await assertFails(setDoc(doc(db,result),{assessmentId:id,bestScore:30}));
      await assertFails(updateDoc(doc(db,result),{bestScore:30}));
      await assertFails(deleteDoc(doc(db,result)));
      await assertFails(getDocs(collection(db,'blackboxUsers/'+uid+'/verifiedPurpleAssessments')));
    }
    assert.equal((await assertSucceeds(getDoc(doc(owner,result)))).data().bestScore,20);
    for(const db of [other,guest])await assertFails(getDoc(doc(db,result)));
    await assertFails(getDoc(doc(owner,'blackboxUsers/'+uid+'/verifiedPurpleAssessments/unknown')));
  });

  test('assistant quota counters are inaccessible to every browser including admin claims',async()=>{
    const path='assistantQuotaV1/blackbox_2098-01-01_site';
    await environment.withSecurityRulesDisabled(async c=>setDoc(doc(c.firestore(),path),{day:'2098-01-01',count:4}));
    for(const db of [environment.authenticatedContext('alice').firestore(),environment.authenticatedContext('alice',{admin:true}).firestore(),environment.unauthenticatedContext().firestore()]){
      const ref=doc(db,path);await assertFails(getDoc(ref));await assertFails(getDocs(collection(db,'assistantQuotaV1')));await assertFails(setDoc(ref,{count:0}));await assertFails(updateDoc(ref,{count:0}));await assertFails(deleteDoc(ref));await assertFails(setDoc(doc(db,'assistantQuotaV1/forged'),{count:0}));
    }
  });

  test('all institutional provisioning and receipts are server-only even for members and client admin claims',async()=>{
    const paths=['institutionalPilotCenters/center','institutionalPilotCenters/center/members/alice','institutionalPilotAssignments/blackbox-test','institutionalAttemptReceipts/blackbox-test'];
    await environment.withSecurityRulesDisabled(async ctx=>{
      for(const path of paths)await setDoc(doc(ctx.firestore(),path),{active:true,studentUid:'alice',score:70});
    });
    for(const context of [environment.authenticatedContext('alice'),environment.authenticatedContext('bob'),environment.authenticatedContext('admin',{admin:true}),environment.unauthenticatedContext()]){
      const db=context.firestore();
      for(const path of paths){
        const ref=doc(db,path),parent=path.slice(0,path.lastIndexOf('/'));
        await assertFails(getDoc(ref));await assertFails(getDocs(collection(db,parent)));
        await assertFails(setDoc(ref,{score:100}));await assertFails(updateDoc(ref,{score:100}));await assertFails(deleteDoc(ref));
        await assertFails(setDoc(doc(db,parent+'/forged'),{score:100}));
      }
    }
  });

}
