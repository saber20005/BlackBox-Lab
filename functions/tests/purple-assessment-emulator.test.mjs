import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {beginPurpleAssessment,submitPurpleAssessment,PURPLE_TTL_MS} from '../purple-assessment-service.js';
if(!process.env.FIRESTORE_EMULATOR_HOST){
 test('Purple grading integration requires local Firestore emulator',{skip:true},()=>{});
}else{
 assert.match(process.env.FIRESTORE_EMULATOR_HOST,/^(127\.0\.0\.1|localhost):\d+$/);
 const root=process.env.BLACKBOX_FIREBASE_TEST_DEPS;assert(root);
 const require=createRequire(root+'/package.json');
 const {initializeApp,deleteApp}=require('firebase-admin/app');
 const {getFirestore,FieldValue}=require('firebase-admin/firestore');
 let app,db;
 const id='PT-002-practical';
 const meta={schemaVersion:1,assessmentId:id,version:1,enabled:true,reviewed:true};
 const catalog={...meta,scenario:'Synthetic emulator-only scenario for atomic transaction tests.',tasks:['alpha','beta','gamma'].map(id=>({id,prompt:'Enter fixture answer for '+id}))};
 const rubric={...meta,answers:{alpha:['one'],beta:['two'],gamma:['three']}};
 const responses=n=>catalog.tasks.map((task,i)=>({taskId:task.id,answer:i<n?rubric.answers[task.id][0]:'incorrect'}));
 before(async()=>{
  app=initializeApp({projectId:'demo-blackbox-account-tests'},'purple-real-emulator');
  db=getFirestore(app);
 });
 // The shared rules suite clears the emulator between tests. Seed inside each
 // test after its hooks, rather than before the entire combined test run.
 async function seedAssessment(){
  const batch=db.batch();
  batch.set(db.doc('purpleAssessmentCatalog/'+id),catalog);
  batch.set(db.doc('purpleAssessmentRubrics/'+id),rubric);
  await batch.commit();
 }
 after(async()=>{if(app)await deleteApp(app);});
 const begin=uid=>beginPurpleAssessment(db,FieldValue,{uid,assessmentId:id});
 const submit=(uid,s,n,now=Date.now)=>submitPurpleAssessment(db,FieldValue,{uid,assessmentId:id,sessionId:s.sessionId,responses:responses(n)},now);
 test('actual Firestore transactions reject replay and concurrent distinct sessions never double credit',async()=>{
  await seedAssessment();
  const uid='purple-real-'+Date.now();
  const a=await begin(uid),b=await begin(uid),c=await begin(uid);
  assert(!JSON.stringify(a).includes('"answers"'));
  await assert.rejects(submit(uid+'-other',a,3),/invalid-session/);
  const pair=await Promise.allSettled([submit(uid,a,1),submit(uid,a,1)]);
  assert.equal(pair.filter(x=>x.status==='fulfilled').length,1);
  assert.equal(pair.find(x=>x.status==='fulfilled').value.earnedVerifiedPoints,10);
  const second=await Promise.all([submit(uid,b,3),submit(uid,c,2)]);
  assert.equal(second.reduce((sum,x)=>sum+x.earnedVerifiedPoints,0),20);
  const saved=(await db.doc('blackboxUsers/'+uid+'/verifiedPurpleAssessments/'+id).get()).data();
  assert.equal(saved.bestScore,30);
  assert.equal((await db.doc('blackboxUsers/'+uid+'/state/progress').get()).exists,false);
  const d=await begin(uid);
  await assert.rejects(submit(uid,d,3,()=>d.expiresAtMs+PURPLE_TTL_MS),/invalid-session/);
 });
 test('parallel starts respect global account quota across concurrent sessions',async()=>{
  await seedAssessment();
  const uid='purple-quota-'+Date.now();
  const results=await Promise.allSettled(Array.from({length:8},()=>begin(uid)));
  let count=results.filter(x=>x.status==='fulfilled').length;
  assert(count>0&&count<=5);
  while(count<5){await begin(uid);count++;}
  await assert.rejects(begin(uid),/purple-quota-exceeded/);
  assert.equal((await db.doc('purpleAssessmentQuotas/'+uid).get()).data().count,5);
 });
}
