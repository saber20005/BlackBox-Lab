// Isolated provider-neutral pilot. No endpoint, default disabled, no secrets or live provider.
const CONTEXTS=Object.freeze({
  'terminal-path':Object.freeze({site:'blackbox',objective:'Explain how to inspect the current directory and verify a relative file path.',hint:'Use pwd to identify the current directory, then inspect available files.'}),
  'terminal-log':Object.freeze({site:'blackbox',objective:'Teach the difference between a failed login and evidence of compromise.',hint:'Correlate relevant log entries and timestamps; distinguish observations from conclusions.'}),
  'investigation-timeline':Object.freeze({site:'cybertrace',objective:'Teach a learner to construct a timeline without disclosing case answers.',hint:'Order public event metadata and compare independent sources.'}),
  'investigation-hypothesis':Object.freeze({site:'cybertrace',objective:'Teach calibrated hypotheses and evidence limits.',hint:'Explain which observations support a hypothesis and which uncertainties remain.'})
});
const INTENTS=new Set(['explain','hint','review-method']);
const fail=code=>({ok:false,code});
export function createAssistantPilot({enabled=false,site,authorize,reserveQuota,generate}={}){
 return async function requestAssistant(request,credentials){
  if(enabled!==true||!['blackbox','cybertrace'].includes(site)||typeof authorize!=='function'||typeof reserveQuota!=='function'||typeof generate!=='function')return fail('disabled');
  if(!request||Object.getPrototypeOf(request)!==Object.prototype||Object.keys(request).length!==3||
     !Object.keys(request).every(k=>['site','context','intent'].includes(k))||
     !['site','context','intent'].every(k=>typeof request[k]==='string')||!Object.hasOwn(CONTEXTS,request.context)||
     request.site!==site||CONTEXTS[request.context].site!==request.site||!INTENTS.has(request.intent))return fail('invalid-request');
  try{
   // authorize must verify Firebase ID token AND App Check server-side; never trust the client.
   const identity=await authorize(credentials,request.site);
   if(!identity||typeof identity.uid!=='string'||!identity.uid||identity.appCheckVerified!==true)return fail('unauthorized');
   // Implementation must reserve durable per-user and global quota atomically before spending.
   if(await reserveQuota({uid:identity.uid,site:request.site})!==true)return fail('quota');
   const c=CONTEXTS[request.context];
   // No learner free text, private answers, tokens, user IDs, retrieval tools or URLs in model input.
   const answer=await generate({site:c.site,intent:request.intent,objective:c.objective,publicHint:c.hint,maxOutputChars:600});
   if(typeof answer!=='string'||!answer.trim()||answer.length>600)return fail('invalid-output');
   return {ok:true,text:answer.trim()};
  }catch{return fail('unavailable');}
 };
}
