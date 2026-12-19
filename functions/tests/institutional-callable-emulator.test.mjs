import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';

// Endpoint boundary with real Auth + Firestore emulators. Synthetic App Check
// tokens are accepted by the Functions emulator only, never live attestation.
const enabled=process.env.INSTITUTIONAL_PILOT_ENABLED==='true';
if(!enabled){
 test('Opt-in institutional callable requires a dedicated demo emulator',{skip:true},()=>{});
}else{
 const project='demo-blackbox-account-tests';
 assert.equal(process.env.GCLOUD_PROJECT,project);
 for(const key of ['FUNCTIONS_EMULATOR_HOST','FIREBASE_AUTH_EMULATOR_HOST','FIRESTORE_EMULATOR_HOST'])assert.match(process.env[key]??'',/^(127\.0\.0\.1|localhost):\d+$/);
 const endpoint='http://'+process.env.FUNCTIONS_EMULATOR_HOST+'/'+project+'/us-central1/institutionalPilotAttempt';
 const authEndpoint='http://'+process.env.FIREBASE_AUTH_EMULATOR_HOST+'/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key';
 const encode=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
 const appCheck=[encode({alg:'none',typ:'JWT'}),encode({aud:['projects/'+project],iss:'https://firebaseappcheck.googleapis.com/'+project,sub:'demo-blackbox-app',app_id:'demo-blackbox-app',exp:Math.floor(Date.now()/1000)+3600}),'emulator-signature'].join('.');
 const require=createRequire(new URL('../package.json',import.meta.url));
 const {initializeApp,deleteApp}=require('firebase-admin/app');
 const {getFirestore}=require('firebase-admin/firestore');
 const call=async(data,user,attested=true)=>{
  const headers={'Content-Type':'application/json'};
  if(user)headers.Authorization='Bearer '+user.idToken;
  if(attested)headers['X-Firebase-AppCheck']=appCheck;
  const res=await fetch(endpoint,{method:'POST',headers,body:JSON.stringify({data})});
  return {status:res.status,body:await res.json()};
 };
 const signup=async()=>{
  const res=await fetch(authEndpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({returnSecureToken:true})});
  assert.equal(res.status,200);const user=await res.json();assert.ok(user.idToken&&user.localId);return user;
 };
 const ok=async(...args)=>{const res=await call(...args);assert.equal(res.status,200,JSON.stringify(res.body));assert.ok(res.body.result);return res.body.result;};
 const deny=async(status,...args)=>{const res=await call(...args);assert.equal(res.status,status,JSON.stringify(res.body));};
 test('enabled demo callable authenticates students and reviewer, rejects wrong actors and wrong-project CyberTrace token',async()=>{
  const [student,other,reviewer,foreign]=await Promise.all([signup(),signup(),signup(),signup()]);
  const tag=randomUUID(),id='callable-'+tag,center='center-'+tag,now=Date.now(),payload=action=>({action,attemptId:id});
  const app=initializeApp({projectId:project},'institutional-callable-'+tag),db=getFirestore(app);
  const report='Synthetic callable test: observed log evidence, uncertainty and justified defensive follow-up.';
  try{
   const batch=db.batch();
   batch.set(db.doc('institutionalPilotAssignments/'+id),{schemaVersion:1,enabled:true,centerId:center,cohortId:'g1',studentUid:student.localId,scenario:'auth',minutes:30,availableUntilMs:now+3600000});
   for(const [user,role] of [[student,'student'],[other,'student'],[reviewer,'instructor']])batch.set(db.doc('institutionalPilotCenters/'+center+'/members/'+user.localId),{active:true,role,cohortIds:['g1']});
   batch.set(db.doc('institutionalPilotCenters/other-'+tag+'/members/'+foreign.localId),{active:true,role:'admin',cohortIds:[]});await batch.commit();
   await deny(401,payload('read'),null);
   await deny(401,payload('read'),student,false);
   await deny(401,payload('read'),{idToken:'forged.invalid.token'});
   await deny(403,payload('read'),other);
   await deny(403,payload('read'),foreign);
   await deny(403,payload('start'),reviewer);
   const start=await ok(payload('start'),student);
   assert.equal(start.state,'started');assert.equal(start.role,'student');
   const first=await ok({...payload('blackbox'),report,consent:true},student);
   assert.equal(first.state,'blackbox_submitted');assert.equal(first.blackbox.executionVerified,false);
   assert.deepEqual(await ok({...payload('blackbox'),report,consent:true},student),first);
   await deny(400,{...payload('blackbox'),report:report+' changed',consent:true},student);
   await deny(400,{...payload('blackbox'),report,consent:false},student);
   const view=await ok(payload('read'),reviewer);
   assert.equal(view.role,'reviewer');assert.equal(view.blackbox.report,report);
   await deny(400,{...payload('review'),score:90,feedback:'Cannot grade a partial submission.'},reviewer);
   await deny(401,{...payload('cybertrace'),report,consent:true,cybertraceIdToken:student.idToken},student);
   assert.equal((await db.doc('institutionalAttemptReceipts/'+id).get()).data().cybertrace,null);
   await db.doc('institutionalPilotCenters/'+center+'/members/'+student.localId).update({active:false});
   await deny(403,payload('read'),student);await deny(403,payload('read'),reviewer);
  }finally{await deleteApp(app);}
 });
}
