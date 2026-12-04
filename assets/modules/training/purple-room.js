// Browser-only mission state. No network, shell, credentials or trusted awards.
import {createBrowserControlModel} from "./purple-browser-workbench.js";
const objectives={
 "PT-001":[["found","ابحث عن منتج موجود"],["empty","اختبر البحث عن منتج غير موجود"],["denial","تحقق من رفض قراءة بيانات العملاء"]],
 "PT-002":[["baseline","افحص جلسة الموظف قبل الاحتواء"],["revoke","أبطل جلسات الموظف"],["old","تحقق من رفض الجلسة القديمة بعد الإبطال"],["other","تحقق من استمرار وصول المستخدم الآخر بعد الإبطال"]]
};
export function createPurpleRoom(id){
 if(!Object.hasOwn(objectives,id))throw Error("Unknown room");
 let model,active=false,done=new Set(),events=[],seq=0,revoked=false;
 function snapshot(){return {active,completed:done.size,total:objectives[id].length,tasks:objectives[id].map(([key,label])=>({key,label,done:done.has(key)})),events:events.map(e=>({...e})),revoked};}
 function start(){model=createBrowserControlModel(id);active=true;done=new Set();events=[];seq=0;revoked=false;return snapshot();}
 function stop(){active=false;return snapshot();}
 function execute(command){
  if(!active)return {error:"شغّل بيئة التدريب أولًا."};
  if(typeof command!=="string"||command.length>200||/[\r\n\x00]/.test(command))return {error:"أمر غير صالح."};
  const value=command.trim();let row;
  if(id==="PT-001"){
   if(value.startsWith("search ")&&value.slice(7).length<=160)row=model.search(value.slice(7));
   else if(value==="read customers")row=model.readCustomers();
  }else{
   if(/^check (old-employee|new-employee|other-user)$/.test(value))row=model.checkSession(value.slice(6));
   else if(value==="revoke employee")row=model.revoke();
  }
  if(!row)return {error:"الأمر غير متاح في هذه المحاكاة. استخدم help لمعرفة الأوامر."};
  if(id==="PT-001"){
   if(row.event==="search"&&row.rows>0)done.add("found");
   if(row.event==="search"&&row.request_id==="local-003"&&row.rows===0)done.add("empty");
   if(row.event==="access_control"&&row.outcome==="denied")done.add("denial");
  }else{
   if(!revoked&&row.event==="access_check"&&row.session==="old-employee"&&row.allowed)done.add("baseline");
   if(row.event==="revocation"&&row.revoked===2){revoked=true;done.add("revoke");}
   if(revoked&&row.event==="access_check"&&row.session==="old-employee"&&!row.allowed)done.add("old");
   if(revoked&&row.event==="access_check"&&row.session==="other-user"&&row.allowed)done.add("other");
  }
  events.push({lab:id,source:"browser-simulation",...row,sequence:++seq});
  if(events.length>50)events.shift();
  return {row:{...row},state:snapshot()};
 }
 return {start,stop,execute,snapshot};
}
