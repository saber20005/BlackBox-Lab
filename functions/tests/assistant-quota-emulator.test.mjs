import test, {before,after} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createAssistantQuota} from '../assistant-quota.mjs';
if(!process.env.FIRESTORE_EMULATOR_HOST){test('assistant quota requires local emulator',{skip:true},()=>{});}else{
 const host=process.env.FIRESTORE_EMULATOR_HOST.split(':')[0];
 assert(['127.0.0.1','localhost','::1'].includes(host),'production forbidden');
 const root=process.env.BLACKBOX_FIREBASE_TEST_DEPS;assert(root);
 const require=createRequire(root+'/package.json');
 const {initializeApp,deleteApp}=require('firebase-admin/app');
 const {getFirestore}=require('firebase-admin/firestore');
 let app,db;
 before(()=>{app=initializeApp({projectId:'demo-blackbox-account-tests'},'assistant-quota-tests');db=getFirestore(app);});
 after(async()=>{if(app)await deleteApp(app);});
 test('real Firestore transaction cannot exceed user or site daily cap under concurrency',async()=>{
  // The rules suite seeds 2098-01-01 in this same emulator project.
  // Keep the concurrency fixture on a separate UTC day and require an empty start.
  const time=Date.UTC(2098,0,2),site='blackbox';
  const day=new Date(time).toISOString().slice(0,10);
  const globalRef=db.doc(`assistantQuotaV1/${site}_${day}_site`);
  assert.equal((await globalRef.get()).exists,false,'quota fixture must start empty');
  const reserve=createAssistantQuota({db,site,perUserDaily:2,siteDaily:4,now:()=>time});
  const attempt=uid=>reserve({uid,site});
  const settled=await Promise.allSettled(Array.from({length:8},()=>attempt('test-a')));
  let a=settled.filter(x=>x.status==='fulfilled'&&x.value===true).length;
  assert(a<=2);while(a<2){assert.equal(await attempt('test-a'),true);a++;}
  assert.equal(await attempt('test-a'),false);
  const other=await Promise.allSettled(['test-b','test-c','test-d','test-e','test-f'].map(attempt));
  let n=other.filter(x=>x.status==='fulfilled'&&x.value===true).length;
  assert(n<=2);while(n<2){assert.equal(await attempt('fill-'+n),true);n++;}
  assert.equal(await attempt('test-z'),false);
  const global=(await globalRef.get()).data();
  assert.deepEqual(global,{day,count:4});
 });
}
