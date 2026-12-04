import test from 'node:test';
import assert from 'node:assert/strict';
import {bindingKey,normalizeSnapshot,reconcileRecord,reconcileTrustedSnapshot} from '../suite-billing-lifecycle.js';
import {membershipForClient,suiteFeatureAllowed,validTrustedSuiteMembership,SUITE_RELEASE} from '../suite-membership.js';
const now=Date.parse('2026-12-04T12:00:00Z'),day=86400000;
const base={provider:'test-provider',subscriptionId:'sub_test_1',revision:1,status:'active',expiresAtMs:now+30*day,cancelAtPeriodEnd:false};
const key=bindingKey(base.provider,base.subscriptionId);
const apply=(prior,patch={})=>reconcileRecord(prior,key,{...base,...patch},now);
test('renewal and scheduled cancellation preserve only paid period; launch stays disabled',()=>{
 const first=apply(null).record;
 const renewed=apply(first,{revision:2,expiresAtMs:now+60*day}).record;
 assert.equal(validTrustedSuiteMembership(renewed,now),true);
 const scheduled=apply(renewed,{revision:3,expiresAtMs:now+60*day,cancelAtPeriodEnd:true}).record;
 assert.equal(scheduled.cancelAtPeriodEnd,true);
 assert.equal(validTrustedSuiteMembership(scheduled,now+60*day),false);
 assert.equal(SUITE_RELEASE,'not-for-sale');
 assert.equal(membershipForClient(scheduled,now).active,false);
 assert.equal(suiteFeatureAllowed(scheduled,'advanced-soc',now),false);
});
test('delinquency, cancellation, refund, expiry and trial deny; old snapshots cannot revive access',()=>{
 const first=apply(null).record;
 for(const status of ['past_due','canceled','expired','refunded','trialing']){
  const result=apply(first,{revision:2,status,expiresAtMs:null});
  assert.equal(validTrustedSuiteMembership(result.record,now),false,status);
  assert.deepEqual(apply(result.record),{outcome:'stale'});
 }
});
test('duplicate is no-op; conflicting revision or legacy record is rejected',()=>{
 const first=apply(null).record;
 assert.deepEqual(apply(first),{outcome:'duplicate'});
 assert.throws(()=>apply(first,{status:'refunded'}),/billing-revision-conflict/);
 assert.throws(()=>apply({...first,billingBindingKey:'other'},{revision:2}),/migration-required/);
 assert.throws(()=>apply({status:'active'},{revision:2}),/migration-required/);
});
test('malformed snapshots and injected UID/plan are rejected',()=>{
 for(const patch of [{uid:'other'},{plan:'free'},{provider:'../bad'},{subscriptionId:'a/b'},{revision:0},{revision:1.5},{status:'unknown'},{expiresAtMs:null},{expiresAtMs:now+367*day},{expiresAtMs:'2027-01-01'},{cancelAtPeriodEnd:'true'},{status:'canceled',cancelAtPeriodEnd:true}]){
  assert.throws(()=>normalizeSnapshot({...base,...patch},now),/invalid-billing-snapshot/);
 }
 assert.throws(()=>reconcileRecord(null,'wrong',base,now),/invalid-billing-snapshot/);
});
function fakeDb(){
 const records=new Map(),writes=[];
 return {records,writes,doc:path=>path,runTransaction:async fn=>{
  const pending=[];
  const result=await fn({get:async path=>({exists:records.has(path),data:()=>records.get(path)}),set:(path,value)=>pending.push([path,value])});
  for(const [path,value] of pending){records.set(path,value);writes.push(path);}
  return result;
 }};
}
test('only matched bidirectional binding is accepted; duplicate and stale writes are skipped',async()=>{
 const db=fakeDb();
 await assert.rejects(reconcileTrustedSnapshot(db,base,now),/binding-required/);
 db.records.set('suiteBillingBindings/'+key,{uid:'ownerA'});
 db.records.set('suiteBillingOwners/ownerA',{bindingKey:'other'});
 await assert.rejects(reconcileTrustedSnapshot(db,base,now),/binding-mismatch/);
 assert.equal(db.writes.length,0);
 db.records.set('suiteBillingOwners/ownerA',{bindingKey:key});
 assert.deepEqual(await reconcileTrustedSnapshot(db,base,now),{outcome:'applied'});
 assert.deepEqual(await reconcileTrustedSnapshot(db,base,now),{outcome:'duplicate'});
 assert.deepEqual(db.writes,['suiteMemberships/ownerA']);
 assert.equal(db.records.has('suiteMemberships/ownerB'),false);
 assert.deepEqual(await reconcileTrustedSnapshot(db,{...base,revision:2,status:'refunded',expiresAtMs:null},now),{outcome:'applied'});
 assert.deepEqual(await reconcileTrustedSnapshot(db,base,now),{outcome:'stale'});
 assert.equal(validTrustedSuiteMembership(db.records.get('suiteMemberships/ownerA'),now),false);
});
