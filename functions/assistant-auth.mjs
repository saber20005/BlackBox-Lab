// Server only. Accept trusted Firebase Admin SDK Auth/AppCheck instances, not browser SDKs.
const PROJECTS=Object.freeze({blackbox:'black-box-lab',cybertrace:'cybertrace-48ab0'});
const isRecord=x=>x!==null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype;
const token=x=>typeof x==='string'&&x.length>=16&&x.length<=8192&&/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(x);
export function createAssistantAuthorizer({site,projectId,appIds,auth,appCheck}={}){
 if(!Object.hasOwn(PROJECTS,site)||PROJECTS[site]!==projectId||
    !Array.isArray(appIds)||appIds.length===0||appIds.length>16||
    !appIds.every(x=>typeof x==='string'&&/^1:\d{1,20}:(web|android|ios):[a-f0-9]{6,64}$/.test(x))||
    new Set(appIds).size!==appIds.length||
    !auth||typeof auth.verifyIdToken!=='function'||!appCheck||typeof appCheck.verifyToken!=='function')
   throw new Error('Invalid assistant identity configuration');
 const allowed=new Set(appIds);
 return async function authorize(credentials,requestedSite){
  if(requestedSite!==site||!isRecord(credentials)||Object.keys(credentials).length!==2||
     !Object.hasOwn(credentials,'idToken')||!Object.hasOwn(credentials,'appCheckToken')||
     !token(credentials.idToken)||!token(credentials.appCheckToken))return null;
  try{
   // Verify the app first, then the user including server-side revocation/disabled-account checks.
   // The SDK verifies App Check signature, issuer, expiration and configured project.
   const app=await appCheck.verifyToken(credentials.appCheckToken);
   if(!app||!allowed.has(app.appId))return null;
   const user=await auth.verifyIdToken(credentials.idToken,true);
   if(!user||typeof user.uid!=='string'||user.uid.length<1||user.uid.length>128||
      user.sub!==user.uid||user.aud!==projectId||user.iss!=='https://securetoken.google.com/'+projectId||
      typeof user.firebase?.sign_in_provider!=='string'||!user.firebase.sign_in_provider||
      user.firebase.sign_in_provider==='anonymous')return null;
   return {uid:user.uid,appCheckVerified:true};
  }catch{return null;}
 };
}
