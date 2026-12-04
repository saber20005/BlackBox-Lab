import {accountConfig} from '../../../account-config.js';
// Display only. Never use this result to authorize access or store entitlements.
export function parseMembership(value,now=Date.now()){
 const fields=['schemaVersion','plan','active','features','expiresAt'];
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==fields.length||!fields.every(k=>Object.hasOwn(value,k))||value.schemaVersion!==1||!Array.isArray(value.features))throw Error('invalid-membership');
 if(value.plan==='free'&&value.active===false&&value.features.length===0&&value.expiresAt===null)return {active:false,expiresAt:null};
 // This pre-launch page deliberately rejects unexpected active responses.
 throw Error('unexpected-membership-before-launch');
}
const root=typeof document==='undefined'?null:document.getElementById('personal-membership');
if(root){
 const status=document.getElementById('personal-status'),button=document.getElementById('personal-check');
 let clientPromise,epoch=0,busy=false,visible=true,unsubscribe;
 const available=()=>visible&&!document.hidden&&navigator.onLine!==false;
 function clear(message){epoch++;busy=false;status.textContent=message;button.disabled=!available();}
 async function getClient(){
  if(!accountConfig.enabled||!accountConfig.grading?.appCheckSiteKey||accountConfig.firebase?.projectId!=='black-box-lab'||accountConfig.emulators)throw Error('not-configured');
  if(!clientPromise)clientPromise=(async()=>{
   const [a,u,c,f]=await Promise.all(['app','auth','app-check','functions'].map(n=>import('https://www.gstatic.com/firebasejs/12.18.0/firebase-'+n+'.js')));
   const app=a.getApps().find(x=>x.name==='blackbox-accounts')??a.initializeApp(accountConfig.firebase,'blackbox-accounts');
   if(app.options.projectId!==accountConfig.firebase.projectId)throw Error('wrong-project');
   const auth=u.getAuth(app);
   await auth.authStateReady();
   try{c.getAppCheck(app);}catch{c.initializeAppCheck(app,{provider:new c.ReCaptchaEnterpriseProvider(accountConfig.grading.appCheckSiteKey),isTokenAutoRefreshEnabled:true});}
   // The first observer callback establishes the current session, not a change.
   let observed=auth.currentUser?.uid??null;
   unsubscribe=u.onAuthStateChanged(auth,user=>{
    const uid=user?.uid??null;
    if(uid!==observed){observed=uid;clear('تغيّر الحساب. أعد فحص عضويتك.');}
   });
   return {auth,read:f.httpsCallable(f.getFunctions(app,'us-central1'),'getSuiteMembership',{timeout:30000})};
  })().catch(error=>{unsubscribe?.();clientPromise=undefined;throw error;});
  return clientPromise;
 }
 async function check(){
  if(busy||!available())return;
  const run=++epoch;busy=true;button.disabled=true;status.textContent='جارٍ التحقق من الخادم...';
  try{
   const client=await getClient();
   if(run!==epoch||!available())return;
   const uid=client.auth.currentUser?.uid;
   if(!uid){status.textContent='سجّل الدخول إلى BLACKBOX أولًا ثم أعد الفحص.';return;}
   const reply=await client.read({});
   if(run!==epoch||!available()||client.auth.currentUser?.uid!==uid)return;
   parseMembership(reply.data);
   status.textContent='أكد الخادم عدم وجود صلاحية Pro مفعّلة لهذا الحساب حاليًا. التدريب المجاني مستمر.';
  }catch{if(run===epoch&&available())status.textContent='تعذّر التحقق من العضوية. لا يمكن اعتماد أي صلاحية من هذه النتيجة.';}
  finally{if(run===epoch){busy=false;button.disabled=!available();}}
 }
 button.addEventListener('click',()=>void check());
 document.addEventListener('visibilitychange',()=>clear(document.hidden?'تم إخفاء نتيجة الفحص.':'اضغط للتحقق من عضويتك مجددًا.'));
 window.addEventListener('offline',()=>clear('الاتصال غير متاح. لا توجد نتيجة عضوية مؤكدة.'));
 window.addEventListener('online',()=>clear('عاد الاتصال. أعد الفحص.'));
 window.addEventListener('pagehide',()=>{visible=false;clear('تم إخفاء نتيجة الفحص.');});
 window.addEventListener('pageshow',()=>{visible=true;clear('اضغط للتحقق من عضويتك.');});
 root.hidden=false;button.disabled=!available();
}
