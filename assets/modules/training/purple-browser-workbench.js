import {getPurpleLab} from "./purple-team-catalog.js";
import {MAX_EVIDENCE_BYTES} from "./purple-team-engine.js";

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
export function mountPurpleBrowserLab(container,id,room,onChange=()=>{}) {
 const doc=container.ownerDocument,panel=node(doc,"section",undefined,"purple-browser-panel");
 const notice=node(doc,"p","بيئة تدريب محلية معزولة داخل المتصفح. الأوامر تعمل على نموذج اصطناعي فقط؛ لا توجد آلة افتراضية أو اتصال بأهداف حقيقية.");
 const controls=node(doc,"div",undefined,"purple-actions purple-room-controls");
 const state=node(doc,"p","");state.setAttribute("role","status");
 const launch=button(doc,"تشغيل بيئة التدريب",()=>{room.start();displayAfter=0;history=[];historyIndex=0;feedback.textContent="";render();});
 const stop=button(doc,"إيقاف البيئة",()=>{room.stop();feedback.textContent="تم إيقاف البيئة؛ بقيت النتائج للمراجعة.";render();});
 const reset=button(doc,"إعادة تشغيل البيئة",()=>{if(!doc.defaultView.confirm("ستُمسح نتائج المحاكاة وأهدافها العملية. هل تريد البدء من جديد؟"))return;room.start();displayAfter=0;history=[];historyIndex=0;feedback.textContent="";render();});
 controls.append(launch,stop,reset);
 const split=node(doc,"div",undefined,"purple-room-grid");
 const tasks=node(doc,"section",undefined,"purple-room-tasks");
 const progress=node(doc,"progress");progress.setAttribute("aria-label","الأهداف العملية");
 const taskList=node(doc,"ol");
 const counter=node(doc,"p");counter.setAttribute("role","status");
 tasks.append(node(doc,"h4","الأهداف العملية"),counter,progress,taskList);
 const work=node(doc,"section",undefined,"purple-room-console");
 const target=node(doc,"p",undefined,"purple-target-state");target.setAttribute("role","status");
 const output=node(doc,"pre","شغّل بيئة التدريب لعرض المخرجات.");output.dir="ltr";output.tabIndex=0;
 const feedback=node(doc,"p");feedback.setAttribute("role","status");feedback.className="purple-room-feedback";
 const consoleForm=node(doc,"form");consoleForm.className="purple-command-form";
 const cmdLabel=node(doc,"label","طرفية أوامر التدريب"),cmd=node(doc,"input");cmd.type="text";cmd.maxLength=200;cmd.autocomplete="off";cmd.spellcheck=false;cmd.dir="ltr";cmd.placeholder="help";cmdLabel.append(cmd);
 const enter=node(doc,"button","تنفيذ الأمر");enter.type="submit";consoleForm.append(cmdLabel,enter);
 const actions=node(doc,"div",undefined,"purple-actions purple-room-shortcuts");
 const help=node(doc,"details");help.className="purple-guide";help.append(node(doc,"summary","الأوامر المتاحة"),node(doc,"p",id==="PT-001"?"search Notebook | search Missing product | read customers":"check old-employee | check new-employee | check other-user | revoke employee"));
 const guide=node(doc,"p",id==="PT-001"?"جرّب Notebook، واسم Analyst's handbook، ثم Missing product لتطابق مراجع الأسئلة التدريبية.":"افحص الجلسة القديمة أولًا، ثم أبطل الجلسات وأعد الفحص. إذا أبطلتها قبل تسجيل الحالة الأولية، أعد تشغيل البيئة.");
 guide.className="purple-guide";
 let history=[],historyIndex=0,displayAfter=0;
 function run(value){
  if(value.trim()==="clear"){displayAfter=room.snapshot().events.at(-1)?.sequence??0;feedback.textContent="مُسح العرض فقط؛ الأهداف وحالة البيئة محفوظة.";render();return;}
  if(value.trim()==="reset"){if(doc.defaultView.confirm("ستُمسح نتائج المحاكاة وأهدافها العملية. هل تريد البدء من جديد؟")){room.start();displayAfter=0;feedback.textContent="تمت إعادة تشغيل البيئة.";render();}return;}
  if(value.trim()==="help"){help.open=true;feedback.textContent=id==="PT-001"?"الأوامر: search <اسم المنتج> أو read customers · clear · reset":"الأوامر: check old-employee / new-employee / other-user أو revoke employee · clear · reset";return;}
  const result=room.execute(value);
  feedback.textContent=result.error||("تم تنفيذ الإجراء: "+(result.row.event==="revocation"?"إبطال الجلسات":result.row.event==="access_check"?"فحص الجلسة":result.row.event==="search"?"بحث المنتجات":"فحص صلاحيات القراءة"));
  if(!result.error)render();
 }
 consoleForm.addEventListener("submit",event=>{event.preventDefault();const value=cmd.value;if(value.trim()){history.push(value);if(history.length>30)history.shift();}historyIndex=history.length;run(value);cmd.value="";});
 cmd.addEventListener("keydown",event=>{if(!["ArrowUp","ArrowDown"].includes(event.key)||!history.length)return;event.preventDefault();historyIndex=Math.max(0,Math.min(history.length,historyIndex+(event.key==="ArrowUp"?-1:1)));cmd.value=history[historyIndex]??"";});
 let searchForm=null;
 if(id==="PT-001"){
  searchForm=node(doc,"form");const label=node(doc,"label","اسم المنتج (مطابقة حرفية)");const input=node(doc,"input");input.type="text";input.maxLength=160;input.dir="auto";input.placeholder="Notebook";label.append(input);
  const submit=node(doc,"button","اختبار البحث");submit.type="submit";searchForm.append(label,submit);searchForm.addEventListener("submit",event=>{event.preventDefault();run("search "+input.value);});
  actions.append(button(doc,"اختبار قراءة جدول العملاء",()=>run("read customers")));
 }else{
  for(const session of ["old-employee","new-employee","other-user"])actions.append(button(doc,"فحص "+session,()=>run("check "+session)));
  actions.append(button(doc,"إبطال جلسات الموظف",()=>run("revoke employee")));
 }
 actions.classList.add("purple-guide");
 function render(){
  const s=room.snapshot();
  state.textContent=s.active?"● البيئة قيد التشغيل — محاكاة محلية":"○ البيئة متوقفة";
  launch.disabled=s.active;stop.disabled=!s.active;reset.disabled=!s.active;
  launch.textContent=s.events.length?"تشغيل جلسة جديدة (مسح النتائج)":"تشغيل بيئة التدريب";
  cmd.disabled=enter.disabled=!s.active;
  for(const control of actions.querySelectorAll("button"))control.disabled=!s.active;
  if(searchForm)for(const control of searchForm.querySelectorAll("input,button"))control.disabled=!s.active;
  progress.max=s.total;progress.value=s.completed;
  counter.textContent=s.completed+" / "+s.total+" أهداف منفذة";
  taskList.replaceChildren(...s.tasks.map(t=>{const item=node(doc,"li",(t.done?"✓ ":"○ ")+t.label);item.dataset.done=String(t.done);return item;}));
  target.textContent=id==="PT-002"?(s.revoked?"حالة الهدف: جلستا الموظف مبطلتان · جلسة المستخدم الآخر فعالة":"حالة الهدف: الجلسات الثلاث فعالة عند بدء المحاكاة"):"حالة الهدف: نموذج متجر · البحث متاح · جدول العملاء محمي";
  if(!s.active&&!s.events.length)target.textContent="الهدف غير مشغّل";
  const shown=s.events.filter(row=>row.sequence>displayAfter);
  output.textContent=shown.length?shown.map(row=>JSON.stringify(row)).join("\n"):s.active?"البيئة جاهزة. نفّذ أول أمر.":"شغّل بيئة التدريب لعرض المخرجات.";
  output.scrollTop=output.scrollHeight;
  onChange(s);
 }
 work.append(node(doc,"h4","مساحة العمل"),target,guide,consoleForm,help);
 if(searchForm){searchForm.classList.add("purple-guide");work.append(searchForm);}
 work.append(actions,feedback,output);split.append(tasks,work);panel.append(notice,controls,state,split);container.replaceChildren(panel);render();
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
