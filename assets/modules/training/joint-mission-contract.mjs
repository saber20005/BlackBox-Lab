// JM-001: public training contract, not a credential or a progress store.
// Existing PT-002/INC-0417 are independent synthetic exercises, not a live shared incident.
import {getPurpleLab,purpleLabURL,purpleCaseURL} from './purple-team-catalog.js';
const freezeRows = rows => Object.freeze(rows.map(row=>Object.freeze(row)));
const lab=getPurpleLab('PT-002');
if(!lab || lab.caseId!=='INC-0417') throw new Error('JM-001 catalog mismatch');
export const JOINT_MISSION=Object.freeze({
 id:'JM-001',version:1,title:'Operation: Silent Breach — عملية الاختراق الصامت',
 difficulty:'beginner',labId:lab.id,caseId:lab.caseId,
 scope:'تمرين اصطناعي معزول؛ لا تستهدف أي نظام أو حساب حقيقي. بيانات التحقيق ليست ناتج تشغيل المختبر.',
 stages:freezeRows([
  {id:'brief',site:'blackbox',title:'استلام المهمة وتحديد النطاق',hint:'حدّد ما هو مصرح به وما لا يمكن استنتاجه.'},
  {id:'terminal',site:'blackbox',title:'قراءة سجل المصادقة في الطرفية',href:'https://blackboxlab.dev/training-kit/browser-terminal/index.html',hint:'ابحث عن أحداث FAILED ثم قارنها بالتسجيل الناجح.'},
  {id:'containment',site:'blackbox',title:'اختبار احتواء جلسة الهوية',href:purpleLabURL(lab.id),hint:'قارن الجلسة المتأثرة قبل الإبطال وبعده، وافحص الحساب غير المتأثر.'},
  {id:'evidence',site:'cybertrace',title:'جمع الأدلة وربطها',href:purpleCaseURL(lab.id),hint:'صنّف الأحداث بحسب مصدرها ووقتها؛ لا تخلط الأدلة مع الافتراضات.'},
  {id:'analysis',site:'cybertrace',title:'بناء فرضية وخط زمني',hint:'حدّد حدود الاستنتاج والقرائن التي قد تنقض فرضيتك.'},
  {id:'report',site:'blackbox',title:'التقرير النهائي والمراجعة',hint:'اكتب النطاق والأدلة والاستنتاج وإجراءات الاحتواء وحدود الثقة.'}
 ]),
 rubric:freezeRows([
  {id:'tools',max:30,essential:true},
  {id:'evidence',max:25,essential:true},
  {id:'analysis',max:25,essential:true},
  {id:'report',max:20,essential:true}
 ]),
 passMark:75
});
// Accept only an explicit training review. No reading or writing account state,
// XP, remote receipts, enrollment, certificates, or entitlement.
export function reviewJointMission(marks, stages) {
 if(!marks || typeof marks!=='object' || Array.isArray(marks) || ![Object.prototype,null].includes(Object.getPrototypeOf(marks))) throw new TypeError('Invalid marks');
 if(!stages || typeof stages!=='object' || Array.isArray(stages) || ![Object.prototype,null].includes(Object.getPrototypeOf(stages))) throw new TypeError('Invalid stages');
 const validMarks=new Set(JOINT_MISSION.rubric.map(r=>r.id));
 const validStages=new Set(JOINT_MISSION.stages.map(s=>s.id));
 if(Object.keys(marks).some(k=>!validMarks.has(k))||Object.keys(stages).some(k=>!validStages.has(k))) throw new TypeError('Unknown review field');
 let total=0;
 for(const row of JOINT_MISSION.rubric){
  const mark=Object.hasOwn(marks,row.id)?marks[row.id]:0;
  if(!Number.isInteger(mark)||mark<0||mark>row.max) throw new RangeError('Invalid mark');
  total+=mark;
 }
 let done=0, blocked=false;
 const steps=JOINT_MISSION.stages.map(s=>{
  const value=Object.hasOwn(stages,s.id)?stages[s.id]:false;
  if(typeof value!=='boolean')throw new TypeError('Explicit boolean stage required');
  // Later marks cannot skip an unfinished stage.
  const complete=!blocked&&value;
  if(complete)done++;else blocked=true;
  return Object.freeze({id:s.id,complete});
 });
 const allEssential=done===steps.length;
 return Object.freeze({total,max:100,done,stageCount:steps.length,next:steps.find(s=>!s.complete)?.id??null,passed:allEssential&&total>=JOINT_MISSION.passMark,verified:false,credentialEligible:false,steps:Object.freeze(steps)});
}
