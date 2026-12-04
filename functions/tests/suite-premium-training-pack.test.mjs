import test from 'node:test';
import assert from 'node:assert/strict';
import {createPremiumSocAssessment,premiumResultKey} from '../suite-premium-assessment.js';
import {createPremiumReportReader} from '../suite-premium-report.js';
// Public synthetic rehearsal fixtures. Never provision these rubrics as paid production exams.
const pack=[
 {id:'PRO-SOC-002',title:'Identity incident — correlated sign-ins',brief:'راجع السجلات الاصطناعية لتمييز دخول طبيعي من حادثة هوية وتحديد نطاق الاحتواء.',
 evidence:['08:00 AUTH user=analyst-a source=192.0.2.10 result=success mfa=approved','08:03 AUTH user=analyst-b source=198.51.100.7 result=failed count=9','08:04 AUTH user=analyst-b source=198.51.100.7 result=success mfa=approved','08:06 IAM user=analyst-b action=mail-forward destination=external.example','08:08 AUDIT analyst-a action=read-dashboard'],
 tasks:[['account','حدد الحساب الذي يحتاج إلى التحقيق (اسم الحساب).','analyst-b'],['source','حدد عنوان المصدر المشبوه من السجل.','198.51.100.7'],['failures','كم محاولة فاشلة سجلت قبل الدخول؟','9'],['change','ما إجراء IAM المشبوه (action كما في الدليل)؟','mail-forward'],['contain','اختر الإجراء الأول: revoke-sessions أو delete-logs أو ignore.','revoke-sessions']]},
 {id:'PRO-SOC-003',title:'Data exposure — audit trail',brief:'حلل سجل تخزين وهمي وحدد الحدث والهوية ونطاق المراجعة دون لمس أي نظام خارجي.',
 evidence:['10:00 STORAGE actor=backup-job object=demo/archive result=allowed bytes=2048','10:05 IAM actor=service-reader action=policy-change visibility=public object=demo/reports','10:06 STORAGE actor=anonymous object=demo/reports result=allowed bytes=4096','10:07 STORAGE actor=anonymous object=demo/reports result=allowed bytes=8192','10:09 STORAGE actor=anonymous object=demo/private result=denied bytes=0'],
 tasks:[['actor','حدد الهوية التي غيّرت سياسة الوصول.','service-reader'],['object','ما المسار الذي تعرض للوصول العام؟','demo/reports'],['visibility','ما قيمة visibility بعد التغيير؟','public'],['bytes','ما إجمالي البايتات المنقولة بنجاح بواسطة anonymous؟','12288'],['contain','اختر الاحتواء: remove-public-access أو erase-audit أو ignore.','remove-public-access']]}
];
function fixture(){
 const docs=new Map([['suiteMemberships/alice',{testAllowed:true}],['suiteMemberships/bob',{testAllowed:true}]]);
 for(const p of pack){
  const meta={schemaVersion:1,version:1,enabled:true,reviewed:true};
  docs.set('suitePremiumSoc/'+p.id,{...meta,id:p.id,title:p.title,brief:p.brief,evidence:p.evidence,tasks:p.tasks.map(([id,prompt])=>({id,prompt}))});
  docs.set('suitePremiumSocRubrics/'+p.id,{...meta,scenarioId:p.id,answers:Object.fromEntries(p.tasks.map(([id,,answer])=>[id,[answer]]))});
 }
 const db={doc:path=>path,runTransaction:fn=>fn({get:async path=>({exists:docs.has(path),data:()=>structuredClone(docs.get(path))}),set:(k,v)=>docs.set(k,v),create:(k,v)=>{if(docs.has(k))throw Error('exists');docs.set(k,v);},update:(k,v)=>docs.set(k,{...docs.get(k),...v})})};
 return {db,docs};
}
const clock=()=>Date.parse('2026-12-04T12:00:00Z');
const authorize=m=>m?.testAllowed===true;
const responses=p=>p.tasks.map(([taskId,,answer])=>({taskId,answer}));
test('two realistic exercises have independent scores, shared account quota, and owner-only reports',async()=>{
 const {db,docs}=fixture(),service=createPremiumSocAssessment(db,{clock,authorize}),report=createPremiumReportReader(db,{clock,authorize});
 await assert.rejects(createPremiumReportReader(db,{clock})('alice'),/premium-access-denied/);
 await assert.rejects(createPremiumSocAssessment(db,{clock}).begin('alice',pack[0].id),/premium-access-denied/);
 const a=await service.begin('alice',pack[0].id),b=await service.begin('alice',pack[1].id);
 assert(!JSON.stringify(a.challenge).includes('"answers"'));
 await assert.rejects(service.submit('alice',pack[1].id,a.sessionId,responses(pack[1])),/premium-session-unavailable/);
 assert.equal((await service.submit('alice',pack[0].id,a.sessionId,responses(pack[0]))).score,100);
 assert.equal((await service.submit('alice',pack[1].id,b.sessionId,responses(pack[1]).map((v,i)=>i===0?{...v,answer:'wrong'}:v))).score,80);
 assert.notEqual(premiumResultKey('alice',pack[0].id),premiumResultKey('alice',pack[1].id));
 const r=await report('alice');assert.equal(r.availableScenarios,2);assert.equal(r.assessedScenarios,2);assert.equal(r.averageBestScore,90);assert.equal(r.credentialEligible,false);
 assert.equal((await report('bob')).assessedScenarios,0);assert.equal((await report('bob')).averageBestScore,null);
 assert(!JSON.stringify(r).includes('alice'));assert(!JSON.stringify(r).includes('"answers"'));
 docs.set('suiteMemberships/alice',{testAllowed:false});await assert.rejects(report('alice'),/premium-access-denied/);
 docs.set('suiteMemberships/alice',{testAllowed:true});
 const key='suitePremiumSocResults/'+premiumResultKey('alice',pack[0].id);
 const saved=docs.get(key);docs.set(key,{...saved,uid:'bob'});await assert.rejects(report('alice'),/premium-report-invalid-result/);
 docs.set(key,{...saved,version:2});assert.equal((await report('alice')).scenarios.find(s=>s.id===pack[0].id).status,'version-changed');
 for(let i=0;i<3;i++)await service.begin('alice',pack[i%2].id);
 await assert.rejects(service.begin('alice',pack[1].id),/premium-quota/);
});
