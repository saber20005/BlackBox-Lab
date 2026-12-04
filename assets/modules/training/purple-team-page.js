import {mountPurpleAssessment} from "./purple-assessment-ui.js";
import {createPurpleRoom} from "./purple-room.js";
import {PURPLE_LABS,getPurpleLab,filterPurpleLabs,purpleCaseURL} from "./purple-team-catalog.js";
import {inspectPurpleEvidence,MAX_EVIDENCE_BYTES} from "./purple-team-engine.js";
import {mountPurpleBrowserLab,mountPurpleIncident,readPurpleSource} from "./purple-browser-workbench.js";
import {challengesFor,newChallengeState,revealChallengeHint,challengeHints,submitChallenge,challengeExplanation} from "./purple-team-challenges.js";
const el=id=>document.getElementById(id);
const labels={web:"الويب",identity:"الهوية",beginner:"مبتدئ",intermediate:"متوسط"};
const requested=new URLSearchParams(location.search).getAll("lab");
let current=(requested.length===1&&getPurpleLab(requested[0]))||PURPLE_LABS[0];
let generation=0;
const verified=mountPurpleAssessment(()=>current.id);
let artifactController;
function status(message,state=""){el("purple-status").textContent=message;el("purple-status").dataset.state=state;}
function reset(){generation++;el("purple-file").value="";status("لم يتم فحص ملف بعد.");}
function renderList(){
 const list=filterPurpleLabs({category:el("purple-category").value,difficulty:el("purple-difficulty").value,query:el("purple-search").value});
 el("purple-count").textContent=list.length+" مهمة مطابقة";
 const nodes=list.map(lab=>{
  const button=document.createElement("button");button.type="button";button.setAttribute("aria-pressed",String(lab.id===current.id));
  const title=document.createElement("strong");title.textContent=lab.title;
  const meta=document.createElement("span");meta.textContent=lab.id+" · "+labels[lab.difficulty]+" · "+lab.minutes+" دقيقة";
  button.append(title,meta);button.addEventListener("click",()=>{if(current.id!==lab.id){current=lab;renderLab();renderList();}el("purple-title").focus();});return button;
 });
 el("purple-list").replaceChildren(...nodes);
}
let stage=0,solvedCount=0,totalQuestions=0,roomState={completed:0,total:0};
const stageNames=["المهمة","التجهيز","التنفيذ","التحليل","التحقق","النتيجة"];
const nextNames=["جهّز المختبر","ابدأ التنفيذ","حلّل الأدلة","انتقل إلى الأسئلة","اعرض النتيجة",""];
const guidance={
 "PT-001":{brief:"أنت تراجع ضوابط الوصول في متجر تدريبي بعد حادثة تسريب بيانات. اختبر البحث الآمن ورفض قراءة جدول العملاء، ثم راجع سجل الحادثة المستقل.",execute:"جرّب أسماء المنتجات الثلاثة المذكورة في المحاكاة، ثم اختبر قراءة جدول العملاء. لاحظ rows و outcome في المخرجات.",analysis:"ابحث عن معرّفات الطلبات المتكررة وأحداث الوصول إلى البيانات، وحدد القرائن ذات الصلة."},
 "PT-002":{brief:"وصل تنبيه عن تسجيل دخول مشبوه. اختبر إبطال جلسات موظف تدريبي دون التأثير على مستخدم آخر، ثم حلّل سجل الحادثة.",execute:"افحص جلسة الموظف القديمة والجديدة، ثم أبطل جلساته وأعد فحصها. تأكد من حالة جلسة المستخدم الآخر.",analysis:"ابحث عن أحداث المصادقة والتنزيل، وحدد القرائن التي تدعم تفسيرك للحادثة."}
};
function updateFinish(){
 const practical=roomState.total>0&&roomState.completed===roomState.total;
 const knowledge=totalQuestions>0&&solvedCount===totalQuestions;
 el("purple-finish-status").textContent=(practical&&knowledge?"اكتملت مهمة التدريب المحلية":"المراجعة غير مكتملة")+" — الأهداف العملية: "+roomState.completed+" / "+roomState.total+" · الإجابات الصحيحة: "+solvedCount+" / "+totalQuestions+". "+(!practical?"ارجع إلى التنفيذ لاستكمال الأهداف.":!knowledge?"ارجع إلى التحقق لإكمال الإجابات.":"يمكنك متابعة التحقيق الدفاعي.");
}
function showStage(index,focus=false){
 if(!Number.isInteger(index)||index<0||index>=stageNames.length)return;
 stage=index;
 for(const panel of document.querySelectorAll("[data-purple-panel]"))panel.hidden=Number(panel.dataset.purplePanel)!==stage;
 for(const button of document.querySelectorAll("[data-purple-step]")){
  if(Number(button.dataset.purpleStep)===stage)button.setAttribute("aria-current","step");else button.removeAttribute("aria-current");
 }
 el("purple-step-status").textContent="المرحلة "+(stage+1)+" من "+stageNames.length+" — "+stageNames[stage];
 el("purple-stage-progress").value=stage+1;
 el("purple-prev").disabled=stage===0;
 el("purple-next").hidden=stage===stageNames.length-1;
 el("purple-next").textContent=nextNames[stage];
 updateFinish();
 if(focus)document.querySelector('[data-purple-panel="'+stage+'"] h3').focus();
}
for(const button of document.querySelectorAll("[data-purple-step]"))button.addEventListener("click",()=>showStage(Number(button.dataset.purpleStep),true));
el("purple-prev").addEventListener("click",()=>showStage(stage-1,true));
el("purple-next").addEventListener("click",()=>showStage(stage+1,true));
el("purple-mode").addEventListener("change",()=>{
 document.querySelector(".purple-workspace").classList.toggle("purple-independent",el("purple-mode").value==="independent");
});

