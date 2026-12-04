// Server-only premium content service. No purchase, entitlement grant or reward.
import {suiteFeatureAllowed} from "./suite-membership.js";
export const PREMIUM_SOC_IDS=Object.freeze(["PRO-SOC-001","PRO-SOC-002","PRO-SOC-003"]);
const validText=(v,max)=>typeof v==="string"&&v.trim().length>0&&v.length<=max;
const slug=v=>typeof v==="string"&&/^[a-z0-9-]{1,40}$/.test(v);
// Explicit output projection: never return private rubric, owner, billing or
// arbitrary Firestore fields. Reviewed synthetic content only.
export function projectPremiumSoc(raw,scenarioId=raw?.id){
 if(!raw||raw.schemaVersion!==1||!PREMIUM_SOC_IDS.includes(scenarioId)||raw.id!==scenarioId||raw.reviewed!==true||raw.enabled!==true||
 !validText(raw.title,120)||!validText(raw.brief,4000)||!Array.isArray(raw.evidence)||
 raw.evidence.length<3||raw.evidence.length>20||!raw.evidence.every(s=>validText(s,1200))||
 !Array.isArray(raw.tasks)||raw.tasks.length<3||raw.tasks.length>10)throw Error("premium-content-unavailable");
 const tasks=raw.tasks.map(t=>{
  if(!t||!slug(t.id)||!validText(t.prompt,600))throw Error("premium-content-unavailable");
  return {id:t.id,prompt:t.prompt};
 });
 if(new Set(tasks.map(t=>t.id)).size!==tasks.length)throw Error("premium-content-unavailable");
 return {schemaVersion:1,id:scenarioId,title:raw.title,brief:raw.brief,evidence:[...raw.evidence],tasks,credentialEligible:false};
}
export async function readPremiumSoc(db,uid,scenarioId){
 if(typeof uid!=="string"||!uid.length||uid.length>128||uid.includes("/")||!PREMIUM_SOC_IDS.includes(scenarioId))throw Error("invalid-premium-request");
 return db.runTransaction(async tx=>{
  const member=await tx.get(db.doc("suiteMemberships/"+uid));
  if(!suiteFeatureAllowed(member.exists?member.data():null,"advanced-soc"))throw Error("premium-access-denied");
  const scenario=await tx.get(db.doc("suitePremiumSoc/"+scenarioId));
  if(!scenario.exists)throw Error("premium-content-unavailable");
  return projectPremiumSoc(scenario.data(),scenarioId);
 });
}
