// Sandbox-only preparation. No HTTP export, credentials, database writes or live endpoint.
import {createHmac,timingSafeEqual} from 'node:crypto';
const id=(v,prefix)=>typeof v==='string'&&new RegExp('^'+prefix+'_[a-z0-9]{26}$').test(v);
const fail=()=>{throw Error('invalid-paddle-event');};
const subscriptionEvents=new Set(['subscription.created','subscription.updated','subscription.activated','subscription.canceled','subscription.past_due','subscription.paused','subscription.resumed','subscription.trialing']);
const transactionEvents=new Set(['transaction.completed','transaction.payment_failed','transaction.past_due']);
const adjustmentEvents=new Set(['adjustment.created','adjustment.updated']);
export function verifySandboxEvent({rawBody,signature,secret,now=Date.now()}){
 if(!Buffer.isBuffer(rawBody)||rawBody.length===0||rawBody.length>262144||typeof signature!=='string'||signature.length>1024||typeof secret!=='string'||secret.length<16||!Number.isSafeInteger(now)||now<0)fail();
 const parts=signature.split(';').map(p=>p.trim());
 const timestamps=parts.filter(p=>/^ts=\d{1,12}$/.test(p));
 const hashes=parts.filter(p=>/^h1=[a-f0-9]{64}$/i.test(p));
 if(timestamps.length!==1||hashes.length<1||parts.length!==timestamps.length+hashes.length)fail();
 const ts=timestamps[0].slice(3);
 if(Math.abs(now-Number(ts)*1000)>5000)fail();
 const expected=createHmac('sha256',secret).update(ts+':').update(rawBody).digest();
 if(!hashes.some(h=>timingSafeEqual(expected,Buffer.from(h.slice(3),'hex'))))fail();
 let e;try{e=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(rawBody));}catch{fail();}
 if(!e||!id(e.event_id,'evt')||typeof e.event_type!=='string'||typeof e.occurred_at!=='string'||!Number.isFinite(Date.parse(e.occurred_at))||!e.data||typeof e.data!=='object'||Array.isArray(e.data))fail();
 const d=e.data;
 let subscriptionId,transactionId=null,adjustmentId=null;
 if(subscriptionEvents.has(e.event_type)){if(!id(d.id,'sub'))fail();subscriptionId=d.id;}
 else if(transactionEvents.has(e.event_type)){if(!id(d.id,'txn'))fail();transactionId=d.id;subscriptionId=d.subscription_id;}
 else if(adjustmentEvents.has(e.event_type)){if(!id(d.id,'adj')||!id(d.transaction_id,'txn'))fail();adjustmentId=d.id;transactionId=d.transaction_id;subscriptionId=d.subscription_id;}
 else return Object.freeze({eventId:e.event_id,kind:'ignored'});
 if(subscriptionId===null&&(transactionId!==null))return Object.freeze({eventId:e.event_id,kind:'ignored'});
 if(!id(subscriptionId,'sub'))fail();
 // Never copy custom_data, customer identifiers, monetary data or status into
 // entitlements. The event only requests an authoritative sandbox refresh.
 return Object.freeze({kind:'refresh-required',eventId:e.event_id,eventType:e.event_type,subscriptionId,transactionId,adjustmentId});
}
// Read-only sandbox API client. Fixed hostname, no redirects, no live option.
// Its response is untrusted input to future paid-period/refund reconciliation.
export async function readSandboxSubscription(subscriptionId,{apiKey,fetchImpl=globalThis.fetch}={}){
 if(!id(subscriptionId,'sub')||typeof apiKey!=='string'||!/^pdl_sdbx_apikey_[a-z0-9]{26}_[a-zA-Z0-9]{22}_[a-zA-Z0-9]{3}$/.test(apiKey)||typeof fetchImpl!=='function')throw Error('invalid-sandbox-config');
 const response=await fetchImpl('https://sandbox-api.paddle.com/subscriptions/'+subscriptionId,{method:'GET',redirect:'error',headers:{Authorization:'Bearer '+apiKey,'Paddle-Version':'1',Accept:'application/json'},signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw Error('sandbox-read-failed');
 const envelope=await response.json();
 if(envelope?.data?.id!==subscriptionId)throw Error('sandbox-subscription-mismatch');
 return envelope.data;
}
