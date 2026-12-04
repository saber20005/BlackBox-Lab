import {getPurpleLab} from "./purple-team-catalog.js";
import {MAX_EVIDENCE_BYTES} from "./purple-team-engine.js";
import {dispatchTrainingCommand,trainingHelp} from "./purple-terminal.js";

// Deliberately a browser training MODEL, not SQLite, Python, or production auth.
export function createBrowserControlModel(id) {
  if (!getPurpleLab(id)) throw new Error("Unknown lab");
  const products = ["Notebook", "Analyst's handbook"];
  const sessions = new Map([["old-employee",{owner:"employee",active:true}],["new-employee",{owner:"employee",active:true}],["other-user",{owner:"other",active:true}]]);
  return {
    search(term) {
      if (id !== "PT-001" || typeof term !== "string" || term.length > 160) throw new Error("Invalid search");
      const request_id = term === "Notebook" ? "local-001" : term === "Analyst's handbook" ? "local-002" : term === "Missing product" ? "local-003" : "browser-custom";
      return {event:"search",request_id,parameterized:true,table:"products",rows:products.filter(name=>name===term).length};
    },
    readCustomers() {
      if (id !== "PT-001") throw new Error("Invalid control");
      return {event:"access_control",request_id:"local-004",table:"customers",outcome:"denied"};
    },
    checkSession(session) {
      if (id !== "PT-002" || !sessions.has(session)) throw new Error("Invalid session");
      return {event:"access_check",session,allowed:sessions.get(session).active};
    },
    revoke() {
      if (id !== "PT-002") throw new Error("Invalid control");
      let revoked=0;
      for (const row of sessions.values()) if (row.owner==="employee" && row.active) {row.active=false;revoked++;}
      return {event:"revocation",owner:"employee",revoked};
    }
  };
}
export function numberedIncident(text) {
  if (typeof text !== "string" || new TextEncoder().encode(text).length > MAX_EVIDENCE_BYTES) throw new Error("Invalid incident");
  return text.split(/\r?\n/).map((value,index)=>({line:index+1,value})).filter(row=>row.value.trim());
}
export function filterIncident(rows,query="") {
  const terms=String(query).slice(0,160).toLowerCase().trim().split(/\s+/).filter(Boolean);
  return rows.filter(row=>terms.every(term=>row.value.toLowerCase().includes(term)));
}
export async function readPurpleSource(lab,kind,signal) {
  const known=getPurpleLab(lab?.id);
  if (!known || !["script","evidence"].includes(kind)) throw new Error("Unknown artifact");
  const url=new URL("../../../training-kit/purple-team/"+known[kind],import.meta.url);
  const response=await fetch(url,{signal,credentials:"omit",redirect:"error"});
  if (!response.ok || Number(response.headers.get("content-length"))>MAX_EVIDENCE_BYTES) throw new Error("Artifact unavailable");
  const value=await response.text();
  if (new TextEncoder().encode(value).length>MAX_EVIDENCE_BYTES) throw new Error("Artifact too large");
  return value;
}
function node(doc,tag,text,cls) {
  const el=doc.createElement(tag);
  if(text!==undefined)el.textContent=text;
  if(cls)el.className=cls;
  return el;
}
function button(doc,text,action) {
  const el=node(doc,"button",text);
  el.type="button";el.addEventListener("click",action);return el;
}
export function mountPurpleBrowserLab(container,id) {
  const doc=container.ownerDocument, panel=node(doc,"section",undefined,"purple-browser-panel");
  let model=createBrowserControlModel(id),events=[];
  const notice=node(doc,"p","محاكاة تعليمية محلية داخل المتصفح، وليست تنفيذًا فعليًا لـ Python أو SQLite أو اختبارًا لخدمة إنتاجية. لا تمنح نقاطًا أو شهادات.");
  const output=node(doc,"pre","نفّذ أحد الاختبارات لعرض النتائج.");output.dir="ltr";output.tabIndex=0;
  const state=node(doc,"p","لم تُنفّذ تجربة بعد.");state.setAttribute("role","status");
  const actions=node(doc,"div",undefined,"purple-actions");
  const log=(value)=>{
    events.push({lab:id,source:"browser-simulation",...value});
    if(events.length>50)events.shift();
    output.textContent=events.map(row=>JSON.stringify(row)).join("\n");
    state.textContent="عدد الأحداث المعروضة: "+events.length+" · محاكاة غير موثقة";
  };
  const terminal=node(doc,"div",undefined,"purple-terminal-shell");
  const bar=node(doc,"div","BLACKBOX / "+id+" · LOCAL SIMULATION","purple-terminal-bar");bar.dir="ltr";
  const commandForm=node(doc,"form",undefined,"purple-terminal-form");
  const commandLabel=node(doc,"label","أمر تدريبي"),commandInput=node(doc,"input");
  commandInput.type="text";commandInput.maxLength=200;commandInput.dir="ltr";commandInput.autocomplete="off";commandInput.spellcheck=false;commandInput.placeholder="help";commandInput.setAttribute("aria-label","أمر الطرفية");
  commandLabel.append(commandInput);
  const run=node(doc,"button","تنفيذ");run.type="submit";
  const terminalStatus=node(doc,"p",trainingHelp(id),"purple-terminal-feedback");terminalStatus.dir="ltr";terminalStatus.setAttribute("role","status");
  const history=[];let cursor=0;
  commandInput.addEventListener("keydown",event=>{
    if(event.key!=="ArrowUp"&&event.key!=="ArrowDown")return;
    event.preventDefault();cursor=Math.max(0,Math.min(history.length,cursor+(event.key==="ArrowUp"?-1:1)));commandInput.value=history[cursor]??"";
  });
  function resetModel(){model=createBrowserControlModel(id);events=[];output.textContent="نفّذ أحد الاختبارات لعرض النتائج.";state.textContent="أُعيدت المحاكاة إلى حالتها الابتدائية.";}
  commandForm.addEventListener("submit",event=>{
    event.preventDefault();const command=commandInput.value.trim();if(!command)return;
    history.push(command);if(history.length>30)history.shift();cursor=history.length;
    const response=dispatchTrainingCommand(id,model,command);
    if(response.action==="reset")resetModel();
    if(response.action==="clear"){events=[];output.textContent="تم مسح العرض.";state.textContent="لا أحداث معروضة.";}
    for(const item of response.events??[])log(item);
    terminalStatus.textContent="student@blackbox:~$ "+command+"\n"+response.message;
    commandInput.value="";
  });
  commandForm.append(commandLabel,run);terminal.append(bar,commandForm,terminalStatus);
  panel.append(notice,terminal);
  const quick=node(doc,"details",undefined,"purple-quick-controls");quick.append(node(doc,"summary","اختصارات تفاعلية (اختياري)"));panel.append(quick);
  if(id==="PT-001"){
    const form=node(doc,"form"),label=node(doc,"label","اسم المنتج (مطابقة حرفية)");
    const input=node(doc,"input");input.type="text";input.maxLength=160;input.dir="auto";input.placeholder="Notebook";label.append(input);
    const submit=node(doc,"button","اختبار البحث");submit.type="submit";
    form.append(label,submit);form.addEventListener("submit",event=>{event.preventDefault();log(model.search(input.value));});
    quick.append(form,node(doc,"p","جرّب Notebook، واسم Analyst's handbook، ثم Missing product لتطابق مراجع الأسئلة التدريبية."));
    actions.append(button(doc,"اختبار قراءة جدول العملاء",()=>log(model.readCustomers())));
  } else {
    quick.append(node(doc,"p","افحص الجلسات قبل إبطال جلسات الموظف وبعده، وقارن الجلسة غير المتأثرة."));
    for(const session of ["old-employee","new-employee","other-user"])actions.append(button(doc,"فحص "+session,()=>log(model.checkSession(session))));
    actions.append(button(doc,"إبطال جلسات الموظف",()=>log(model.revoke())));
  }
  actions.append(button(doc,"إعادة المحاكاة",resetModel));
  quick.append(actions);panel.append(state,output);container.replaceChildren(panel);
}
export function mountPurpleIncident(container,lab,signal) {
  const doc=container.ownerDocument,panel=node(doc,"section",undefined,"purple-incident-panel");
  const status=node(doc,"p","جارٍ تحميل أدلة الحادثة…");status.setAttribute("role","status");
  const label=node(doc,"label","البحث في السجل"),search=node(doc,"input");search.type="search";search.maxLength=160;search.dir="auto";search.placeholder="معرّف الطلب، المستخدم أو الحدث";search.disabled=true;label.append(search);
  const list=node(doc,"div",undefined,"purple-log-lines");list.tabIndex=0;list.setAttribute("aria-label","أسطر الحادثة");
  const picked=new Set();let rows=[];
  const noteLabel=node(doc,"label","القرائن المحددة (يمكن نسخها إلى تقريرك)"),notes=node(doc,"textarea");notes.readOnly=true;notes.dir="ltr";noteLabel.append(notes);
  const reset=button(doc,"مسح تحديد القرائن",()=>{picked.clear();render();});
  const retry=button(doc,"إعادة تحميل السجل",()=>{void load();});retry.hidden=true;
  function render(){
    if(signal.aborted)return;
    const visible=filterIncident(rows,search.value);
    list.replaceChildren(...visible.map(row=>{
      const label=node(doc,"label"),check=node(doc,"input");check.type="checkbox";check.checked=picked.has(row.line);
      check.setAttribute("aria-label","تحديد السطر "+row.line);
      const code=node(doc,"code",row.line+" | "+row.value);code.dir="ltr";
      check.addEventListener("change",()=>{if(check.checked)picked.add(row.line);else picked.delete(row.line);updateNotes();});
      label.append(check,code);return label;
    }));
    status.textContent="عرض "+visible.length+" من "+rows.length+" سطور (بما فيها ملاحظات المصدر).";
    updateNotes();
  }
  function updateNotes(){notes.value=rows.filter(row=>picked.has(row.line)).map(row=>lab.evidence+":"+row.line+" | "+row.value).join("\n");reset.disabled=!picked.size;}
  async function load(){
    retry.hidden=true;status.textContent="جارٍ تحميل أدلة الحادثة…";
    try{const text=await readPurpleSource(lab,"evidence",signal);if(signal.aborted)return;rows=numberedIncident(text);search.disabled=false;render();}
    catch{if(!signal.aborted){status.textContent="تعذّر تحميل أدلة الحادثة. حاول مجددًا أو نزّل الأصل.";retry.hidden=false;}}
  }
  search.addEventListener("input",render);
  reset.disabled=true;panel.append(label,status,retry,list,noteLabel,reset);container.replaceChildren(panel);void load();
}
