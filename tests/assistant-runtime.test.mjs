import test from 'node:test';import assert from 'node:assert/strict';
import {createAssistantAuthorizer} from '../functions/assistant-auth.mjs';
import {createAssistantRuntime} from '../functions/assistant-runtime.mjs';
const site='blackbox',projectId='black-box-lab',appId='1:123456789:web:abcdef123456';
const credentials={idToken:'fixture.header.signature',appCheckToken:'fixture.appcheck.signature'};
const req={site,context:'terminal-path',intent:'hint'};
function fixture(){
 const calls=[],records=new Map();
 const user={uid:'fixture-user',sub:'fixture-user',aud:projectId,iss:'https://securetoken.google.com/'+projectId,firebase:{sign_in_provider:'password'}};
 const cfg={site,projectId,appIds:[appId],
  auth:{verifyIdToken:async(t,revoked)=>{calls.push(['auth',t,revoked]);return user;}},
  appCheck:{verifyToken:async t=>{calls.push(['app',t]);return {appId};}},
  db:{doc:p=>p,runTransaction:async fn=>{calls.push(['quota']);return fn({get:async p=>({exists:records.has(p),data:()=>records.get(p)}),set:(p,d)=>records.set(p,d)});}},
  perUserDaily:1,siteDaily:2,now:()=>1767225600000,generate:async payload=>{calls.push(['model',payload]);return 'راجع المفهوم.';}};
 return {cfg,calls,user,records};
}
test('identity configuration is explicit and project-bound',()=>{
 const {cfg}=fixture();
 for(const patch of [{site:'other'},{projectId:'wrong'},{appIds:[]},{appIds:[appId,appId]},{appIds:['*']},{auth:null},{appCheck:null}])
  assert.throws(()=>createAssistantAuthorizer({...cfg,...patch}));
});
test('verification uses Admin revocation checks and returns minimal identity',async()=>{
 const {cfg,calls}=fixture();assert.deepEqual(await createAssistantAuthorizer(cfg)(credentials,site),{uid:'fixture-user',appCheckVerified:true});
 assert.deepEqual(calls,[['app',credentials.appCheckToken],['auth',credentials.idToken,true]]);
});
test('malformed credentials and wrong site are rejected before SDK calls',async()=>{
 const {cfg,calls}=fixture(),a=createAssistantAuthorizer(cfg);
 for(const c of [null,{}, {...credentials,uid:'attacker'}, {...credentials,idToken:'Bearer x'}, {...credentials,appCheckToken:'x'.repeat(8193)},Object.create(credentials)])
  assert.equal(await a(c,site),null);
 assert.equal(await a(credentials,'other'),null);assert.deepEqual(calls,[]);
});
test('reject wrong app, invalid/revoked token, anonymous identity and mismatched project',async()=>{
 let f=fixture();f.cfg.appCheck.verifyToken=async()=>({appId:'1:123456789:web:123456abcdef'});
 assert.equal(await createAssistantAuthorizer(f.cfg)(credentials,site),null);assert.deepEqual(f.calls,[]);
 f=fixture();f.cfg.auth.verifyIdToken=async()=>{throw Error('revoked');};assert.equal(await createAssistantAuthorizer(f.cfg)(credentials,site),null);
 f=fixture();f.cfg.appCheck.verifyToken=async()=>{throw Error('invalid');};assert.equal(await createAssistantAuthorizer(f.cfg)(credentials,site),null);
 for(const patch of [{aud:'another-project'},{iss:'wrong'},{sub:'other'},{uid:'x'.repeat(129)},{firebase:{sign_in_provider:'anonymous'}},{firebase:{}}]){
  f=fixture();Object.assign(f.user,patch);assert.equal(await createAssistantAuthorizer(f.cfg)(credentials,site),null);
 }
});
test('disabled runtime never touches SDK, Firestore or provider',async()=>{
 const f=fixture();assert.equal((await createAssistantRuntime(f.cfg)(req,credentials)).code,'disabled');assert.deepEqual(f.calls,[]);
});
test('integrated runtime reserves quota only after both verifications, then model gets public context only',async()=>{
 const f=fixture(),run=createAssistantRuntime({...f.cfg,enabled:true});
 assert.equal((await run(req,credentials)).ok,true);
 assert.deepEqual(f.calls.map(x=>x[0]),['app','auth','quota','model']);
 assert.doesNotMatch(JSON.stringify(f.calls[3]),/fixture-user|fixture\.header|appcheck\.signature/);
 assert.equal((await run(req,credentials)).code,'quota');assert.equal(f.calls.filter(x=>x[0]==='model').length,1);
});
test('no quota or model call on invalid app or invalid request',async()=>{
 const f=fixture();f.cfg.appCheck.verifyToken=async()=>({appId:'other'});
 const run=createAssistantRuntime({...f.cfg,enabled:true});
 assert.equal((await run(req,credentials)).code,'unauthorized');
 assert.equal((await run({...req,prompt:'private'},credentials)).code,'invalid-request');
 assert.deepEqual(f.calls,[]);assert.equal(f.records.size,0);
});
