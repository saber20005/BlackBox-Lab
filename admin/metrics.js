import {accountConfig} from '../account-config.js';
const SDK='12.18.0', status=document.getElementById('status'), panel=document.getElementById('panel'), grid=document.getElementById('metrics'), refresh=document.getElementById('refresh'), asof=document.getElementById('asof');
const cards=[['إجمالي الحسابات','totalAccounts'],['الحسابات الجديدة اليوم','accountsCreatedToday'],['حسابات دخلت اليوم','accountsLastSignedInToday'],['حسابات دخلت خلال 7 أيام','accountsLastSignedIn7d'],['حسابات دخلت خلال 30 يومًا','accountsLastSignedIn30d'],['حسابات مرتبطة بـGoogle','googleLinkedAccounts'],['حسابات مرتبطة بالبريد وكلمة المرور','passwordLinkedAccounts'],['الحسابات المعطّلة','disabledAccounts'],['عمليات الدخول اليوم','loginEventsToday']];
let generation=0, auth, read, activeRun=null, lastStart=-Infinity, pageActive=true;
const RECHECK_MS=30000;
function clearPanel(){generation++;activeRun=null;panel.hidden=true;render(null);refresh.disabled=true;}
function canRead(){return pageActive&&!document.hidden&&navigator.onLine!==false;}
function recheck(force=false){if(!auth||!canRead()||activeRun!==null)return;if(!force&&Date.now()-lastStart<1000)return;void load(auth.currentUser,force);}
function resume(){recheck(true);}
function isCurrent(run,user){return run===generation&&canRead()&&auth.currentUser?.uid===user.uid;}
function render(metrics){grid.replaceChildren();for(const [label,key] of cards){const card=document.createElement('article'), title=document.createElement('span'), value=document.createElement('strong');title.textContent=label;value.textContent=Number.isSafeInteger(metrics?.[key])?metrics[key].toLocaleString('ar-JO'):'غير متاح';card.append(title,value);grid.append(card);}asof.textContent=metrics?.asOf?'آخر قراءة: '+new Date(metrics.asOf).toLocaleString('ar-JO',{timeZone:'Asia/Amman'}):'';}
async function load(user,forceToken=false){clearPanel();if(!canRead())return;const run=++generation;activeRun=run;lastStart=Date.now();
  if(!user){activeRun=null;status.textContent='سجّل الدخول بحساب إداري من الصفحة الرئيسية أولًا.';return;}
  status.textContent='جارٍ التحقق من صلاحية المدير...';
  try{const token=await user.getIdTokenResult(forceToken);
    if(!isCurrent(run,user))return;
    if(token.claims.admin!==true){status.textContent='وصول مرفوض: حساب غير إداري.';return;}
    status.textContent='جارٍ قراءة البيانات من الخادم...';
    const reply=await read({});
    if(!isCurrent(run,user))return;
    const metrics=reply.data?.status==='ready'?reply.data.metrics:null;render(metrics);panel.hidden=false;
    status.textContent=metrics?'بيانات من الخادم — توقيت الأردن':'مصدر الإحصائيات غير مفعّل بعد.';
  }catch(error){if(!isCurrent(run,user))return;panel.hidden=true;render(null);status.textContent=error?.code==='functions/permission-denied'?'وصول مرفوض: الصلاحية غير معتمدة على الخادم.':'تعذّر قراءة الإحصائيات من الخادم. أعد فتح الصفحة.';}
  finally{if(run===generation){activeRun=null;refresh.disabled=false;}}
}
async function init(){if(!accountConfig.enabled||!accountConfig.grading?.appCheckSiteKey)throw Error('not-configured');
  const [appSDK,authSDK,appCheckSDK,functionsSDK]=await Promise.all(['app','auth','app-check','functions'].map(name=>import('https://www.gstatic.com/firebasejs/'+SDK+'/firebase-'+name+'.js')));
  const app=appSDK.getApps().find(a=>a.name==='blackbox-accounts')??appSDK.initializeApp(accountConfig.firebase,'blackbox-accounts');
  appCheckSDK.initializeAppCheck(app,{provider:new appCheckSDK.ReCaptchaEnterpriseProvider(accountConfig.grading.appCheckSiteKey),isTokenAutoRefreshEnabled:true});
  auth=authSDK.getAuth(app);
  read=functionsSDK.httpsCallable(functionsSDK.getFunctions(app,'us-central1'),'getAdminAuthMetrics');
  refresh.addEventListener('click',()=>recheck(true));
  authSDK.onAuthStateChanged(auth,user=>void load(user,true));
  document.addEventListener('visibilitychange',()=>{if(document.hidden)clearPanel();else resume();});
  window.addEventListener('pagehide',()=>{pageActive=false;clearPanel();});
  window.addEventListener('pageshow',()=>{pageActive=true;resume();});
  window.addEventListener('focus',()=>recheck());
  window.addEventListener('offline',()=>{clearPanel();status.textContent='الاتصال غير متاح؛ تم إخفاء الإحصائيات.';});
  window.addEventListener('online',resume);
  setInterval(()=>recheck(),RECHECK_MS);
}
void init().catch(()=>{status.textContent='تعذّر تهيئة لوحة الإدارة. راجع إعداد App Check والاتصال.';});
