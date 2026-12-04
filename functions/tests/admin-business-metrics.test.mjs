import test from "node:test";
import assert from "node:assert/strict";
import {readBusinessSnapshot,createBusinessMetricsHandler} from "../admin-business-metrics.js";
const now=Date.parse("2026-12-04T12:00:00Z"),valid={schemaVersion:1,plan:"cybertrace-blackbox-pro",status:"active",source:"trusted-billing",expiresAt:"2027-01-04T12:00:00Z",uid:"private-user",paymentId:"secret-payment"};
function fixture(records=[valid,{...valid,status:"canceled"}],sessions=[{uid:"private-user",status:"ready",expiresAt:now+1000,ticket:{digest:"private-digest"}},{status:"reserved",expiresAt:now+1000,provisionBy:now-1}]){
 let reads=0;return {get reads(){return reads;},collection:path=>{assert.equal(path,"suiteMemberships");return {limit:n=>{assert.equal(n,1001);return {get:async()=>{reads++;return {size:records.length,docs:records.map(x=>({data:()=>x}))};}};}};},doc:path=>{assert.equal(path,"cloudAttackboxControl/pilot");return {get:async()=>({exists:true,data:()=>({sessions})})};}};
}
test("commerce counts distinguish records from live rights; no private identities or revenue guesses",async()=>{
 const result=await readBusinessSnapshot(fixture(),now);
 assert.deepEqual(result.memberships,{records:2,validBillingRecords:1,inactiveOrInvalid:1,activeEntitlements:0});
 assert.equal(result.cloudControl.ready,1);assert.equal(result.cloudControl.expired,1);
 assert.equal(result.revenue,null);assert.equal(result.usageHours,null);
 assert(!/private-user|secret-payment|private-digest/.test(JSON.stringify(result)));
 await assert.rejects(readBusinessSnapshot(fixture(Array(1001).fill(valid)),now),/membership-scan-limit/);
});
test("current server-side admin grant required even for cached or disabled metrics",async()=>{
 class HttpsError extends Error{constructor(code,message){super(message);this.code=code;}}
 const db=fixture();let grant=true,enabled=false;
 const auth={getUser:async()=>({disabled:false,customClaims:{admin:grant},tokensValidAfterTime:"2026-12-01T00:00:00Z"})};
 const handler=createBusinessMetricsHandler({db,getAuth:()=>auth,HttpsError,enabled:()=>enabled,clock:()=>now});
 const request={auth:{uid:"admin",token:{admin:true,auth_time:Math.floor(now/1000)}},app:{},data:{}};
 await assert.rejects(handler({...request,app:null}),{code:"unauthenticated"});
 await assert.rejects(handler({...request,auth:{uid:"ordinary",token:{}}}),{code:"permission-denied"});
 assert.equal((await handler(request)).status,"data_source_not_configured");assert.equal(db.reads,0);
 enabled=true;assert.equal((await handler(request)).status,"ready");assert.equal(db.reads,1);
 assert.equal((await handler(request)).status,"ready");assert.equal(db.reads,1);
 grant=false;await assert.rejects(handler(request),{code:"permission-denied"});assert.equal(db.reads,1);
});

test("lifecycle counts classify records, expiry boundaries and scheduled cancellations without exposing personal data",async()=>{
 const day=86400000;
 const active=(days,extra={})=>({...valid,expiresAt:new Date(now+days*day).toISOString(),...extra});
 const records=[active(7,{cancelAtPeriodEnd:true}),active(30),active(31),active(0),active(-1),active(367),
  {...valid,status:"expired"},{...valid,status:"canceled"},{...valid,status:"past_due"},{...valid,status:"refunded"},{...valid,status:"trialing"},
  {...valid,status:"unknown"},{...valid,source:"client"},{...valid,expiresAt:"invalid"}];
 const result=await readBusinessSnapshot(fixture(records),now);
 assert.deepEqual(result.membershipLifecycle,{active:3,expired:3,canceled:1,pastDue:1,refunded:1,trialing:1,unknown:4,expiresWithin7Days:1,expiresWithin30Days:2,scheduledCancellation:1});
 assert.equal(result.memberships.activeEntitlements,0);
 assert.equal(result.memberships.validBillingRecords,3);
 assert(!/private-user|secret-payment/.test(JSON.stringify(result)));
 const empty=await readBusinessSnapshot(fixture([]),now);
 assert(Object.values(empty.membershipLifecycle).every(n=>n===0));
});
