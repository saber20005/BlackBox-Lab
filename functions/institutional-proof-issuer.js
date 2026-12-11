import {createPrivateKey,sign} from 'node:crypto';
import {currentCyberTraceLink} from './cybertrace-identity-service.js';
// Disabled reference, not a callable endpoint. No browser-supplied identity or signing keys.
const PROJECT='black-box-lab',AUDIENCE='institutional-core',ISSUER='blackbox-institutional-source-v1',TTL=300000;
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const nonce=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const fail=code=>{throw Error(code);};
const enc=x=>Buffer.from(JSON.stringify(x),'utf8').toString('base64url');
const token=x=>typeof x==='string'&&x.length>0&&x.length<=8192;
export function createInstitutionalProofIssuer({db,privateKeyPem,kid,verifySourceToken,verifyAppCheck,verifyInstitutionalChallenge,consumeQuota,now=Date.now,enabled=false}={}){
 if(!id(kid)||typeof privateKeyPem!=='string'||[verifySourceToken,verifyAppCheck,verifyInstitutionalChallenge,consumeQuota,now].some(f=>typeof f!=='function')||typeof db?.doc!=='function')fail('invalid-issuer-config');
 const privateKey=createPrivateKey(privateKeyPem);if(privateKey.asymmetricKeyType!=='ed25519')fail('invalid-issuer-config');
 const clock=()=>{const t=now();if(!Number.isSafeInteger(t)||t<0||t>Number.MAX_SAFE_INTEGER-TTL)fail('invalid-clock');return t;};
 return async input=>{
  if(enabled!==true)fail('issuer-disabled');
  if(!input||Object.keys(input).length!==4||!['idToken','appCheckToken','challenge','consent'].every(k=>Object.hasOwn(input,k))||input.consent!==true||![input.idToken,input.appCheckToken,input.challenge].every(token))fail('invalid-request');
  // Adapter MUST validate the pinned source project, revoked token and App Check app allowlist.
  const identity=await verifySourceToken(input.idToken);
  if(!id(identity?.uid)||identity.aud!==PROJECT||identity.iss!=='https://securetoken.google.com/'+PROJECT||identity.firebase?.tenant||!Number.isSafeInteger(identity.auth_time)||identity.auth_time<=0)fail('invalid-source-identity');
  const authTime=identity.auth_time*1000,initial=clock();
  if(!Number.isSafeInteger(authTime)||authTime>initial||initial-authTime>TTL)fail('recent-login-required');
  if(await verifyAppCheck(input.appCheckToken)!==true)fail('app-verification-required');
  if(await consumeQuota({uid:identity.uid,action:'institutional-proof'})!==true)fail('quota-denied');
  // Trusted institutional challenge adapter must verify signature, audience, current consent, membership and nonce.
  const c=await verifyInstitutionalChallenge(input.challenge);
  if(c?.audience!==AUDIENCE||c.consentVersion!=='results-v1'||c.consent!==true||!['blackbox','cybertrace'].includes(c.source)||!id(c.org)||!id(c.institutionalUid)||!nonce(c.nonce)||!Number.isSafeInteger(c.expiresAt)||c.expiresAt<=initial||c.expiresAt>initial+TTL)fail('invalid-challenge');
  if(c.source==='cybertrace'&&(await currentCyberTraceLink(db,identity.uid)).linked!==true)fail('source-link-required');
  // Recheck time after external verification. The receiver independently checks source status and consumes nonce.
  const issuedAt=clock(),expiresAt=Math.min(issuedAt+60000,c.expiresAt,authTime+TTL);
  if(issuedAt<initial||expiresAt<=issuedAt)fail('challenge-expired');
  const claims={issuer:ISSUER,audience:AUDIENCE,projectId:PROJECT,source:c.source,org:c.org,institutionalUid:c.institutionalUid,externalUid:identity.uid,nonce:c.nonce,authTime,issuedAt,expiresAt};
  const data=enc({alg:'EdDSA',typ:'institutional-link+jwt',kid})+'.'+enc(claims);
  return {proof:data+'.'+sign(null,Buffer.from(data,'ascii'),privateKey).toString('base64url'),expiresAt};
 };
}
