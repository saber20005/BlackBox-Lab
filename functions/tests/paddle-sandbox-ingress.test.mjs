import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {verifySandboxEvent,readSandboxSubscription} from '../paddle-sandbox-ingress.js';
const now=Date.parse('2026-12-04T12:00:00Z'),secret='synthetic-fixture-secret-not-a-real-key';
const sub='sub_'+ 'a'.repeat(26),txn='txn_'+'b'.repeat(26),adj='adj_'+'c'.repeat(26),evt='evt_'+'d'.repeat(26);
const key='pdl_sdbx_apikey_'+'a'.repeat(26)+'_'+'b'.repeat(22)+'_ccc';
const event=(type,data)=>({event_id:evt,event_type:type,occurred_at:new Date(now).toISOString(),data});
function signed(e,t=now){
 const rawBody=Buffer.isBuffer(e)?e:Buffer.from(JSON.stringify(e)),ts=String(Math.floor(t/1000));
 const h=createHmac('sha256',secret).update(ts+':').update(rawBody).digest('hex');
 return {rawBody,signature:'ts='+ts+';h1='+h,secret,now};
}
test('verified events route to refresh only and never trust custom data or paid status',()=>{
 const r=verifySandboxEvent(signed(event('subscription.updated',{id:sub,status:'active',custom_data:{uid:'forged'}})));
 assert.deepEqual(r,{kind:'refresh-required',eventId:evt,eventType:'subscription.updated',subscriptionId:sub,transactionId:null,adjustmentId:null});
 for(const type of ['transaction.completed','transaction.payment_failed','transaction.past_due'])assert.equal(verifySandboxEvent(signed(event(type,{id:txn,subscription_id:sub}))).transactionId,txn);
 for(const type of ['adjustment.created','adjustment.updated'])assert.equal(verifySandboxEvent(signed(event(type,{id:adj,transaction_id:txn,subscription_id:sub,status:'approved'}))).adjustmentId,adj);
 for(const type of ['subscription.canceled','subscription.paused','subscription.resumed'])assert.equal(verifySandboxEvent(signed(event(type,{id:sub}))).kind,'refresh-required');
 assert.equal(verifySandboxEvent(signed(event('transaction.completed',{id:txn,subscription_id:null}))).kind,'ignored');
 assert.equal(verifySandboxEvent(signed(event('customer.created',{}))).kind,'ignored');
});
test('tampered, expired, future, malformed and wrong-secret events fail closed',()=>{
 const f=signed(event('subscription.updated',{id:sub}));
 for(const candidate of [{...f,rawBody:Buffer.concat([f.rawBody,Buffer.from(' ')])},{...f,secret:'different-secret-fixture'},{...f,signature:f.signature+';ts=1'},{...f,signature:'ts=1;h1=bad'},signed(event('subscription.updated',{id:sub}),now-6000),signed(event('subscription.updated',{id:sub}),now+6000),signed(Buffer.from('{bad')),signed(event('subscription.updated',{id:'invalid'})),signed(Buffer.alloc(262145))])assert.throws(()=>verifySandboxEvent(candidate),/invalid-paddle-event/);
 assert.equal(verifySandboxEvent({...f,signature:f.signature+';h1='+'0'.repeat(64)}).subscriptionId,sub);
});
test('API uses fixed sandbox endpoint, read only, and rejects live keys and mismatched IDs',async()=>{
 let calls=0;
 const fetchImpl=async(url,options)=>{calls++;assert.equal(url,'https://sandbox-api.paddle.com/subscriptions/'+sub);assert.equal(options.method,'GET');assert.equal(options.redirect,'error');assert.equal(options.headers.Authorization,'Bearer '+key);return {ok:true,json:async()=>({data:{id:sub,status:'active'}})};};
 assert.equal((await readSandboxSubscription(sub,{apiKey:key,fetchImpl})).id,sub);
 await assert.rejects(readSandboxSubscription(sub,{apiKey:key.replace('sdbx','live'),fetchImpl}),/invalid-sandbox-config/);
 await assert.rejects(readSandboxSubscription('../bad',{apiKey:key,fetchImpl}),/invalid-sandbox-config/);
 assert.equal(calls,1);
 await assert.rejects(readSandboxSubscription(sub,{apiKey:key,fetchImpl:async()=>({ok:true,json:async()=>({data:{id:'wrong'}})})}),/sandbox-subscription-mismatch/);
 await assert.rejects(readSandboxSubscription(sub,{apiKey:key,fetchImpl:async()=>({ok:false})}),/sandbox-read-failed/);
});
