import test from 'node:test';
import assert from 'node:assert/strict';
import {createAdminMetricsHandler} from '../admin-auth-metrics.js';

class TestHttpsError extends Error { constructor(code,message){super(message);this.code=code;} }
const instant = Date.parse('2026-11-27T22:30:00Z');
function fixture(){
  let time=instant, enabled=true, reads=0, scans=0;
  const user={uid:'admin-test',disabled:false,customClaims:{admin:true},tokensValidAfterTime:new Date(instant-10000).toISOString()};
  const auth={getUser:async()=>{reads++;return user;},listUsers:async()=>{scans++;return {users:[]};}};
  const request={auth:{uid:user.uid,token:{admin:true,auth_time:Math.floor(instant/1000)}},app:{appId:'test-app'},data:{}};
  const handler=createAdminMetricsHandler({getAuth:()=>auth,HttpsError:TestHttpsError,enabled:()=>enabled,now:()=>time});
  return {handler,user,auth,request,stats:()=>({reads,scans}),disable:()=>{enabled=false;},advance:ms=>{time+=ms;}};
}
const code = expected => error => error.code === expected;
test('reject guest, no App Check, non-admin, and malformed data before Auth lookup',async()=>{
 const f=fixture(),r=f.request;
 await assert.rejects(f.handler({...r,auth:null}),code('unauthenticated'));
 await assert.rejects(f.handler({...r,app:null}),code('unauthenticated'));
 await assert.rejects(f.handler({...r,auth:{...r.auth,token:{admin:false}}}),code('permission-denied'));
 for(const data of [[],true,42,'',{unexpected:true},null])await assert.rejects(f.handler({...r,data}),code('invalid-argument'));
 assert.deepEqual(f.stats(),{reads:0,scans:0});
});
test('current admin gets aggregate only; stale claim, disabled or revoked session denied even with cached data',async()=>{
 const f=fixture(),r=f.request;
 const result=await f.handler(r);
 assert.equal(result.status,'ready');assert.equal(result.metrics.totalAccounts,0);assert.equal(result.metrics.loginEventsToday,null);
 assert.ok(!JSON.stringify(result).includes(f.user.uid));
 f.user.customClaims={};
 await assert.rejects(f.handler(r),code('permission-denied'));
 f.user.customClaims={admin:true};f.user.disabled=true;
 await assert.rejects(f.handler(r),code('permission-denied'));
 f.user.disabled=false;f.user.tokensValidAfterTime=new Date(instant+1000).toISOString();
 await assert.rejects(f.handler(r),code('permission-denied'));
 assert.equal(f.stats().scans,1);
});
test('disabled source performs no scans and suppresses cached metrics',async()=>{
 const f=fixture();f.disable();
 assert.deepEqual(await f.handler(f.request),{status:'data_source_not_configured',metrics:null});
 assert.equal(f.stats().scans,0);
 const g=fixture();await g.handler(g.request);g.disable();
 assert.deepEqual(await g.handler(g.request),{status:'data_source_not_configured',metrics:null});
 assert.equal(g.stats().scans,1);
});
test('authorization rechecked after a scan completes; concurrent calls share scan',async()=>{
 const f=fixture();let finish, started;
 const scanning=new Promise(resolve=>{started=resolve;});
 f.auth.listUsers=()=>{started();return new Promise(resolve=>{finish=resolve;});};
 const first=f.handler(f.request),second=f.handler(f.request);
 const outcomes=Promise.allSettled([first,second]);
 await scanning;await Promise.resolve();
 f.user.customClaims={};finish({users:[]});
 for(const result of await outcomes){assert.equal(result.status,'rejected');assert.equal(result.reason.code,'permission-denied');}
});
test('bounded request quota resets and cache expires',async()=>{
 const f=fixture();for(let i=0;i<12;i++)await f.handler(f.request);
 assert.equal(f.stats().scans,1);
 await assert.rejects(f.handler(f.request),code('resource-exhausted'));
 f.advance(60001);await f.handler(f.request);assert.equal(f.stats().scans,2);
});
test('scan failure returns generic error and does not poison subsequent requests',async()=>{
 const f=fixture();const original=f.auth.listUsers;f.auth.listUsers=async()=>{throw Error('private@example.test');};
 await assert.rejects(f.handler(f.request),e=>e.code==='unavailable'&&!e.message.includes('private@example.test'));
 f.auth.listUsers=original;assert.equal((await f.handler(f.request)).status,'ready');
});

test('revocation boundary fails closed for the same second; later real sign-in succeeds',async()=>{
 const f=fixture(),r=f.request;
 assert.equal((await f.handler(r)).status,'ready');
 for(const offset of [0,500]){
   f.user.tokensValidAfterTime=new Date(instant+offset).toISOString();
   await assert.rejects(f.handler(r),code('permission-denied'));
 }
 f.advance(1000);
 const fresh={...r,auth:{...r.auth,token:{...r.auth.token,auth_time:Math.floor((instant+1000)/1000)}}};
 assert.equal((await f.handler(fresh)).status,'ready');
 assert.equal(f.stats().scans,1);
});
test('revocation equality during an in-flight scan denies the response',async()=>{
 const f=fixture(),r=f.request;
 f.auth.listUsers=async()=>{f.user.tokensValidAfterTime=new Date(instant).toISOString();return {users:[]};};
 await assert.rejects(f.handler(r),code('permission-denied'));
});

test('sliding rate limit cannot be bypassed by a fixed window boundary',async()=>{
 const f=fixture();
 await f.handler(f.request);
 f.advance(59900);
 for(let i=0;i<11;i++)await f.handler(f.request);
 f.advance(101);
 await f.handler(f.request);
 await assert.rejects(f.handler(f.request),code('resource-exhausted'));
 f.advance(60000);
 assert.equal((await f.handler(f.request)).status,'ready');
});
test('cache expires at Amman midnight even inside the 60-second TTL',async()=>{
 const f=fixture();
 f.advance(Date.parse('2026-11-28T20:59:50Z')-instant);
 const first=await f.handler(f.request);
 f.advance(15000);
 const second=await f.handler(f.request);
 assert.notEqual(first.metrics.asOf,second.metrics.asOf);
 assert.equal(f.stats().scans,2);
});
test('scan crossing midnight does not return yesterday metrics as today',async()=>{
 const f=fixture();
 f.advance(Date.parse('2026-11-28T20:59:50Z')-instant);
 f.auth.listUsers=async()=>{f.advance(15000);return {users:[]};};
 await assert.rejects(f.handler(f.request),code('unavailable'));
 f.auth.listUsers=async()=>({users:[]});
 assert.equal((await f.handler(f.request)).status,'ready');
});
