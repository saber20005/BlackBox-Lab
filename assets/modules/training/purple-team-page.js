import {PURPLE_LABS,getPurpleLab,filterPurpleLabs,purpleCaseURL} from "./purple-team-catalog.js";
import {inspectPurpleEvidence,MAX_EVIDENCE_BYTES} from "./purple-team-engine.js";
const el=id=>document.getElementById(id);
const labels={web:"الويب",identity:"الهوية",beginner:"مبتدئ",intermediate:"متوسط"};
const requested=new URLSearchParams(location.search).getAll("lab");
let current=(requested.length===1&&getPurpleLab(requested[0]))||PURPLE_LABS[0];
let generation=0;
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
function renderLab(){
 reset();el("purple-meta").textContent=current.id+" · "+labels[current.category]+" · "+labels[current.difficulty];
 el("purple-title").textContent=current.title;
 el("purple-objectives").replaceChildren(...current.objectives.map(value=>{const li=document.createElement("li");li.textContent=value;return li;}));
 el("purple-script").href="./"+current.script;el("purple-script").download=current.script;
 el("purple-command").textContent="python3 "+current.script+" > "+current.id.toLowerCase()+"-local.jsonl";
 el("purple-evidence").href="./"+current.evidence;el("purple-evidence").download=current.evidence;
 el("purple-case").href=purpleCaseURL(current.id);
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
for(const id of ["purple-search","purple-category","purple-difficulty"])el(id).addEventListener(id==="purple-search"?"input":"change",renderList);
renderLab();renderList();
