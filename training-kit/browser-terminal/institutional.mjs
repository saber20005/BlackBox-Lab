// This module is imported only when the independent staging gate is enabled.
const SDK='12.18.0';
const idOK=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(id);
export function acceptAttempt(data,scenario,states){
 if(data?.schemaVersion!==1||data.role!=='student'||data.scenario!==scenario||!states.includes(data.state)||data.provenance!=='student-authored-unverified-execution'||!Number.isSafeInteger(data.deadlineMs))throw Error('attempt mismatch');
 return data;
}
export async function makeInstitutionalClient(config){
 if(config?.institutionalPilot?.enabled!==true||config.firebase?.projectId!=='black-box-lab'||!config.grading?.appCheckSiteKey||config.emulators)throw Error('pilot disabled');
 const [appSdk,authSdk,checkSdk,functionsSdk]=await Promise.all(['app','auth','app-check','functions'].map(name=>import('https://www.gstatic.com/firebasejs/'+SDK+'/firebase-'+name+'.js')));
 const app=appSdk.getApps().find(a=>a.name==='blackbox-accounts')??appSdk.initializeApp(config.firebase,'blackbox-accounts');
 if(app.options.projectId!=='black-box-lab')throw Error('project mismatch');
 const auth=authSdk.getAuth(app);await auth.authStateReady();
 const user=auth.currentUser;if(!user)throw Error('sign in first');
 try{checkSdk.getAppCheck(app);}catch{checkSdk.initializeAppCheck(app,{provider:new checkSdk.ReCaptchaEnterpriseProvider(config.grading.appCheckSiteKey),isTokenAutoRefreshEnabled:true});}
 const invoke=functionsSdk.httpsCallable(functionsSdk.getFunctions(app,'us-central1'),'institutionalPilotAttempt',{timeout:30000});
 const assertUser=()=>{if(auth.currentUser!==user)throw Error('account changed');};
 return {assertUser,watch:callback=>authSdk.onAuthStateChanged(auth,current=>{if(current!==user)callback();}),async call(data){assertUser();if(!idOK(data.attemptId))throw Error('invalid attempt');const response=await invoke(data);assertUser();return response.data;}};
}
export function mountInstitutionalPanel({config,scenario,findings,isSubmitted,resetButton,makeClient=makeInstitutionalClient}){
 const panel=document.querySelector('#institutional-panel'),id=panel.querySelector('#institutional-attempt'),start=panel.querySelector('#institutional-start'),send=panel.querySelector('#institutional-send'),consent=panel.querySelector('#institutional-consent'),status=panel.querySelector('#institutional-status');
 panel.hidden=false;
 let client=null,attempt=null,busy=false,invalidated=false,saved=false,pendingReport=null;
 const eligible=()=>!busy&&!invalidated&&!!attempt&&!saved&&isSubmitted();
 const update=()=>{
  start.disabled=busy||invalidated||!!attempt;
  id.disabled=start.disabled;
  consent.disabled=!eligible();
  if(!attempt||saved||invalidated||!isSubmitted())consent.checked=false;
  send.disabled=!eligible()||!consent.checked;
  resetButton.disabled=busy||pendingReport!==null;
 };
 const fail=()=>{invalidated=true;pendingReport=null;consent.checked=false;status.textContent='تغيّر الحساب. أعد تحميل الصفحة بعد التأكد من الهوية؛ لا ترسل تقرير حساب آخر.';update();};
 const operate=async fn=>{if(busy||invalidated)return;busy=true;update();try{await fn();}catch{if(!invalidated)status.textContent=pendingReport!==null?'لم يؤكد الخادم التسليم. أعد محاولة إرسال التقرير نفسه دون تغييره، أو أعد فتح المحاولة للتحقق من الإيصال.':'لم يؤكد الخادم العملية. تحقق من تسجيل الدخول والتكليف ثم أعد المحاولة.';}finally{busy=false;update();}};
 const markSaved=result=>{
  if(result.blackbox?.executionVerified!==false)throw Error('invalid receipt');
  saved=true;pendingReport=null;consent.checked=false;
  status.textContent=result.state==='expired'?'تقرير BLACKBOX محفوظ، لكن انتهى وقت المحاولة. راجع المركز.':'تقرير BLACKBOX محفوظ خادميًا. استخدم رقم المحاولة نفسه في التحقيق المؤسسي في CyberTrace. هذا ليس إثبات تنفيذ المختبر.';
 };
 start.addEventListener('click',()=>void operate(async()=>{
  const value=id.value.trim();if(!idOK(value))throw Error('invalid attempt');
  if(!client){client=await makeClient(config);if(invalidated)return;client.watch(fail);}
  const read=await client.call({action:'read',attemptId:value});
  if(invalidated)return;
  if(read?.schemaVersion!==1||read.role!=='student'||read.scenario!==scenario||read.provenance!=='student-authored-unverified-execution')throw Error('assignment mismatch');
  if(['blackbox_submitted','submitted','graded','expired'].includes(read.state)){
   markSaved(acceptAttempt(read,scenario,['blackbox_submitted','submitted','graded','expired']));
   attempt=value;return;
  }
  if(read.state==='not_started'){
   if(!confirm('بدء المحاولة المؤسسية الآن؟ سيحدد الخادم موعد انتهائها.'))return;
  }else if(read.state!=='started')throw Error('assignment mismatch');
  const result=acceptAttempt(await client.call({action:'start',attemptId:value}),scenario,['started','blackbox_submitted','submitted','graded','expired']);
  if(invalidated)return;
  if(result.state!=='started')markSaved(result);
  else status.textContent='تم تأكيد المحاولة. أكمل التقرير المحلي ثم أرسله بموافقتك.';
  attempt=value;
 }));
 send.addEventListener('click',()=>{
  if(!eligible()||!consent.checked)return;
  const report=pendingReport??findings.value;
  pendingReport=report;
  consent.checked=false;
  void operate(async()=>{
   const result=acceptAttempt(await client.call({action:'blackbox',attemptId:attempt,report,consent:true}),scenario,['blackbox_submitted','submitted','graded','expired']);
   if(!invalidated)markSaved(result);
  });
 });
 consent.addEventListener('change',update);update();
 return {refresh:update,beforeReset(){
  if(busy||pendingReport!==null)return false;
  consent.checked=false;return true;
 }};
}
