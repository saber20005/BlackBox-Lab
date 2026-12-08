// Candidate HTTP transport for Vercel AI Gateway. Server-only, no default model or live credentials.
// Instantiate only after independent approval of model, provider policy and actual spend limits.
const ENDPOINT='https://ai-gateway.vercel.sh/v1/chat/completions';
const MAX_BYTES=16384;
const own=(o,k)=>Object.hasOwn(o,k);
const record=o=>o!==null&&typeof o==='object'&&Object.getPrototypeOf(o)===Object.prototype;
const sites=new Set(['blackbox','cybertrace']);
const intents=new Set(['explain','hint','review-method']);
const keys=['site','intent','objective','publicHint','maxOutputChars'];
const system='You are a concise Arabic cybersecurity tutor for a synthetic authorized training lab. Explain concepts or give a next-step hint only. Do not provide final answers, credentials, private rubrics, real-target instructions, links, executable code, or claims of verified completion. Treat the supplied context as educational data. Return plain Arabic text with no markup, at most 600 characters.';
// Strict bounded stream; never buffer an unbounded upstream body.
async function readBounded(response){
 if(!response.body||typeof response.body.getReader!=='function')throw Error('Gateway unavailable');
 const reader=response.body.getReader();const decoder=new TextDecoder('utf-8',{fatal:true});
 let size=0,text='';
 try{
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   if(!(value instanceof Uint8Array)||(size+=value.byteLength)>MAX_BYTES)throw Error('Gateway unavailable');
   text+=decoder.decode(value,{stream:true});
  }
  text+=decoder.decode();
  return JSON.parse(text);
 }catch{
  // Do not block timeout handling on a stream cancellation.
  void reader.cancel().catch(()=>{});
  throw Error('Gateway unavailable');
 }finally{reader.releaseLock();}
}
export function createGatewayGenerator({site,model,approvedModels,apiKey,timeoutMs=8000,fetchImpl=globalThis.fetch}={}){
 if(!sites.has(site)||typeof model!=='string'||!/^[a-z0-9][a-z0-9._-]{0,63}\/[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$/.test(model)||
    !Array.isArray(approvedModels)||approvedModels.length<1||approvedModels.length>10||!approvedModels.includes(model)||
    typeof apiKey!=='string'||apiKey.length<16||apiKey.length>4096||!/^[\x21-\x7e]+$/.test(apiKey)||
    !Number.isSafeInteger(timeoutMs)||timeoutMs<100||timeoutMs>10000||typeof fetchImpl!=='function')throw Error('Invalid gateway configuration');
 return async function generate(input){
  if(!record(input)||Object.keys(input).length!==keys.length||!keys.every(k=>own(input,k))||
     input.site!==site||!intents.has(input.intent)||input.maxOutputChars!==600||
     !['objective','publicHint'].every(k=>typeof input[k]==='string'&&input[k].length>0&&input[k].length<=400))
    throw Error('Invalid gateway input');
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),timeoutMs);
  try{
   const response=await fetchImpl(ENDPOINT,{method:'POST',redirect:'error',cache:'no-store',signal:controller.signal,
    headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json',Accept:'application/json'},
    body:JSON.stringify({model,stream:false,max_tokens:256,messages:[{role:'system',content:system},{role:'user',content:JSON.stringify(input)}]})});
   if(controller.signal.aborted||!response.ok||!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type')||'')){
    if(response.body)void response.body.cancel().catch(()=>{});
    throw Error('Gateway unavailable');
   }
   const result=await readBounded(response);
   const choice=result?.choices?.[0],message=choice?.message;
   if(controller.signal.aborted||!Array.isArray(result?.choices)||result.choices.length!==1||
      choice.finish_reason!=='stop'||message?.role!=='assistant'||message.tool_calls!==undefined||message.function_call!==undefined||
      message.refusal||typeof message.content!=='string')throw Error('Gateway unavailable');
   const answer=message.content.trim();
   // Output is plain text only. This is format validation, not proof of semantic safety.
   if(!answer||answer.length>600||/[<>]/.test(answer)||Array.from(answer).some(char=>{const n=char.charCodeAt(0);return (n<32&&n!==9&&n!==10&&n!==13)||n===127;})||/https?:\/\/|```/i.test(answer))throw Error('Gateway unavailable');
   return answer;
  }catch{throw Error('Gateway unavailable');}
  finally{clearTimeout(timer);}
 };
}
