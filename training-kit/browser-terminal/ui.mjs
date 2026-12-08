import {createTerminal} from "../../assets/modules/training/browser-terminal.mjs";
import {getTutorContext,getTutorHint} from "../../experience/context-tutor.mjs";
const tutor=document.querySelector("#context-tutor"), tutorContext=document.querySelector("#tutor-context"), tutorAnswer=document.querySelector("#tutor-answer");
let tutorStep=null;
function updateTutor(step){const context=getTutorContext("blackbox",step);if(tutorStep!==step){tutorStep=step;tutor.open=false;tutorAnswer.textContent="";}tutor.hidden=!context;tutorContext.textContent=context?.label??"";}
for(const button of tutor.querySelectorAll("[data-tutor-intent]"))button.addEventListener("click",()=>{tutorAnswer.textContent=getTutorHint("blackbox",tutorStep,button.dataset.tutorIntent)??"";});
const form=document.querySelector("#terminal-form"), input=document.querySelector("#command"), output=document.querySelector("#output"), progress=document.querySelector("#task-progress"), prompt=document.querySelector("#prompt");
let terminal=createTerminal();
const guidance=[
 ["pwd","حدد مسار العمل الحالي.","pwd"],
 ["ls","اعرض محتويات مجلد المستخدم.","ls"],
 ["cd","انتقل إلى مجلد التدريب lab.","cd lab"],
 ["cat","اقرأ تعليمات المختبر.","cat README.txt"],
 ["grep","استخرج محاولات الدخول الفاشلة من السجل.","grep FAILED logs/auth.log"]
];
let activeTask=null;
const write=(line)=>{const row=document.createElement("div");row.textContent=line;output.append(row);while(output.childElementCount>100)output.firstElementChild.remove();output.scrollTop=output.scrollHeight;};
function render(state){
  prompt.textContent="student@blackbox:"+state.cwd+" $";
  const completed=new Set(state.completed);
  for(const item of document.querySelectorAll("[data-task]")){
    item.querySelector("span").textContent=completed.has(item.dataset.task)?"✓ تم":"○ لم يتم";
    item.removeAttribute("aria-current");
  }
  const next=guidance.find(([id])=>!completed.has(id));
  const hint=document.querySelector("#terminal-hint");
  const key=next?.[0]??null;
  if(activeTask!==key){hint.open=false;activeTask=key;}
  document.querySelector("#terminal-next-task").textContent=next?next[1]:"أنهيت المهام الخمس. يمكنك متابعة التحقيق الدفاعي أو العودة إلى مركز المختبرات.";
  document.querySelector("#terminal-hint-command").textContent=next?.[2]??"";
  hint.hidden=!next;
  updateTutor(key);
  if(next)document.querySelector('[data-task="'+key+'"]').setAttribute("aria-current","step");
  progress.value=completed.size;
  document.querySelector("#progress-label").textContent=completed.size+" / 5 مهام"+(completed.size===5?" — أنهيت التمرين التعليمي!":"");
}
function reset(){
  tutorStep=null; tutor.open=false; tutorAnswer.textContent="";
  terminal=createTerminal(); output.replaceChildren(); input.value="";
  write("BLACKBOX training shell — simulated, read-only. Type help.");
  render({cwd:"/home/student",completed:[]});
}
form.addEventListener("submit",event=>{
  event.preventDefault();const command=input.value; input.value="";
  if(!command.trim())return;
  write(prompt.textContent+" "+command);
  const state=terminal.run(command);
  if(state.clear)output.replaceChildren();
  if(state.output)write(state.output);
  render(state);
});
document.querySelector("#reset").addEventListener("click",reset);
for(const button of document.querySelectorAll("[data-command]")){
  button.addEventListener("click",()=>{input.value=button.dataset.command;input.focus();});
}
reset();
form.querySelector("button").disabled=false;