let challengeGeneration=0;
function renderChallenges(){
 const epoch=++challengeGeneration;
 const questions=challengesFor(current.id,"practical");
 const states=new Map(questions.map(q=>[q.id,newChallengeState()]));
 const updateProgress=()=>{solvedCount=[...states.values()].filter(s=>s.solved).length;totalQuestions=questions.length;el("purple-challenge-progress").textContent="الإجابات الصحيحة: "+solvedCount+" / "+totalQuestions+" · مراجعة محلية";updateFinish();};
 const cards=questions.map((q,index)=>{
  const form=document.createElement("form");form.className="purple-challenge-card";
  const label=document.createElement("label");label.htmlFor="answer-"+q.id;label.textContent=(index+1)+". "+q.prompt;
  const input=document.createElement("input");input.type="text";input.id=label.htmlFor;input.maxLength=160;input.autocomplete="off";input.spellcheck=false;input.dir="auto";
  const submit=document.createElement("button");submit.type="submit";submit.textContent="تحقق من الإجابة";
  const hint=document.createElement("button");hint.type="button";hint.textContent="تلميح تدريجي";
  const hints=document.createElement("ul");
  const result=document.createElement("p");result.setAttribute("role","status");result.setAttribute("aria-live","polite");
  const update=()=>{
   const state=states.get(q.id);
   input.disabled=submit.disabled=state.solved;hint.disabled=state.solved||state.hints>=2;
   hints.replaceChildren(...challengeHints(q.id,state).map(value=>{const li=document.createElement("li");li.textContent=value;return li;}));
   result.textContent=state.feedback==="correct"?"صحيح — "+challengeExplanation(q.id,state):state.feedback==="incorrect"?"غير صحيح؛ راجع الأدلة وحاول مجددًا.":state.feedback==="invalid"?"أدخل إجابة صالحة.":"";
   if(state.attempts)result.textContent+=" · المحاولات: "+state.attempts;
   updateProgress();
  };
  form.addEventListener("submit",event=>{event.preventDefault();if(epoch!==challengeGeneration)return;states.set(q.id,submitChallenge(q.id,states.get(q.id),input.value));update();});
  hint.addEventListener("click",()=>{if(epoch!==challengeGeneration)return;states.set(q.id,revealChallengeHint(q.id,states.get(q.id)));update();});
  const actions=document.createElement("div");actions.className="purple-actions";actions.append(submit,hint);form.append(label,input,actions,hints,result);return form;
 });
 el("purple-challenge-list").replaceChildren(...cards);updateProgress();
}
function renderLab(){
 reset();verified.reset();artifactController?.abort();artifactController=new AbortController();
 const signal=artifactController.signal,lab=current;
 const room=createPurpleRoom(lab.id);
 solvedCount=0;totalQuestions=0;
 mountPurpleBrowserLab(el("purple-browser-lab"),lab.id,room,s=>{roomState=s;updateFinish();});
 mountPurpleIncident(el("purple-incident-view"),lab,signal);
 el("purple-source").textContent="جارٍ تحميل الكود…";
 readPurpleSource(lab,"script",signal).then(value=>{if(!signal.aborted)el("purple-source").textContent=value;}).catch(()=>{if(!signal.aborted)el("purple-source").textContent="تعذّر تحميل الكود. يمكنك تنزيل الأصل أو إعادة فتح المهمة.";});
 renderChallenges();el("purple-meta").textContent=current.id+" · "+labels[current.category]+" · "+labels[current.difficulty];
 el("purple-title").textContent=current.title;
 el("purple-objectives").replaceChildren(...current.objectives.map(value=>{const li=document.createElement("li");li.textContent=value;return li;}));
 el("purple-script").href="./"+current.script;el("purple-script").download=current.script;
 el("purple-command").textContent="python3 "+current.script+" > "+current.id.toLowerCase()+"-local.jsonl";
 el("purple-evidence").href="./"+current.evidence;el("purple-evidence").download=current.evidence;
 el("purple-case").href=purpleCaseURL(current.id);
 el("purple-local-tools").open=false;
 const guide=guidance[lab.id];el("purple-brief").textContent=guide.brief;el("purple-execution-guide").textContent=guide.execute;el("purple-analysis-guide").textContent=guide.analysis;
 showStage(0);
}
el("purple-file").addEventListener("change",async()=>{
 const attempt=++generation;const file=el("purple-file").files?.[0];const id=current.id;
 if(!file){status("لم يتم فحص ملف بعد.");return;}
 if(file.size>MAX_EVIDENCE_BYTES){status("الملف أكبر من 32 KiB.","invalid");return;}
 status("جارٍ قراءة الملف محليًا...");
 try{const text=await file.text();if(attempt!==generation||id!==current.id)return;
 const result=inspectPurpleEvidence(id,text);status(result.reason,result.valid?"valid":"invalid");}
 catch{if(attempt===generation)status("تعذّرت قراءة الملف.","invalid");}
});
el("purple-clear").addEventListener("click",reset);
el("purple-challenge-reset").addEventListener("click",renderChallenges);
for(const id of ["purple-search","purple-category","purple-difficulty"])el(id).addEventListener(id==="purple-search"?"input":"change",renderList);
renderLab();renderList();
if(location.hash==="#purple-verified")showStage(5);
