import {createTerminal} from "../../assets/modules/training/browser-terminal.mjs";
const form=document.querySelector("#terminal-form"), input=document.querySelector("#command"), output=document.querySelector("#output"), progress=document.querySelector("#task-progress"), prompt=document.querySelector("#prompt");
let terminal=createTerminal();
const write=(line)=>{const row=document.createElement("div");row.textContent=line;output.append(row);while(output.childElementCount>100)output.firstElementChild.remove();output.scrollTop=output.scrollHeight;};
function render(state){
  prompt.textContent="student@blackbox:"+state.cwd+" $";
  const completed=new Set(state.completed);
  for(const item of document.querySelectorAll("[data-task]")){
    item.querySelector("span").textContent=completed.has(item.dataset.task)?"✓ تم":"○ لم يتم";
  }
  progress.value=completed.size;
  document.querySelector("#progress-label").textContent=completed.size+" / 5 مهام"+(completed.size===5?" — أنهيت التمرين التعليمي!":"");
}
function reset(){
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
