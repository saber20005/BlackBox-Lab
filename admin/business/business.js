import {accountConfig} from "../../account-config.js";
const el=id=>document.getElementById(id),status=el("business-status"),panel=el("business-panel"),refresh=el("business-refresh");
let auth,read,epoch=0,busy=false,active=true;
const available=()=>active&&!document.hidden&&navigator.onLine!==false;
const number=v=>Number.isSafeInteger(v)&&v>=0?v.toLocaleString("ar-JO"):"غير متاح";
function cards(id,values){
 el(id).replaceChildren(...values.map(([name,value])=>{
  const card=document.createElement("article"),label=document.createElement("span"),strong=document.createElement("strong");
  label.textContent=name;strong.textContent=value;card.append(label,strong);return card;
 }));
}
function render(m){
 const member=m?.memberships,cloud=m?.cloudControl;
 cards("membership-grid",[["سجلات العضوية",number(member?.records)],["سجلات فوترة صالحة",number(member?.validBillingRecords)],["غير فعالة أو غير صالحة",number(member?.inactiveOrInvalid)],["صلاحيات Pro الفعالة",number(member?.activeEntitlements)],["حالة البيع",m?.release==="not-for-sale"?"غير متاح للبيع":m?.release==="live"?"مفعّل":"غير متاح"]]);
 const lifecycle=m?.membershipLifecycle;
 cards("lifecycle-grid",[["سجل نشط وصالح",number(lifecycle?.active)],["منتهي",number(lifecycle?.expired)],["ملغى",number(lifecycle?.canceled)],["متأخر في الدفع",number(lifecycle?.pastDue)],["مسترد",number(lifecycle?.refunded)],["تجريبي",number(lifecycle?.trialing)],["غير معروف أو غير صالح",number(lifecycle?.unknown)],["ينتهي خلال 7 أيام",number(lifecycle?.expiresWithin7Days)],["ينتهي خلال 30 يومًا",number(lifecycle?.expiresWithin30Days)],["إلغاء مجدول عند الانتهاء",number(lifecycle?.scheduledCancellation)]]);
 cards("cloud-grid",[["محجوزة",number(cloud?.reserved)],["قيد التجهيز",number(cloud?.provisioning)],["جاهزة في طبقة التحكم",number(cloud?.ready)],["قيد الإزالة",number(cloud?.closing)],["منتهية بانتظار التنظيف",number(cloud?.expired)],["سعة التجربة",number(cloud?.capacity)],["تشغيل Linux الفعلي","غير موثّق"]]);
 cards("billing-grid",[["الإيرادات","غير متاح"],["ساعات التشغيل الفعلية","غير متاح"],["مصدر الفوترة",m?.billingStatus==="not-configured"?"غير مهيأ":"غير متاح"]]);
 const t=Date.parse(m?.asOf);el("business-asof").textContent=Number.isFinite(t)?"آخر قراءة: "+new Date(t).toLocaleString("ar-JO",{timeZone:"Asia/Amman"}):"";
}
function clear(){epoch++;busy=false;panel.hidden=true;refresh.disabled=true;render(null);}
function current(run,user){return epoch===run&&available()&&auth.currentUser?.uid===user.uid;}
async function load(user){
 clear();if(!available())return;
 if(!user){status.textContent="سجّل الدخول بحساب إداري من الصفحة الرئيسية.";return;}
 const run=epoch;busy=true;status.textContent="جارٍ التحقق من صلاحية المدير...";
 try{
  const token=await user.getIdTokenResult(true);
  if(!current(run,user))return;
  if(token.claims.admin!==true){status.textContent="وصول مرفوض: حساب غير إداري.";return;}
  const reply=await read({});
  if(!current(run,user))return;
  if(!["ready","data_source_not_configured"].includes(reply.data?.status))throw Error("invalid-response");
  const metrics=reply.data.status==="ready"?reply.data.metrics:null;
  if(reply.data.status==="ready"&&metrics?.schemaVersion!==1)throw Error("invalid-response");
  render(metrics);panel.hidden=false;status.textContent=metrics?"بيانات تجميعية من الخادم":"مصدر البيانات التجارية غير مفعّل بعد.";
 }catch(error){
  if(!current(run,user))return;
  status.textContent=error?.code==="functions/permission-denied"?"وصول مرفوض: الصلاحية غير معتمدة.":"تعذّر قراءة البيانات التجارية من الخادم.";
 }finally{if(run===epoch){busy=false;refresh.disabled=false;}}
}
function resume(){if(auth&&available()&&!busy)void load(auth.currentUser);}
async function init(){
 if(!accountConfig.enabled||!accountConfig.grading?.appCheckSiteKey)throw Error("not-configured");
 const [a,u,c,f]=await Promise.all(["app","auth","app-check","functions"].map(n=>import("https://www.gstatic.com/firebasejs/12.18.0/firebase-"+n+".js")));
 const app=a.getApps().find(x=>x.name==="blackbox-accounts")??a.initializeApp(accountConfig.firebase,"blackbox-accounts");
 c.initializeAppCheck(app,{provider:new c.ReCaptchaEnterpriseProvider(accountConfig.grading.appCheckSiteKey),isTokenAutoRefreshEnabled:true});
 auth=u.getAuth(app);read=f.httpsCallable(f.getFunctions(app,"us-central1"),"getAdminBusinessMetrics");
 refresh.addEventListener("click",resume);u.onAuthStateChanged(auth,user=>void load(user));
 document.addEventListener("visibilitychange",()=>document.hidden?clear():resume());
 window.addEventListener("pagehide",()=>{active=false;clear();});
 window.addEventListener("pageshow",()=>{active=true;resume();});
 window.addEventListener("offline",()=>{clear();status.textContent="الاتصال غير متاح؛ تم إخفاء البيانات.";});
 window.addEventListener("online",resume);setInterval(resume,30000);
}
void init().catch(()=>{status.textContent="تعذّر تهيئة جلسة الإدارة. تحقق من الاتصال وإعداد App Check.";});
