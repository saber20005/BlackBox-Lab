import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {bindingKey,reconcileTrustedSnapshot} from '../suite-billing-lifecycle.js';
import {validTrustedSuiteMembership,membershipForClient,SUITE_RELEASE} from '../suite-membership.js';

if(!process.env.FIRESTORE_EMULATOR_HOST){
 test('Suite billing integration requires local Firestore emulator',{skip:true},()=>{});
}else{
 assert.match(process.env.FIRESTORE_EMULATOR_HOST,/^(127\.0\.0\.1|localhost):\d+$/);
 const root=process.env.BLACKBOX_FIREBASE_TEST_DEPS;assert(root);
 const require=createRequire(root+'/package.json');
 const {initializeApp,deleteApp}=require('firebase-admin/app');
 const {getFirestore}=require('firebase-admin/firestore');
 const {initializeTestEnvironment,assertFails}=require('@firebase/rules-unit-testing');
 const {doc,collection,getDoc,getDocs,setDoc,updateDoc,deleteDoc}=require('firebase/firestore');
 const projectId='demo-blackbox-account-tests';
 const now=Date.parse('2026-12-04T12:00:00Z');
 let app,db,env;
 before(async()=>{
  app=initializeApp({projectId},'suite-billing-real-emulator');
  db=getFirestore(app);
  const [host,port]=process.env.FIRESTORE_EMULATOR_HOST.split(':');
  env=await initializeTestEnvironment({projectId,firestore:{host,port:Number(port)}});
 });
 after(async()=>{try{if(env)await env.cleanup();}finally{if(app)await deleteApp(app);}});
 async function seed(){
  const uid='suite-'+randomUUID(), other='suite-'+randomUUID();
  const snapshot={provider:'test-provider',subscriptionId:'sub-'+randomUUID(),revision:1,status:'active',expiresAtMs:now+30*86400000,cancelAtPeriodEnd:false};
  const key=bindingKey(snapshot.provider,snapshot.subscriptionId);
  const binding=db.doc('suiteBillingBindings/'+key),owner=db.doc('suiteBillingOwners/'+uid),member=db.doc('suiteMemberships/'+uid);
  const batch=db.batch();batch.set(binding,{uid});batch.set(owner,{bindingKey:key});await batch.commit();
  return {uid,other,snapshot,key,binding,owner,member,apply:patch=>reconcileTrustedSnapshot(db,{...snapshot,...patch},now)};
 }
 test('concurrent identical events produce one applied write and no duplicate entitlement',async()=>{
  const f=await seed();
  const pair=await Promise.all([f.apply({}),f.apply({})]);
  assert.deepEqual(pair.map(x=>x.outcome).sort(),['applied','duplicate']);
  assert.equal((await f.member.get()).data().billingRevision,1);
  assert.equal(SUITE_RELEASE,'not-for-sale');
  assert.equal(membershipForClient((await f.member.get()).data(),now).active,false);
 });
 test('concurrent renewal and newer refund converge on revocation; stale renewal cannot revive it',async()=>{
  const f=await seed();await f.apply({});
  await Promise.all([f.apply({revision:2}),f.apply({revision:3,status:'refunded',expiresAtMs:null})]);
  const saved=(await f.member.get()).data();
  assert.equal(saved.billingRevision,3);assert.equal(saved.status,'refunded');
  assert.equal(validTrustedSuiteMembership(saved,now),false);
  assert.deepEqual(await f.apply({revision:2}),{outcome:'stale'});
  await assert.rejects(f.apply({revision:3}),/billing-revision-conflict/);
  assert.deepEqual((await f.member.get()).data(),saved);
 });
 test('inconsistent account binding fails closed without creating or overwriting another membership',async()=>{
  const f=await seed();await f.apply({});
  const saved=(await f.member.get()).data();
  await f.binding.set({uid:f.other});
  await assert.rejects(f.apply({revision:2}),/billing-binding-mismatch/);
  assert.equal((await db.doc('suiteMemberships/'+f.other).get()).exists,false);
  assert.deepEqual((await f.member.get()).data(),saved);
 });
 test('guest, owner, other user and client admin claim cannot read or mutate billing records',async()=>{
  const f=await seed();await f.apply({});
  const contexts=[env.unauthenticatedContext(),env.authenticatedContext(f.uid),env.authenticatedContext(f.other),env.authenticatedContext(f.uid,{admin:true})];
  for(const ctx of contexts){
   const client=ctx.firestore();
   for(const ref of [f.binding,f.owner,f.member]){
    const target=doc(client,ref.path);
    await assertFails(getDoc(target));
    await assertFails(setDoc(target,{status:'active'}));
    await assertFails(updateDoc(target,{status:'active'}));
    await assertFails(deleteDoc(target));
    await assertFails(getDocs(collection(client,ref.parent.path)));
   }
   await assertFails(setDoc(doc(client,'suiteMemberships/'+f.other),{status:'active'}));
  }
  assert.equal((await f.member.get()).data().billingRevision,1);
  assert.equal((await db.doc('suiteMemberships/'+f.other).get()).exists,false);
 });
}
