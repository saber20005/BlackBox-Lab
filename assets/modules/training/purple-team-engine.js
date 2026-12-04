import {getPurpleLab} from "./purple-team-catalog.js";
export const MAX_EVIDENCE_BYTES = 32768;
const fixtures = Object.freeze({
 "PT-001": [
  {event:"search",request_id:"local-001",parameterized:true,table:"products",rows:1},
  {event:"search",request_id:"local-002",parameterized:true,table:"products",rows:1},
  {event:"search",request_id:"local-003",parameterized:true,table:"products",rows:0},
  {event:"access_control",request_id:"local-004",table:"customers",outcome:"denied"},
  {event:"control_test",outcome:"passed"}
 ],
 "PT-002": [
  {event:"baseline",session:"old-employee",allowed:true},
  {event:"revocation",owner:"employee",revoked:2},
  {event:"access_check",session:"old-employee",allowed:false},
  {event:"access_check",session:"new-employee",allowed:false},
  {event:"access_check",session:"other-user",allowed:true},
  {event:"control_test",outcome:"passed"}
 ]
});
export function inspectPurpleEvidence(id,text) {
 const lab=getPurpleLab(id);
 if(!lab) return {valid:false,reason:"مختبر غير معروف."};
 if(typeof text!=="string"||new TextEncoder().encode(text).length>MAX_EVIDENCE_BYTES)
   return {valid:false,reason:"حجم الملف يتجاوز 32 KiB أو نوعه غير مدعوم."};
 const lines=text.trim().split(/\r?\n/), expected=fixtures[id];
 if(lines.length!==expected.length) return {valid:false,reason:"عدد أحداث النتائج لا يطابق المختبر المختار."};
 for(let i=0;i<expected.length;i++){
  let row;
  try{row=JSON.parse(lines[i]);}catch{return {valid:false,reason:"السطر "+(i+1)+" ليس JSON صالحًا."};}
  const wanted={lab:id,source:"local-control-test",...expected[i]};
  if(!row||typeof row!=="object"||Array.isArray(row)||Object.keys(row).length!==Object.keys(wanted).length||
    Object.keys(wanted).some(key=>!Object.hasOwn(row,key)||row[key]!==wanted[key]))
   return {valid:false,reason:"نتيجة السطر "+(i+1)+" لا تطابق السلوك المتوقع."};
 }
 return {valid:true,matched:expected.length,verifiedByServer:false,reason:"الملف مطابق لبنية النتائج والسلوك المتوقع. هذه مراجعة محلية قابلة للتزوير، وليست إثباتًا لتنفيذ المختبر."};
}
