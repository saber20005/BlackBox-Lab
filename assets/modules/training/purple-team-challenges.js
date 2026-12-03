// Deterministic public practice questions. Never a trusted award or proof of execution.
const bank = [
 ["PT-001","practical","sql-table","ما اسم الجدول الذي تسمح ضوابط المختبر بقراءته؟","products",["راجع أحداث search في ملف JSONL.","اقرأ قيمة الحقل table في حدث البحث."],"استعلامات البحث مقيّدة بجدول المنتجات."],
 ["PT-001","practical","sql-denial","ما قيمة outcome عند محاولة قراءة جدول العملاء؟","denied",["ابحث عن حدث access_control.","اقرأ outcome في السطر الخاص بجدول customers."],"رفض القراءة يوضح تطبيق أقل الصلاحيات في هذا النموذج."],
 ["PT-001","practical","sql-empty","كم سجلًا أعاد الطلب local-003؟","0",["قارن أحداث search الثلاثة.","اقرأ rows في حدث local-003."],"البحث عن منتج غير موجود يعيد صفرًا."],
 ["PT-001","defensive","sql-request","ما معرّف الطلب الذي يربط أحداث التطبيق وقاعدة البيانات؟","req-7284",["قارن حقل id في query_trace وquery_audit.","اختر المعرّف المشترك لا عنوان IP."],"المعرّف يربط سلسلة أحداث الطلب نفسه."],
 ["PT-001","defensive","sql-rows","كم سجل عميل أُعيد وفق response_audit؟","18400",["راجع نوع السجلات في response_audit.","أدخل قيمة records كعدد."],"تحدد السجلات نطاق البيانات المعادة في هذا السيناريو فقط."],
 ["PT-001","defensive","sql-principal","ما اسم حساب قاعدة البيانات المذكور في query_audit؟","catalog_reader",["ابحث عن حدث query_audit.","اقرأ الحقل principal."],"صلاحيات هذا الحساب تحتاج إلى مراجعة وفق مبدأ أقل الصلاحيات."],
 ["PT-002","practical","session-count","كم جلسة أُبطلت للحساب التدريبي؟","2",["راجع حدث revocation.","اقرأ قيمة revoked."],"إبطال جميع جلسات الحساب يمنع استمرار الوصول القديم والجديد."],
 ["PT-002","practical","session-other","ما معرّف الجلسة غير المتأثرة التي بقي الوصول بها مسموحًا؟","other-user",["قارن أحداث access_check.","اختر الجلسة التي تحمل allowed=true."],"يجب ألا يؤدي احتواء حساب إلى تعطيل حساب آخر."],
 ["PT-002","practical","session-old","ما قيمة allowed للجلسة old-employee بعد الاحتواء؟","false",["راجع access_check لا baseline.","اكتب القيمة المنطقية بالإنجليزية."],"الجلسة السابقة لا تسمح بالوصول بعد الإبطال في النموذج."],
 ["PT-002","defensive","identity-denied","كم مرة رُفض MFA قبل نجاحه في سجل الحادثة؟","2",["عد أحداث mfa_denied فقط.","لا تحسب mfa_prompt_sent."],"الرفض المتكرر ثم النجاح يستدعي التحقق والاحتواء."],
 ["PT-002","defensive","identity-time","ما توقيت حدث mfa_success؟ (HH:MM:SS)","10:42:33",["اقرأ الطابع الزمني لحدث mfa_success.","استخدم تنسيق الساعة والدقيقة والثانية."],"ترتيب الأحداث يدعم الاشتباه لكنه لا يثبت هوية الشخص."],
 ["PT-002","defensive","identity-file","ما اسم الملف الذي نُزّل بعد المصادقة؟","payroll_2026.xlsx",["راجع حدث file-service.","اقرأ قيمة file مع امتدادها."],"النشاط اللاحق يساعد على تحديد ما ينبغي التحقق من أثره."]
].map(([lab,side,id,prompt,answer,hints,explanation])=>Object.freeze({lab,side,id,prompt,answer,hints:Object.freeze(hints),explanation}));
export function challengesFor(lab,side){
 return Object.freeze(bank.filter(q=>q.lab===lab&&q.side===side).map(({id,prompt})=>Object.freeze({id,prompt})));
}
export function newChallengeState(){return Object.freeze({attempts:0,hints:0,solved:false,feedback:""});}
function question(id){return bank.find(q=>q.id===id);}
function stateFor(state,q){
 if(!q||!state||!Number.isSafeInteger(state.attempts)||state.attempts<0||
 !Number.isInteger(state.hints)||state.hints<0||state.hints>q.hints.length||typeof state.solved!=="boolean")throw Error("Invalid challenge state");
}
export function revealChallengeHint(id,state){
 const q=question(id);stateFor(state,q);
 return state.solved||state.hints>=q.hints.length?state:Object.freeze({...state,hints:state.hints+1});
}
export function challengeHints(id,state){
 const q=question(id);stateFor(state,q);return q.hints.slice(0,state.hints);
}
function normalize(value){
 return value.trim().toLowerCase().replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776));
}
export function submitChallenge(id,state,input){
 const q=question(id);stateFor(state,q);
 if(state.solved)return state;
 if(typeof input!=="string"||input.length>160||!input.trim())return Object.freeze({...state,feedback:"invalid"});
 const solved=normalize(input)===q.answer;
 return Object.freeze({...state,attempts:Math.min(state.attempts+1,1000000),solved,feedback:solved?"correct":"incorrect"});
}
export function challengeExplanation(id,state){
 const q=question(id);stateFor(state,q);return state.solved?q.explanation:"";
}
