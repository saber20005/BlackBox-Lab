import test from 'node:test';import assert from 'node:assert/strict';
import {createGatewayGenerator} from '../functions/assistant-gateway.mjs';
const site='blackbox',model='fixture/example',apiKey='fixture-not-a-live-key';
const input={site,intent:'hint',objective:'Public objective',publicHint:'Public hint',maxOutputChars:600};
const completion=(content='راجع المفهوم.',patch={})=>({choices:[{finish_reason:'stop',message:{role:'assistant',content},...patch}]});
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json'}});
function fixture(fetchImpl){return createGatewayGenerator({site,model,approvedModels:[model],apiKey,fetchImpl});}
test('no implicit model, key, arbitrary URL or unapproved model',()=>{
 const cfg={site,model,approvedModels:[model],apiKey};
 for(const patch of [{model:'other/model'},{model:'https://example.net'},{approvedModels:[]},{apiKey:''},{apiKey:'bad key with spaces'},{timeoutMs:10001},{site:'other'}])assert.throws(()=>createGatewayGenerator({...cfg,...patch}));
});
test('fixed endpoint, no redirects, one request, no tools or private inputs',async()=>{
 const calls=[];const run=fixture(async(url,opts)=>{calls.push({url,opts});return json(completion());});
 assert.equal(await run(input),'راجع المفهوم.');
 assert.equal(calls.length,1);const {url,opts}=calls[0],body=JSON.parse(opts.body);
 assert.equal(url,'https://ai-gateway.vercel.sh/v1/chat/completions');assert.equal(opts.redirect,'error');assert.equal(opts.method,'POST');
 assert.equal(opts.headers.Authorization,'Bearer '+apiKey);
 assert.equal(body.model,model);assert.equal(body.max_tokens,256);assert.equal(body.stream,false);
 assert.deepEqual(Object.keys(body).sort(),['max_tokens','messages','model','stream']);
 assert.deepEqual(JSON.parse(body.messages[1].content),input);assert.doesNotMatch(opts.body,/fixture-not-a-live-key/);
});
test('reject extra user fields, wrong site or context limits before transport',async()=>{
 let calls=0;const run=fixture(async()=>{calls++;return json(completion());});
 for(const patch of [{uid:'private'},{prompt:'raw'},{site:'other'},{intent:'solve'},{maxOutputChars:601},{objective:'x'.repeat(401)}])await assert.rejects(run({...input,...patch}),/Invalid gateway input/);
 assert.equal(calls,0);
});
test('malformed, unsafe format, truncated or tool output fail closed',async()=>{
 for(const result of [completion(''),completion('x'.repeat(601)),completion('<script>bad</script>'),completion('https://example.net'),completion('answer',{finish_reason:'length'}),completion('answer',{message:{role:'assistant',content:'answer',tool_calls:[]}}),{choices:[]},{choices:[...completion().choices,...completion().choices]}])
  await assert.rejects(fixture(async()=>json(result))(input),/Gateway unavailable/);
});
test('upstream errors, oversized bodies and invalid JSON never retry or leak details',async()=>{
 for(const make of [()=>json({secret:'private'},429),()=>json({secret:'private'},401),()=>json({extra:'x'.repeat(17000)}),()=>new Response('not JSON',{headers:{'content-type':'application/json'}})]){
  let calls=0;await assert.rejects(fixture(async()=>{calls++;return make();})(input),{message:'Gateway unavailable'});assert.equal(calls,1);
 }
});
test('deadline aborts upstream and never retries',async()=>{
 let calls=0;
 const run=createGatewayGenerator({site,model,approvedModels:[model],apiKey,timeoutMs:100,fetchImpl:async(_url,{signal})=>{
  calls++;return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('private upstream error')),{once:true}));
 }});
 await assert.rejects(run(input),{message:'Gateway unavailable'});assert.equal(calls,1);
});

test('reject forbidden control characters without disabling lint',async()=>{
 for(const code of [0,8,11,12,14,31,127])await assert.rejects(fixture(async()=>json(completion('a'+String.fromCharCode(code)+'b')))(input),/Gateway unavailable/);
 assert.equal(await fixture(async()=>json(completion('راجع المفهوم.\nثم طبّق الخطوة.')))(input),'راجع المفهوم.\nثم طبّق الخطوة.');
});
