import {accountConfig} from '../../../account-config.js';

const SDK='12.18.0';
const ids=Object.freeze(['PT-001-practical','PT-001-defensive','PT-002-practical','PT-002-defensive']);
const exact=(obj,keys)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k));
const text=(v,max,min=1)=>typeof v==='string'&&v.length<=max&&v.trim().length>=min;
const taskId=v=>typeof v==='string'&&/^[a-z][a-z0-9-]{0,47}$/.test(v)&&!['constructor','prototype','__proto__'].includes(v);
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const score=v=>Number.isInteger(v)&&v>=0&&v<=30&&v%10===0;
export function purpleConfigured(config=accountConfig){
 return config.enabled===true&&config.purpleAssessment?.enabled===true&&Boolean(config.grading?.appCheckSiteKey)&&config.firebase?.projectId==='black-box-lab';
}
export function parsePurpleSession(data,id,now=Date.now()){
 if(!ids.includes(id)||!exact(data,['sessionId','expiresAtMs','challenge'])||!uuid(data.sessionId)||
 !Number.isSafeInteger(data.expiresAtMs)||data.expiresAtMs<=now||data.expiresAtMs>now+16*60000)throw Error('invalid-session-response');
 const c=data.challenge;
 if(!exact(c,['assessmentId','version','scenario','tasks','maxScore'])||c.assessmentId!==id||c.maxScore!==30||
 !Number.isSafeInteger(c.version)||c.version<1||c.version>1000000||!text(c.scenario,6000,30)||
 !Array.isArray(c.tasks)||c.tasks.length!==3||!c.tasks.every(t=>exact(t,['id','prompt'])&&taskId(t.id)&&text(t.prompt,600,10))||
 new Set(c.tasks.map(t=>t.id)).size!==3)throw Error('invalid-challenge-response');
 return {sessionId:data.sessionId,expiresAtMs:data.expiresAtMs,challenge:{...c,tasks:c.tasks.map(t=>({...t}))}};
}
export function parsePurpleResult(data,id){
 if(!ids.includes(id)||!exact(data,['assessmentId','score','bestScore','maxScore','earnedVerifiedPoints','verifiedByServer','credentialEligible'])||
 data.assessmentId!==id||data.verifiedByServer!==true||data.credentialEligible!==false||data.maxScore!==30||
 !score(data.score)||!score(data.bestScore)||!score(data.earnedVerifiedPoints)||data.bestScore<data.score||data.earnedVerifiedPoints>data.score)
 throw Error('invalid-result-response');
 return {...data};
}
// Only the canonical best-score receipt is available, not a per-attempt history.
export function parsePurpleReceipt(data,id){
 if(!ids.includes(id)||!exact(data,['schemaVersion','source','assessmentId','bestScore','maxScore','rubricVersion','firstVerifiedAt','updatedAt'])||
 data.schemaVersion!==1||data.source!=='server-grading'||data.assessmentId!==id||data.maxScore!==30||!score(data.bestScore)||
 !Number.isSafeInteger(data.rubricVersion)||data.rubricVersion<1||data.rubricVersion>1000000||
 typeof data.firstVerifiedAt?.toMillis!=='function'||typeof data.updatedAt?.toMillis!=='function')throw Error('invalid-receipt');
 const first=data.firstVerifiedAt.toMillis(),updated=data.updatedAt.toMillis();
 if(!Number.isFinite(first)||!Number.isFinite(updated)||first<0||updated<first)throw Error('invalid-receipt');
 return {assessmentId:id,bestScore:data.bestScore,maxScore:30};
}
export async function connectPurpleAssessment(config=accountConfig){
 if(!purpleConfigured(config))throw Error('disabled');
 const [appSDK,authSDK]=await Promise.all([
  import('https://www.gstatic.com/firebasejs/'+SDK+'/firebase-app.js'),
  import('https://www.gstatic.com/firebasejs/'+SDK+'/firebase-auth.js')
 ]);
 const app=appSDK.getApps().find(a=>a.name==='blackbox-accounts')??appSDK.initializeApp(config.firebase,'blackbox-accounts');
 if(app.options.projectId!=='black-box-lab')throw Error('wrong-project');
 const auth=authSDK.getAuth(app);await auth.authStateReady();
 const uid=auth.currentUser?.uid;
 if(!uid)throw Error('sign-in-required');
 const [checkSDK,fnSDK]=await Promise.all([
  import('https://www.gstatic.com/firebasejs/'+SDK+'/firebase-app-check.js'),
  import('https://www.gstatic.com/firebasejs/'+SDK+'/firebase-functions.js')
 ]);
 try{checkSDK.getAppCheck(app);}catch{
  checkSDK.initializeAppCheck(app,{provider:new checkSDK.ReCaptchaEnterpriseProvider(config.grading.appCheckSiteKey),isTokenAutoRefreshEnabled:true});
 }
 const functions=fnSDK.getFunctions(app,'us-central1');
 let revision=0,closed=false;
 const listeners=new Set();
 const unsubscribe=authSDK.onAuthStateChanged(auth,user=>{
  if(user?.uid!==uid&&!closed){revision++;closed=true;for(const fn of listeners)fn();}
 });
 function check(expected=revision){if(closed||revision!==expected||auth.currentUser?.uid!==uid)throw Error('account-changed');}
 async function invoke(name,payload){
  const stamp=revision;check(stamp);
  const data=(await fnSDK.httpsCallable(functions,name,{timeout:30000})(payload)).data;
  check(stamp);return data;
 }
 return {
  watchInvalidated(fn){listeners.add(fn);if(closed)fn();return()=>listeners.delete(fn);},
  close(){closed=true;revision++;unsubscribe();listeners.clear();},
  async receipt(id){
   if(!ids.includes(id))throw Error('invalid-assessment');
   const stamp=revision;check(stamp);
   const fs=await import('https://www.gstatic.com/firebasejs/'+SDK+'/firebase-firestore.js');
   check(stamp);
   const db=fs.getFirestore(app);
   const snap=await fs.getDocFromServer(fs.doc(db,'blackboxUsers',uid,'verifiedPurpleAssessments',id));
   check(stamp);
   return snap.exists()?parsePurpleReceipt(snap.data(),id):null;
  },
  async begin(id){if(!ids.includes(id))throw Error('invalid-assessment');return parsePurpleSession(await invoke('beginVerifiedPurpleAssessment',{assessmentId:id}),id);},
  async submit(session,responses){
   const id=session?.challenge?.assessmentId;
   if(!ids.includes(id)||!uuid(session.sessionId)||Date.now()>=session.expiresAtMs||
    !Array.isArray(responses)||responses.length!==3||!session.challenge.tasks.every(t=>responses.filter(r=>exact(r,['taskId','answer'])&&r.taskId===t.id&&text(r.answer,160)).length===1))throw Error('invalid-submission');
   return parsePurpleResult(await invoke('submitVerifiedPurpleAssessment',{assessmentId:id,sessionId:session.sessionId,responses}),id);
  }
 };
}
