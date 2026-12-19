import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const project = 'demo-blackbox-account-tests';
const endpoint = process.env.FUNCTIONS_EMULATOR_HOST;
if (!endpoint) {
  test('Callable integration requires Functions emulator', { skip: true }, () => {});
} else {
  const base = `http://${endpoint}/${project}/us-central1`;
  for (const fn of ['startGradingSession', 'submitGradingAnswer', 'startVerifiedSocShift', 'submitVerifiedSocShift', 'beginVerifiedPurpleAssessment', 'submitVerifiedPurpleAssessment', 'getAdminAuthMetrics', 'getSuitePremiumSoc', 'beginSuitePremiumSoc', 'submitSuitePremiumSoc', 'getAdminBusinessMetrics', 'getAdminTrainingOverview', 'institutionalPilotAttempt']) {
    test(`${fn} rejects requests without Firebase Auth`, async () => {
      const response = await fetch(`${base}/${fn}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: { caseId: 'INC-0001', answer: 'correct' } })
      });
      assert.notEqual(response.status, 200, 'anonymous request must never succeed');
      assert.ok([401, 403].includes(response.status), `expected authentication rejection, got ${response.status}`);
    });
  }
  test('forged bearer token cannot authenticate a callable', async () => {
    const response = await fetch(`${base}/startGradingSession`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer forged.invalid.token' },
      body: JSON.stringify({ data: { caseId: 'INC-0001' } })
    });
    assert.ok([401, 403].includes(response.status), `forged token accepted or unexpected status: ${response.status}`);
  });

  test('authenticated user without App Check is rejected before challenge validation', async () => {
    const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
    assert.ok(authHost, 'Auth emulator host required');
    const signup = await fetch(`http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ returnSecureToken: true })
    });
    assert.equal(signup.status, 200);
    const { idToken } = await signup.json();
    assert.ok(idToken);
    // Exercise both callable handlers with a real Auth-emulator identity but no App Check.
    for (const fn of ['startGradingSession', 'submitGradingAnswer', 'startVerifiedSocShift', 'submitVerifiedSocShift', 'beginVerifiedPurpleAssessment', 'submitVerifiedPurpleAssessment', 'getAdminAuthMetrics', 'getSuitePremiumSoc', 'beginSuitePremiumSoc', 'submitSuitePremiumSoc', 'getAdminBusinessMetrics', 'getAdminTrainingOverview', 'institutionalPilotAttempt']) {
      const response = await fetch(`${base}/${fn}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({ data: { caseId: 'INC-0001', answer: 'correct' } })
      });
      assert.equal(response.status, 401, `missing App Check must block ${fn}`);
    }
    for (const caseId of ['INC-1', 'INC-9999']) {
      const response = await fetch(`${base}/startGradingSession`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({ data: { caseId } })
      });
      assert.equal(response.status, 401, `missing App Check must be rejected for ${caseId}`);
      assert.notEqual(response.status, 200);
    }
  });

  test('SOC grading callables reject missing App Check even if authenticated', async () => {
    const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
    const signup = await fetch(`http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({returnSecureToken:true})
    });
    assert.equal(signup.status,200);
    const {idToken} = await signup.json();
    for (const name of ['startVerifiedSocShift','submitVerifiedSocShift']) {
      const response=await fetch(`${base}/${name}`, {
        method:'POST',headers:{ 'Content-Type':'application/json',Authorization:`Bearer ${idToken}` },
        body:JSON.stringify({data:{shiftId:'SOC-VERIFY-01'}}),
      });
      assert.equal(response.status,401,`unattested SOC access must fail: ${name}`);
    }
  });

  test('emulator Auth and App Check headers complete a grading round trip', async () => {
    const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
    assert.ok(authHost);
    const signup = await fetch(`http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ returnSecureToken: true })
    });
    assert.equal(signup.status, 200);
    const { idToken, localId } = await signup.json();
    assert.ok(idToken && localId);
    // Emulator-only synthetic token; NOT a valid production App Check attestation.
    const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
    const appCheckToken = [encode({ alg: 'none', typ: 'JWT' }), encode({
      aud: ['projects/demo-blackbox-account-tests'], iss: 'https://firebaseappcheck.googleapis.com/demo-blackbox-account-tests',
      sub: 'demo-blackbox-app', app_id: 'demo-blackbox-app', exp: Math.floor(Date.now() / 1000) + 3600
    }), 'emulator-signature'].join('.');
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
      'X-Firebase-AppCheck': appCheckToken
    };
    const caseId = 'INC-0458';
    const require = createRequire(new URL('../package.json', import.meta.url));
    const { initializeApp, deleteApp } = require('firebase-admin/app');
    const { getFirestore } = require('firebase-admin/firestore');
    const adminApp = initializeApp({ projectId: project }, `callable-positive-${Date.now()}`);
    try {
      await getFirestore(adminApp).doc(`gradingRubrics/${caseId}`).set({ enabled: true, version: 1, acceptedAnswers: ['correct'], maxScore: 70 });
    } finally { await deleteApp(adminApp); }
    const start = await fetch(`${base}/startGradingSession`, {
      method: 'POST', headers, body: JSON.stringify({ data: { caseId } })
    });
    // If the emulator rejects the synthetic token, fail visibly rather than silently skipping.
    assert.equal(start.status, 200, `start callable rejected emulator token: ${start.status} ${start.status === 200 ? '' : await start.text()}`);
    const started = (await start.json()).result;
    assert.ok(started?.sessionId);
    const submit = async answer => fetch(`${base}/submitGradingAnswer`, {
      method: 'POST', headers, body: JSON.stringify({ data: { caseId, sessionId: started.sessionId, answer } })
    });
    const response = await submit('correct');
    assert.equal(response.status, 200, `submit callable failed: ${response.status} ${response.status === 200 ? '' : await response.text()}`);
    assert.equal((await response.json()).result?.score, 70);
    const replay = await submit('correct');
    assert.notEqual(replay.status, 200, 'replayed session must fail');
  });


  test('admin metrics rejects forged bearer and unattested requests', async () => {
    for (const authorization of [undefined, 'Bearer forged.invalid.token']) {
      const headers = {'Content-Type':'application/json'};
      if (authorization) headers.Authorization=authorization;
      const response=await fetch(base+'/getAdminAuthMetrics',{method:'POST',headers,body:JSON.stringify({data:{}})});
      assert.ok([401,403].includes(response.status), 'invalid identity must be rejected: '+response.status);
    }
  });
  test('Purple callable accepts only authenticated attested submissions and persists one best score',async()=>{
    assert.equal(process.env.PURPLE_VERIFIED_ENABLED,'true','test flag is required only for demo emulator');
    assert.match(endpoint,/^(127\.0\.0\.1|localhost):\d+$/);
    assert.match(process.env.FIRESTORE_EMULATOR_HOST??'',/^(127\.0\.0\.1|localhost):\d+$/);
    const signup=await fetch('http://'+process.env.FIREBASE_AUTH_EMULATOR_HOST+'/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({returnSecureToken:true})});
    assert.equal(signup.status,200);
    const {idToken,localId}=await signup.json();
    const encode=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
    const token=[encode({alg:'none',typ:'JWT'}),encode({aud:['projects/demo-blackbox-account-tests'],iss:'https://firebaseappcheck.googleapis.com/demo-blackbox-account-tests',sub:'demo-blackbox-app',app_id:'demo-blackbox-app',exp:Math.floor(Date.now()/1000)+3600}),'emulator-signature'].join('.');
    const headers={'Content-Type':'application/json',Authorization:'Bearer '+idToken,'X-Firebase-AppCheck':token};
    const id='PT-001-practical',meta={schemaVersion:1,assessmentId:id,version:1,enabled:true,reviewed:true};
    const require=createRequire(new URL('../package.json',import.meta.url));
    const {initializeApp,deleteApp}=require('firebase-admin/app');
    const {getFirestore}=require('firebase-admin/firestore');
    const app=initializeApp({projectId:project},'purple-callable-'+Date.now());
    const db=getFirestore(app);
    const call=(name,data)=>fetch(base+'/'+name,{method:'POST',headers,body:JSON.stringify({data})});
    try{
      await db.doc('purpleAssessmentCatalog/'+id).set({...meta,scenario:'Synthetic integration-only scenario for the callable test.',tasks:['alpha','beta','gamma'].map(id=>({id,prompt:'Enter synthetic value for '+id}))});
      await db.doc('purpleAssessmentRubrics/'+id).set({...meta,answers:{alpha:['one'],beta:['two'],gamma:['three']}});
      const invalid=await call('beginVerifiedPurpleAssessment',{assessmentId:id,uid:localId});
      assert.equal(invalid.status,400);
      const started=await call('beginVerifiedPurpleAssessment',{assessmentId:id});
      assert.equal(started.status,200,started.status===200?'':await started.text());
      const session=(await started.json()).result;
      assert.equal(session.challenge.tasks.length,3);
      assert(!JSON.stringify(session).includes('"answers"'));
      const payload={assessmentId:id,sessionId:session.sessionId,responses:['alpha','beta','gamma'].map((taskId,i)=>({taskId,answer:['one','two','three'][i]}))};
      const forged=await call('submitVerifiedPurpleAssessment',{...payload,score:30});
      assert.equal(forged.status,400);
      const response=await call('submitVerifiedPurpleAssessment',payload);
      assert.equal(response.status,200,response.status===200?'':await response.text());
      const result=(await response.json()).result;
      assert.equal(result.score,30);assert.equal(result.earnedVerifiedPoints,30);assert.equal(result.credentialEligible,false);
      const replay=await call('submitVerifiedPurpleAssessment',payload);
      assert.notEqual(replay.status,200);
      assert.equal((await db.doc('blackboxUsers/'+localId+'/verifiedPurpleAssessments/'+id).get()).data().bestScore,30);
    }finally{await deleteApp(app);}
  });

  test('institutional callable stays disabled even for an authenticated emulator user with synthetic App Check',async()=>{
    assert.notEqual(process.env.INSTITUTIONAL_PILOT_ENABLED,'true');
    assert.match(endpoint,/^(127\\.0\\.0\\.1|localhost):\\d+$/);
    assert.match(process.env.FIREBASE_AUTH_EMULATOR_HOST??'',/^(127\\.0\\.0\\.1|localhost):\\d+$/);
    const signup=await fetch('http://'+process.env.FIREBASE_AUTH_EMULATOR_HOST+'/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({returnSecureToken:true})});
    assert.equal(signup.status,200);const {idToken}=await signup.json();assert.ok(idToken);
    const encode=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
    const token=[encode({alg:'none',typ:'JWT'}),encode({aud:['projects/'+project],iss:'https://firebaseappcheck.googleapis.com/'+project,sub:'demo-blackbox-app',app_id:'demo-blackbox-app',exp:Math.floor(Date.now()/1000)+3600}),'emulator-signature'].join('.');
    const response=await fetch(base+'/institutionalPilotAttempt',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+idToken,'X-Firebase-AppCheck':token},body:JSON.stringify({data:{action:'start',attemptId:'disabled-test'}})});
    assert.equal(response.status,400);
    const body=await response.json();assert.equal(body.error?.status,'FAILED_PRECONDITION');
    assert.match(body.error?.message??'',/not enabled/);
  });

}
