import {accountConfig} from "../../account-config.js";
import {createTerminal,nextTerminalTask} from "../../assets/modules/training/browser-terminal.mjs";
import {authenticationFacts,reviewFacts,formatFactReview} from "./fact-review.mjs";
import {getTutorContext,getTutorHint} from "../../experience/context-tutor.mjs";
const tutor=document.querySelector("#context-tutor"), tutorContext=document.querySelector("#tutor-context"), tutorAnswer=document.querySelector("#tutor-answer");
let tutorStep=null;
function updateTutor(step){const context=getTutorContext("blackbox",step);if(tutorStep!==step){tutorStep=step;tutor.open=false;tutorAnswer.textContent="";}tutor.hidden=!context;tutorContext.textContent=context?.label??"";}
for(const button of tutor.querySelectorAll("[data-tutor-intent]"))button.addEventListener("click",()=>{tutorAnswer.textContent=getTutorHint("blackbox",tutorStep,button.dataset.tutorIntent)??"";});
const form=document.querySelector("#terminal-form"), input=document.querySelector("#command"), output=document.querySelector("#output"), progress=document.querySelector("#task-progress"), prompt=document.querySelector("#prompt");
const params=new URLSearchParams(location.search);
const scenario=["network","linux","web"].includes(params.get("scenario"))?params.get("scenario"):"auth";
const exam=params.get("exam")==="1";
const networkMode=scenario==="network",extended=scenario==="linux"||scenario==="web";
const demoMode=params.get("demo")==="dec23"||networkMode||extended||exam;
const demoJourney=document.querySelector("#demo-journey"), demoContinue=document.querySelector("#demo-continue"), demoStatus=document.querySelector("#demo-status"), existingLink=document.querySelector("#existing-investigation-link");
const guided=!exam&&scenario==="auth"&&params.get("guided")==="1";
const report=document.querySelector("#independent-report"), findings=document.querySelector("#findings"), reportStatus=document.querySelector("#report-status");
const factFields=document.querySelector("#fact-fields"), factReview=document.querySelector("#fact-review"), factCount=document.querySelector("#fact-count"), factTime=document.querySelector("#fact-time");
const checkFacts=!guided&&!exam&&scenario==="auth";
factFields.hidden=!checkFacts;
if(checkFacts)document.querySelector("#report-note").textContent="تحقّق من حقائق السجل بعد التسليم، ثم قارن استنتاجك بالمرجع. لا تُمنح درجات معتمدة.";
let inspected=false,submitted=false,history=[],cursor=0;
let institutionalPanel=null;
document.querySelector(".next-task").hidden=!guided;
document.querySelector('[aria-label="مساعدة في كتابة الأوامر"]').hidden=!guided;
document.querySelector("#guided-tasks").hidden=!guided;
document.querySelector("#independent-brief").hidden=guided;
existingLink.hidden=!guided;
const total=demoMode?9:5;
if(demoMode){
  demoJourney.hidden=false;
  document.querySelector("#lab-title").textContent="SOC Mission · Evidence Collection";
  document.querySelector("#lab-description").textContent="استخرج أدلة المصادقة، احسب المحاولات الفاشلة وحدد النجاح التالي، ثم جهّز ملخص التحقيق.";
  document.querySelector("#tasks-title").textContent="مهمة استخراج الأدلة";
  for(const key of ["read-auth","count-failed","find-success","handoff"])document.querySelector('[data-task="'+key+'"]').hidden=false;
}
if(!guided&&!exam&&scenario==="auth"){
  document.querySelector("#lab-title").textContent="تحقيق في تنبيه تسجيل دخول";
  document.body.classList.add("auth-question-mode");
  document.querySelector("#lab-description").textContent="أنت محلّل أمن سيبراني في فريق SOC. وصلك تنبيه عن نشاط تسجيل دخول غير معتاد إلى حساب تدريبي. مهمتك تحديد ما إذا كان السجل يدعم الاشتباه باختراق الحساب."; 
  document.querySelector("#auth-question-overview").hidden=false;
  document.querySelector("#auth-terminal-brief").hidden=false;
  document.querySelector("#auth-evidence-status").hidden=false;
  document.querySelector("#answer-link").hidden=false;
  document.querySelector("#analysis-number").hidden=false;
  document.querySelector("#analysis-prompt").hidden=false;
  document.querySelector("#analysis-answer").classList.add("answer-card");
  document.querySelector("#tasks-title").textContent="الأسئلة والإجابات";
  const start=document.createElement("p");
  start.id="investigation-start";
  start.textContent="المطلوب منك: افحص سجل المصادقة بالطرفية، ثم اكتب العدد والوقت واستنتاجك المدعوم بالأدلة في الأسئلة التالية بالترتيب.";
  document.querySelector("#lab-description").after(start);
  input.setAttribute("aria-describedby","auth-terminal-brief");
  findings.setAttribute("aria-describedby","analysis-prompt");
  document.querySelector("#independent-brief > h3").textContent="أجب اعتمادًا على السجل";
  document.querySelector("#independent-brief > p").textContent="اكتب عدد المحاولات، وقت الحدث، ثم تقريرًا مدعومًا بالسجل. لا يكفي تنفيذ الأوامر وحدها؛ سلّم إجاباتك للمراجعة الذاتية.";
  findings.placeholder="اكتب استنتاجك، الدليل الذي استندت إليه، وما تحتاج إلى التحقق منه.";
}
// The authentication demo has a real fallback; other scenarios should not advertise it.
if(demoMode&&scenario==="auth"&&!exam){
  const fallback=existingLink.querySelector("a");
  fallback.href="https://www.cybertracelab.dev/demo/dec23/fallback.html";
  fallback.textContent="القضية البديلة INC-0417 · تحقيق Terminal في CyberTrace ←";
}
if(demoMode&&(scenario!=="auth"||exam))demoJourney.querySelector("small").textContent="محاكاة تدريبية محلية؛ لا نقاط أو شهادة معتمدة.";
if(networkMode){
 document.querySelector("#lab-title").textContent="Network Evidence · Independent Lab";
 document.querySelector("#lab-description").textContent="ورد تنبيه متعلق بحركة شبكة في بيئة تدريبية اصطناعية. حقق فيه دون افتراض مسبق.";
 document.querySelector("#tasks-title").textContent="تحقيق الشبكة";
 document.querySelector("#independent-brief > p").textContent="افحص الأدلة المتاحة، واربط الأحداث لتحديد النشاط الذي يحتاج إلى متابعة. وثّق التسلسل والمصدر والوجهة وما يدعمه الدليل وما لا يثبته، واقترح خطوة تحقق أو احتواء مبررة.";
 demoStatus.textContent="سلّم تقريرك أولًا، ثم انتقل إلى التحقيق الموسع.";
 const link=demoContinue.querySelector("a");link.href="https://www.cybertracelab.dev/demo/dec23/index.html?scenario=network";link.textContent="تابع التحقيق الموسع في CyberTrace ←";
}
if(extended){
 const linux=scenario==="linux";
 document.querySelector("#lab-title").textContent=linux?"Linux · Permission Audit":"Web · Authorization Audit";
 document.querySelector("#lab-description").textContent=linux?"ورد تنبيه عن تغييرات على خادم Linux اصطناعي.":"ورد تنبيه عن وصول غير معتاد إلى تقارير تطبيق ويب اصطناعي.";
 document.querySelector("#tasks-title").textContent=linux?"تحقيق صلاحيات Linux":"تحقيق التحكم في الوصول";
 document.querySelector("#independent-brief > p").textContent="حلّل الملفات المتاحة بنفسك. اربط الأحداث، حدّد الأدلة والحدود، واقترح إجراءً دفاعيًا مبررًا. اذكر مراجع الأدلة في تقريرك.";
 const link=demoContinue.querySelector("a");link.href="https://www.cybertracelab.dev/demo/dec23/index.html?scenario="+(linux?"forensics":"web");link.textContent="تابع التحقيق الموسع في CyberTrace ←";
}
if(exam){
 if(scenario==="auth")document.querySelector("#lab-title").textContent="تحقيق في تنبيه تسجيل دخول";
 document.querySelector("#lab-title").textContent+=" · امتحان تدريبي";
 const link=demoContinue.querySelector("a"),target=new URL(link.href);target.searchParams.set("exam","1");link.href=target.href;
}
// Independent drills and exam rehearsal share an explicit mission, but exams have no guided assistance or answer hints.
const requiredEvidence={auth:["auth.log"],network:["dns.log","flow.log","change.log"],linux:["files.log","audit.log","change.log"],web:["access.log","authorization.log","application.log"]}[scenario];
if(!guided&&(exam||scenario!=="auth")){
 const missions={
  auth:{role:"أنت محلّل SOC. وصلك تنبيه مصادقة غير معتاد إلى حساب تدريبي.",goal:"تحقّق من تسلسل الدخول ونتيجته وحدود الاستنتاج.",questions:["ما تسلسل محاولات الدخول ونتائجها؟","ما الذي يدعمه السجل وما الذي لا تستطيع إثباته؟","ما خطوة التحقق التالية؟"]},
  network:{role:"أنت محلّل شبكة. وصلك تنبيه عن حركة غير معتادة من جهاز تدريبي.",goal:"حدّد الاتصال الذي يحتاج متابعة بالربط بين سجلات الشبكة والتغييرات.",questions:["ما الاتصال الذي يستحق التحقيق؟","كيف تربط استعلامات DNS بالتدفقات وسجل التغيير؟","ما الدليل الإضافي الذي تحتاجه قبل اتخاذ إجراء؟"]},
  linux:{role:"أنت محلّل أمن Linux. ورد تنبيه عن تغييرات في ملفات خادم تدريبي.",goal:"تحقّق من تغيّر الصلاحيات وسياق التدقيق والتغيير.",questions:["ما التغيير الذي طرأ على صلاحيات الملفات؟","أي أحداث التدقيق والتغيير ترتبط به؟","ما حدود الاستنتاج والإجراء الدفاعي المناسب؟"]},
  web:{role:"أنت محلّل أمن تطبيقات الويب. ورد تنبيه عن وصول غير معتاد إلى تقارير تدريبية.",goal:"تحقّق من صلاحيات الوصول بربط سجلات الطلب والتفويض والتطبيق.",questions:["أي طلب يستحق التحقيق في صلاحية الوصول؟","كيف تربط سجلات الطلب والتفويض والتطبيق؟","ما الذي يمكنك إثباته عن البيانات المعروضة؟"]}
 };
 const m=missions[scenario];
 document.body.classList.add("auth-question-mode");
 document.querySelector("#lab-description").textContent=m.role+" "+m.goal;
 const start=document.createElement("p");start.id="investigation-start";
 start.textContent="المطلوب: افحص مصادر الأدلة، ثم أجب عن الأسئلة الثلاثة بالترتيب في تقريرك التحليلي الواحد."+ (exam?" امتحان تدريبي للمراجعة البشرية، دون درجة معتمدة أو مراقبة خادمية.":"");
 document.querySelector("#lab-description").after(start);
 const overview=document.querySelector("#auth-question-overview"),reportPrompts=document.querySelector("#report-prompts");
 for(const list of [overview.querySelector("ol"),reportPrompts]){
   list.replaceChildren(...m.questions.map(text=>{const li=document.createElement("li");li.textContent=text;return li;}));
 }
 overview.hidden=false;reportPrompts.hidden=false;
 document.querySelector("#auth-terminal-brief").hidden=false;
 document.querySelector("#auth-terminal-heading").textContent=exam?"نطاق الامتحان":"كيف تبدأ المهمة؟";
 document.querySelector("#auth-target").textContent="مصادر الأدلة المطلوبة: "+requiredEvidence.join("، ")+".";
 document.querySelector("#auth-start-command").textContent=exam?"افحص جميع الأسطر في كل مصدر. الأوامر المسموح بها متاحة عبر help.":"ابدأ بكتابة ls، واستكشف المجلدات حتى تعثر على السجلات المطلوبة، ثم اقرأها.";
 document.querySelector("#auth-method").hidden=exam;
 document.querySelector("#auth-evidence-status").hidden=false;
 const answerLink=document.querySelector("#answer-link");answerLink.href="#findings";answerLink.hidden=false;
 document.querySelector("#tasks-title").textContent="الأسئلة والتقرير";
 document.querySelector("#independent-brief > h3").textContent="أجب في تقرير واحد";
 document.querySelector("#independent-brief > p").textContent="رتّب إجابتك بحسب الأسئلة التالية، واذكر مراجع الأدلة وحدود الثقة والإجراء المقترح.";
 document.querySelector("#analysis-prompt").textContent="استشهد باسم السجل وسطر أو وقت الحدث عند تبرير كل استنتاج.";
 document.querySelector("#analysis-prompt").hidden=false;
 document.querySelector("#analysis-answer").classList.add("answer-card");
 findings.placeholder="اكتب إجابة الأسئلة بالترتيب مع الأدلة وحدود استنتاجك.";
 input.setAttribute("aria-describedby","auth-terminal-brief");
 findings.setAttribute("aria-describedby","report-prompts analysis-prompt");
}
progress.max=total;
let terminal=createTerminal({mission:demoMode||!guided,independent:!guided,scenario,exam});
let activeTask=null;
const write=(line)=>{const row=document.createElement("div");row.textContent=line;output.append(row);while(output.childElementCount>100)output.firstElementChild.remove();output.scrollTop=output.scrollHeight;};
function render(state){
  prompt.textContent="student@blackbox:"+state.cwd+" $";
  if(!guided){
    {
      const evidenceStatus=document.querySelector("#auth-evidence-status");
      const message=checkFacts?(inspected?"تم فحص سجل المصادقة كاملًا. أجب عن الأسئلة اعتمادًا على الأدلة.":"الهدف الحالي: العثور على سجل المصادقة وقراءة جميع أسطره."):inspected?"استوفيت شرط فحص المصادر. أجب عن الأسئلة في تقريرك.":"الهدف الحالي: فحص مصادر الأدلة المطلوبة"+(exam?" كاملة.":".");
      if(evidenceStatus.textContent!==message)evidenceStatus.textContent=message;
      evidenceStatus.dataset.ready=String(inspected);
    }
    return;
  }
  const completed=new Set(state.completed);
  for(const item of document.querySelectorAll("[data-task]")){
    item.querySelector("span").textContent=completed.has(item.dataset.task)?"✓ تم":"○ لم يتم";
    item.removeAttribute("aria-current");
  }
  const next=nextTerminalTask(state,{mission:demoMode});
  const hint=document.querySelector("#terminal-hint");
  const key=next?.[0]??null;
  if(activeTask!==key){hint.open=false;activeTask=key;}
  document.querySelector("#terminal-next-task").textContent=next?next[1]:demoMode?"ملخص الأدلة جاهز. افتح CyberTrace لمواصلة التحقيق.":"أنهيت المهام الخمس. يمكنك متابعة التحقيق الدفاعي أو العودة إلى مركز المختبرات.";
  document.querySelector("#terminal-hint-command").textContent=next?.[2]??"";
  hint.hidden=!next;
  updateTutor(key);
  if(next)document.querySelector('[data-task="'+key+'"]').setAttribute("aria-current","step");
  progress.value=completed.size;
  if(demoMode){
    const ready=completed.has("handoff")&&completed.size===total;
    demoContinue.hidden=!ready;
    existingLink.hidden=!ready;
    demoStatus.textContent=ready?"أنهيت الطرفية. انتقل إلى الخطوة الثانية، أو استخدم القضية البديلة إذا تعذّر فتح التمرين.":"حلّل السجل وجهّز ملخص الأدلة باستخدام handoff قبل الانتقال.";
  }
  document.querySelector("#progress-label").textContent=completed.size+" / "+total+" مهام"+(completed.size===total?" — أنهيت التمرين التعليمي!":"");
}
function reset(){
  tutorStep=null; tutor.open=false; tutorAnswer.textContent="";
  document.querySelector("#auth-method").open=false;
  factCount.value="";factTime.value="";factCount.disabled=false;factTime.disabled=false;factReview.hidden=true;factReview.textContent="";
  inspected=false;submitted=false;history=[];cursor=0;findings.value="";findings.disabled=false;findings.readOnly=false;report.querySelector("button").disabled=false;reportStatus.textContent="";if(!guided){demoContinue.hidden=true;existingLink.hidden=true;if(networkMode||extended)demoStatus.textContent="سلّم تقريرك أولًا، ثم انتقل إلى التحقيق الموسع.";else if(demoMode)demoStatus.textContent="حلّل الأدلة وسلّم تقريرك المستقل."; }
  terminal=createTerminal({mission:demoMode||!guided,independent:!guided,scenario,exam}); output.replaceChildren(); input.value="";
  if(!guided)write("BLACKBOX independent training shell — simulated / read-only");else write(demoMode?"BLACKBOX SOC mission — simulated. Type help.\nمهمتك استخراج الأدلة لا إثبات الاختراق.":"BLACKBOX training shell — simulated, read-only. Type help.");
  render({cwd:"/home/student",completed:[]});institutionalPanel?.refresh();
}
form.addEventListener("submit",event=>{
  event.preventDefault();const command=input.value; input.value="";
  if(!command.trim())return;
  history.push(command);if(history.length>60)history.shift();cursor=history.length;
  write(prompt.textContent+" "+command);
  const state=terminal.run(command);
  if(!guided)inspected=requiredEvidence.every(name=>state.inspected.includes(name));
  if(state.clear)output.replaceChildren();
  if(state.output)write(state.output);
  render(state);
});
input.addEventListener("keydown",event=>{if(event.key==="ArrowUp"||event.key==="ArrowDown"){event.preventDefault();cursor=Math.max(0,Math.min(history.length,cursor+(event.key==="ArrowUp"?-1:1)));input.value=history[cursor]||"";}});
report.addEventListener("submit",event=>{
 event.preventDefault();if(guided||submitted)return;
 if(!inspected){reportStatus.textContent="افحص الأدلة المتاحة في الطرفية قبل التسليم.";return;}
 if(findings.value.trim().length<30||findings.value.length>2000){reportStatus.textContent="اكتب تقريرًا تحليليًا من 30 إلى 2000 محرف.";return;}
 const facts=checkFacts?reviewFacts(authenticationFacts,{count:factCount.value,time:factTime.value}):null;
 if(checkFacts&&!facts){reportStatus.textContent="أجب عن عدد المحاولات ووقت الدخول الناجح قبل التسليم.";return;}
 if(facts){factCount.disabled=true;factTime.disabled=true;factReview.textContent=formatFactReview(facts)+"\nمرجع التحليل: فشلان عند 09:01 و09:02 ثم نجاح عند 09:03 من المصدر 192.0.2.10. هذا لا يثبت اختراق الحساب؛ يلزم التحقق من هوية المستخدم وسياق الجلسة.";factReview.hidden=false;}
 submitted=true;findings.readOnly=exam;findings.disabled=!exam;report.querySelector("button").disabled=true;reportStatus.textContent=exam?"تم تسليم التقرير محليًا. انسخ نصه إلى المدرب؛ لم تُقيّم دقته آليًا.":checkFacts?"تم استلام التقرير. راجع مطابقة الحقائق والمرجع التحليلي أدناه.":"تم استلام التقرير في هذه الجلسة فقط. لم تُقيّم دقته آليًا.";
 demoContinue.hidden=!demoMode;existingLink.hidden=demoMode&&(scenario!=="auth"||exam);demoStatus.textContent=exam?"انسخ تقريرك للمراجعة اليدوية، ثم تابع الامتحان التدريبي.":"تقريرك جاهز للمراجعة الذاتية. تابع التحقيق في CyberTrace.";
 institutionalPanel?.refresh();
});
const resetButton=document.querySelector("#reset");
resetButton.addEventListener("click",()=>{if((!institutionalPanel||!resetButton.disabled)&&(guided||(!findings.value.trim()&&!factCount.value.trim()&&!factTime.value.trim())||confirm("إعادة المختبر ومسح تقريرك المحلي؟"))&&(!institutionalPanel||institutionalPanel.beforeReset()))reset();});
for(const button of document.querySelectorAll("[data-command]")){
  button.addEventListener("click",()=>{input.value=button.dataset.command;input.focus();});
}
reset();
form.querySelector("button").disabled=false;

if(exam&&accountConfig.institutionalPilot?.enabled===true){
 import("./institutional.mjs").then(({mountInstitutionalPanel})=>{
  institutionalPanel=mountInstitutionalPanel({config:accountConfig,scenario,findings,isSubmitted:()=>submitted,resetButton});
 }).catch(()=>{const p=document.querySelector("#institutional-panel");p.hidden=false;p.querySelectorAll("button,input").forEach(el=>el.disabled=true);document.querySelector("#institutional-status").textContent="خدمة التسليم المؤسسي غير متاحة. لم يُرسل أي تقرير.";});
}
