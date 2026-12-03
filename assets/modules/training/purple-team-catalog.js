// Shared public curriculum. No accounts, credentials, grading or progress writes.
export const PURPLE_LABS = Object.freeze([
  {id:"PT-001",title:"اختبار ضوابط SQL والتحقيق في تسريب البيانات",category:"web",difficulty:"intermediate",minutes:35,script:"pt-001-control-lab.py",evidence:"pt-001-incident.txt",caseId:"INC-1101",
   objectives:["اختبار الاستعلامات ذات المعاملات على بيانات اصطناعية","التحقق من رفض الوصول إلى جدول العملاء","ربط أحداث التطبيق وقاعدة البيانات وتحديد نطاق الأثر"]},
  {id:"PT-002",title:"احتواء جلسات الهوية والتحقيق في دخول مشبوه",category:"identity",difficulty:"beginner",minutes:25,script:"pt-002-session-lab.py",evidence:"pt-002-incident.txt",caseId:"INC-0417",
   objectives:["تجربة إبطال جلسات حساب تدريبي داخل نموذج محلي","التحقق من استمرار وصول حساب غير متأثر","ربط سجلات الدخول وMFA والتنزيل وتحديد حدود الاستنتاج"]}
].map(lab=>Object.freeze({...lab,objectives:Object.freeze(lab.objectives)})));
export function getPurpleLab(id) { return PURPLE_LABS.find(lab=>lab.id===id)??null; }
export function filterPurpleLabs({category="",difficulty="",query=""}={}) {
  const term=String(query).trim().toLowerCase();
  return PURPLE_LABS.filter(lab=>(!category||lab.category===category)&&(!difficulty||lab.difficulty===difficulty)&&
    (!term||[lab.id,lab.title,lab.category,lab.caseId,...lab.objectives].join(" ").toLowerCase().includes(term)));
}
export function purpleLabURL(id) {
  const lab=getPurpleLab(id); if(!lab) throw new Error("Unknown training lab");
  const url=new URL("https://blackboxlab.dev/training-kit/purple-team/index.html");
  url.searchParams.set("lab",lab.id);return url.href;
}
export function purpleCaseURL(id) {
  const lab=getPurpleLab(id); if(!lab) throw new Error("Unknown training lab");
  const url=new URL("https://www.cybertracelab.dev/");
  url.searchParams.set("case",lab.caseId);return url.href;
}
