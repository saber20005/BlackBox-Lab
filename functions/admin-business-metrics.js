// Aggregate-only commerce snapshot. No subscriber details or changes.
import {SUITE_RELEASE,SUITE_SCHEMA_VERSION,SUITE_PLAN_ID,validTrustedSuiteMembership} from "./suite-membership.js";
import {CLOUD_LAB_POLICY} from "./cloud-attackbox-control.js";
export async function readBusinessSnapshot(db,now=Date.now()){
 if(!Number.isSafeInteger(now)||now<0)throw Error("invalid-clock");
 const [members,control]=await Promise.all([
  db.collection("suiteMemberships").limit(1001).get(),
  db.doc("cloudAttackboxControl/pilot").get()
 ]);
 if(members.size>1000)throw Error("membership-scan-limit");
 const counts={records:members.size,validBillingRecords:0,inactiveOrInvalid:0,activeEntitlements:0};
 const lifecycle={active:0,expired:0,canceled:0,pastDue:0,refunded:0,trialing:0,unknown:0,expiresWithin7Days:0,expiresWithin30Days:0,scheduledCancellation:0};
 const day=86400000;
 for(const doc of members.docs){
  const raw=doc.data();
  if(validTrustedSuiteMembership(raw,now)){
   counts.validBillingRecords++;lifecycle.active++;
   const expiry=typeof raw.expiresAt?.toMillis==="function"?raw.expiresAt.toMillis():Date.parse(raw.expiresAt);
   if(expiry<=now+7*day)lifecycle.expiresWithin7Days++;
   if(expiry<=now+30*day)lifecycle.expiresWithin30Days++;
   if(raw.cancelAtPeriodEnd===true)lifecycle.scheduledCancellation++;
  }else{
   counts.inactiveOrInvalid++;
   if(raw?.schemaVersion!==SUITE_SCHEMA_VERSION||raw.plan!==SUITE_PLAN_ID||raw.source!=="trusted-billing"){lifecycle.unknown++;continue;}
   if(raw.status==="active"){
    const expiry=typeof raw.expiresAt?.toMillis==="function"?raw.expiresAt.toMillis():typeof raw.expiresAt==="string"?Date.parse(raw.expiresAt):NaN;
    lifecycle[Number.isFinite(expiry)&&expiry<=now?"expired":"unknown"]++;
   }else if(raw.status==="past_due")lifecycle.pastDue++;
   else if(["expired","canceled","refunded","trialing"].includes(raw.status))lifecycle[raw.status]++;
   else lifecycle.unknown++;
  }
 }
 counts.activeEntitlements=SUITE_RELEASE==="live"?counts.validBillingRecords:0;
 const sessions=control.exists?control.data().sessions:[];
 if(!Array.isArray(sessions)||sessions.length>CLOUD_LAB_POLICY.maxSessions)throw Error("invalid-cloud-state");
 const cloud={reserved:0,provisioning:0,ready:0,closing:0,expired:0,capacity:CLOUD_LAB_POLICY.maxSessions};
 for(const session of sessions){
  if(!session||!["reserved","provisioning","ready","closing"].includes(session.status)||!Number.isSafeInteger(session.expiresAt)||(["reserved","provisioning"].includes(session.status)&&!Number.isSafeInteger(session.provisionBy)))throw Error("invalid-cloud-state");
  if(session.status==="closing")cloud.closing++;
  else if(session.expiresAt<=now||(["reserved","provisioning"].includes(session.status)&&session.provisionBy<=now))cloud.expired++;
  else cloud[session.status]++;
 }
 return {schemaVersion:1,asOf:new Date(now).toISOString(),release:SUITE_RELEASE,memberships:counts,membershipLifecycle:lifecycle,cloudControl:cloud,cloudRuntimeStatus:"not-verified",revenue:null,currency:null,usageHours:null,billingStatus:"not-configured"};
}
export function createBusinessMetricsHandler({db,getAuth,HttpsError,enabled,clock=Date.now}){
 let cache=null,pending=null;
 const attempts=new Map();
 const fail=(code,message)=>{throw new HttpsError(code,message);};
 async function check(request){
  const uid=request.auth?.uid,token=request.auth?.token;
  if(!uid||!request.app)fail("unauthenticated","Auth and App Check required.");
  if(token?.admin!==true)fail("permission-denied","Admin required.");
  let current;try{current=await getAuth().getUser(uid);}catch{fail("permission-denied","Admin verification failed.");}
  const validAfter=Date.parse(current?.tokensValidAfterTime??"");
  if(!current||current.disabled||current.customClaims?.admin!==true||!Number.isFinite(validAfter)||!Number.isInteger(token.auth_time)||token.auth_time<=Math.floor(validAfter/1000))fail("permission-denied","Current admin session required.");
 }
 return async request=>{
  await check(request);
  const t=clock(),uid=request.auth.uid;
  for(const [key,times] of attempts){const recent=times.filter(v=>t-v<60000);if(recent.length)attempts.set(key,recent);else attempts.delete(key);}
  const recent=attempts.get(uid)??[];
  if(recent.length>=12||(!attempts.has(uid)&&attempts.size>=128))fail("resource-exhausted","Admin metrics rate limit reached.");
  attempts.set(uid,[...recent,t]);
  if(!request.data||typeof request.data!=="object"||Array.isArray(request.data)||Object.keys(request.data).length)fail("invalid-argument","No parameters accepted.");
  if(!enabled())return {status:"data_source_not_configured",metrics:null};
  let result;
  try{
   if(cache&&clock()<cache.until)result=cache.result;
   else{
    pending??=readBusinessSnapshot(db,clock()).then(value=>{cache={result:value,until:clock()+60000};return value;}).finally(()=>{pending=null;});
    result=await pending;
   }
  }catch{fail("unavailable","Commercial metrics unavailable.");}
  await check(request);
  if(!enabled())return {status:"data_source_not_configured",metrics:null};
  return {status:"ready",metrics:result};
 };
}
