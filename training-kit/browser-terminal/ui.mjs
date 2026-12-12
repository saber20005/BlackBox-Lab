import {createTerminal,nextTerminalTask} from "../../assets/modules/training/browser-terminal.mjs";
import {getTutorContext,getTutorHint} from "../../experience/context-tutor.mjs";
const tutor=document.querySelector("#context-tutor"), tutorContext=document.querySelector("#tutor-context"), tutorAnswer=document.querySelector("#tutor-answer");
let tutorStep=null;
function updateTutor(step){const context=getTutorContext("blackbox",step);if(tutorStep!==step){tutorStep=step;tutor.open=false;tutorAnswer.textContent="";}tutor.hidden=!context;tutorContext.textContent=context?.label??"";}
for(const button of tutor.querySelectorAll("[data-tutor-intent]"))button.addEventListener("click",()=>{tutorAnswer.textContent=getTutorHint("blackbox",tutorStep,button.dataset.tutorIntent)??"";});
const form=document.querySelector("#terminal-form"), input=document.querySelector("#command"), output=document.querySelector("#output"), progress=document.querySelector("#task-progress"), prompt=document.querySelector("#prompt");
const demoMode=new URLSearchParams(location.search).get("demo")==="dec23";
const demoJourney=document.querySelector("#demo-journey"), demoContinue=document.querySelector("#demo-continue"), demoStatus=document.querySelector("#demo-status"), existingLink=document.querySelector("#existing-investigation-link");
const guided=new URLSearchParams(location.search).get("guided")==="1";
const report=document.querySelector("#independent-report"), findings=document.querySelector("#findings"), reportStatus=document.querySelector("#report-status");
let inspected=false,submitted=false,history=[],cursor=0;
document.querySelector(".next-task").hidden=!guided;
document.querySelector('[aria-label="مساعدة في كتابة الأوامر"]').hidden=!guided;
document.querySelector("#guided-tasks").hidden=!guided;
document.querySelector("#independent-brief").hidden=guided;
existingLink.hidden=!guided;
const total=demoMode?9:5;
if(demoMode){
  demoJourney.hidden=false;
  document.querySelector("#lab-title").textContent="SOC Mission · Evidence Collection";
  document.querySelector("#lab-description").textContent=guided?"استخرج أدلة المصادقة، احسب المحاولات الفاشلة وحدد النجاح التالي، ثم جهّز ملخص التحقيق.":"وصل تنبيه من بيئة تدريبية. افحص الأدلة واكتب استنتاجك المستقل قبل الانتقال إلى التحقيق.";
  document.querySelector("#tasks-title").textContent="مهمة استخراج الأدلة";
  for(const key of ["read-auth","count-failed","find-success","handoff"])document.querySelector('[data-task="'+key+'"]').hidden=false;
}
progress.max=total;
let terminal=createTerminal({mission:demoMode||!guided,independent:!guided});
let activeTask=null;
const write=(line)=>{const row=document.createElement("div");row.textContent=line;output.append(row);while(output.childElementCount>100)output.firstElementChild.remove();output.scrollTop=output.scrollHeight;};
function render(state){
  prompt.textContent="student@blackbox:"+state.cwd+" $";
  if(!guided)return;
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
  inspected=false;submitted=false;history=[];cursor=0;findings.value="";findings.disabled=false;report.querySelector("button").disabled=false;reportStatus.textContent="";if(!guided){demoContinue.hidden=true;existingLink.hidden=true;}
  terminal=createTerminal({mission:demoMode||!guided,independent:!guided}); output.replaceChildren(); input.value="";
  if(!guided)write("BLACKBOX independent training shell — simulated / read-only");else write(demoMode?"BLACKBOX SOC mission — simulated. Type help.\nمهمتك استخراج الأدلة لا إثبات الاختراق.":"BLACKBOX training shell — simulated, read-only. Type help.");
  render({cwd:"/home/student",completed:[]});
}
form.addEventListener("submit",event=>{
  event.preventDefault();const command=input.value; input.value="";
  if(!command.trim())return;
  history.push(command);if(history.length>60)history.shift();cursor=history.length;
  write(prompt.textContent+" "+command);
  const state=terminal.run(command);
  if(!guided&&(state.completed.includes("read-auth")||(state.completed.includes("grep")&&state.completed.includes("find-success"))))inspected=true;
  if(state.clear)output.replaceChildren();
  if(state.output)write(state.output);
  render(state);
});
input.addEventListener("keydown",event=>{if(event.key==="ArrowUp"||event.key==="ArrowDown"){event.preventDefault();cursor=Math.max(0,Math.min(history.length,cursor+(event.key==="ArrowUp"?-1:1)));input.value=history[cursor]||"";}});
report.addEventListener("submit",event=>{
 event.preventDefault();if(guided||submitted)return;
 if(!inspected){reportStatus.textContent="افحص الأدلة الكافية في الطرفية قبل التسليم.";return;}
 if(findings.value.trim().length<30||findings.value.length>2000){reportStatus.textContent="اكتب تقريرًا تحليليًا من 30 إلى 2000 محرف.";return;}
 submitted=true;findings.disabled=true;report.querySelector("button").disabled=true;reportStatus.textContent="تم استلام التقرير في هذه الجلسة فقط. لم تُقيّم دقته آليًا.";
 demoContinue.hidden=!demoMode;existingLink.hidden=demoMode;demoStatus.textContent="تابع التحقيق في CyberTrace. احتفظ بتقريرك للمقارنة؛ لا يُرسل نصه إلى الموقع الآخر.";
});
document.querySelector("#reset").addEventListener("click",()=>{if(guided||!findings.value.trim()||confirm("إعادة المختبر ومسح تقريرك المحلي؟"))reset();});
for(const button of document.querySelectorAll("[data-command]")){
  button.addEventListener("click",()=>{input.value=button.dataset.command;input.focus();});
}
reset();
form.querySelector("button").disabled=false;
