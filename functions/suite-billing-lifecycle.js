// Staged, server-only reconciliation. No callable/webhook/checkout imports this
// module. A trusted provider adapter must verify the SKU, payment and snapshot
// before supplying a durable monotonic revision. Never pass browser input here.
import {createHash} from 'node:crypto';
import {SUITE_PLAN_ID,SUITE_SCHEMA_VERSION} from './suite-membership.js';
const statuses=new Set(['active','trialing','past_due','canceled','expired','refunded']);
const fields=['provider','subscriptionId','revision','status','expiresAtMs','cancelAtPeriodEnd'];
const id=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const provider=v=>typeof v==='string'&&/^[a-z][a-z0-9-]{0,31}$/.test(v);
const clock=v=>Number.isSafeInteger(v)&&v>=0&&v<=253402300799999;
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const invalid=()=>{throw Error('invalid-billing-snapshot');};
export function bindingKey(p,s){
 if(!provider(p)||!id(s))invalid();
 return hash([p,s]);
}
export function normalizeSnapshot(raw,now=Date.now()){
 if(!clock(now)||!raw||typeof raw!=='object'||Array.isArray(raw)||
 Object.keys(raw).length!==fields.length||!fields.every(k=>Object.hasOwn(raw,k))||
 !provider(raw.provider)||!id(raw.subscriptionId)||!Number.isSafeInteger(raw.revision)||raw.revision<1||
 !statuses.has(raw.status)||typeof raw.cancelAtPeriodEnd!=='boolean')invalid();
 const expiry=raw.expiresAtMs;
 if(expiry!==null&&(!clock(expiry)||expiry>now+366*86400000))invalid();
 if(raw.status==='active'&&expiry===null)invalid();
 if(raw.cancelAtPeriodEnd&&raw.status!=='active')invalid();
 return Object.freeze(Object.fromEntries(fields.map(k=>[k,raw[k]])));
}
export function reconcileRecord(previous,key,raw,now=Date.now()){
 const s=normalizeSnapshot(raw,now);
 if(key!==bindingKey(s.provider,s.subscriptionId))invalid();
 const digest=hash(s);
 if(previous!==null){
  if(!previous||previous.billingBindingKey!==key||previous.schemaVersion!==SUITE_SCHEMA_VERSION||
  previous.plan!==SUITE_PLAN_ID||previous.source!=='trusted-billing'||
  !Number.isSafeInteger(previous.billingRevision)||previous.billingRevision<1||
  typeof previous.billingDigest!=='string'||!/^[a-f0-9]{64}$/.test(previous.billingDigest))
   throw Error('billing-record-migration-required');
  if(s.revision<previous.billingRevision)return {outcome:'stale'};
  if(s.revision===previous.billingRevision){
   if(digest!==previous.billingDigest)throw Error('billing-revision-conflict');
   return {outcome:'duplicate'};
  }
 }
 return {outcome:'applied',record:{
  schemaVersion:SUITE_SCHEMA_VERSION,plan:SUITE_PLAN_ID,source:'trusted-billing',
  status:s.status,expiresAt:s.expiresAtMs===null?null:new Date(s.expiresAtMs).toISOString(),
  cancelAtPeriodEnd:s.cancelAtPeriodEnd,billingBindingKey:key,billingRevision:s.revision,
  billingDigest:digest,reconciledAt:new Date(now).toISOString()
 }};
}
// Both mappings must be provisioned separately by a trusted backend. No automatic
// binding, migration, reassignment or UID supplied by a customer is accepted.
export async function reconcileTrustedSnapshot(db,raw,now=Date.now()){
 const s=normalizeSnapshot(raw,now),key=bindingKey(s.provider,s.subscriptionId);
 return db.runTransaction(async tx=>{
  const binding=await tx.get(db.doc('suiteBillingBindings/'+key));
  const uid=binding.exists?binding.data()?.uid:null;
  if(!id(uid))throw Error('billing-binding-required');
  const owner=await tx.get(db.doc('suiteBillingOwners/'+uid));
  if(!owner.exists||owner.data()?.bindingKey!==key)throw Error('billing-binding-mismatch');
  const ref=db.doc('suiteMemberships/'+uid),prior=await tx.get(ref);
  const result=reconcileRecord(prior.exists?prior.data():null,key,s,now);
  if(result.outcome==='applied')tx.set(ref,result.record);
  return {outcome:result.outcome};
 });
}
