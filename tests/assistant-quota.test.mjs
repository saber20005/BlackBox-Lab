import test from 'node:test';
import assert from 'node:assert/strict';
import {createAssistantQuota} from '../functions/assistant-quota.mjs';
const start=Date.UTC(2026,11,8,23,59);
function fakeStore(){
 const docs=new Map();let queue=Promise.resolve();
 const db={doc:path=>path,runTransaction(fn){const job=queue.then(async()=>{
   const changes=new Map();const result=await fn({get:async key=>({exists:docs.has(key),data:()=>docs.get(key)}),set:(key,value)=>changes.set(key,value)});
   for(const [k,v] of changes)docs.set(k,v);return result;
 });queue=job.catch(()=>{});return job;}};
 return {db,docs};
}
const setup=(options={})=>{const f=fakeStore();let time=start;const reserve=createAssistantQuota({db:f.db,site:'blackbox',perUserDaily:2,siteDaily:4,now:()=>time,...options});return {...f,reserve,nextDay:()=>{time+=120000;}};};
const req=(uid,site='blackbox')=>({uid,site});
test('reject missing or invalid server-side configuration',()=>{assert.throws(()=>createAssistantQuota());for(const options of [{perUserDaily:0},{siteDaily:1001},{perUserDaily:5},{site:'other'}])assert.throws(()=>setup(options));});
test('atomic reservation limits each user and the entire site; another site cannot borrow quota',async()=>{const f=setup();const results=await Promise.all(Array.from({length:8},()=>f.reserve(req('A'))));assert.equal(results.filter(Boolean).length,2);assert.equal(await f.reserve(req('B')),true);assert.equal(await f.reserve(req('C')),true);assert.equal(await f.reserve(req('D')),false);assert.equal(await f.reserve(req('A','cybertrace')),false);assert.equal(await f.reserve(req('')),false);assert.equal([...f.docs.values()].reduce((n,x)=>n+x.count,0),8);assert([...f.docs.keys()].every(x=>!x.endsWith('_u_A')));});
test('UTC day boundary resets quota without changing prior records',async()=>{const f=setup({perUserDaily:1,siteDaily:1});assert.equal(await f.reserve(req('A')),true);assert.equal(await f.reserve(req('A')),false);f.nextDay();assert.equal(await f.reserve(req('A')),true);assert.equal(f.docs.size,4);});
test('corrupt counter or transaction outage fails closed',async()=>{const f=setup();await f.reserve(req('A'));const key=[...f.docs.keys()].find(x=>x.endsWith('_site'));f.docs.set(key,{day:'2026-12-08',count:-1});await assert.rejects(f.reserve(req('B')),/Invalid stored quota/);assert.equal(f.docs.size,2);const broken=setup({db:{doc:x=>x,runTransaction:async()=>{throw Error('offline');}}});await assert.rejects(broken.reserve(req('A')),/offline/);});
