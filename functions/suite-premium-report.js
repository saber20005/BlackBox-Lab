import {suiteFeatureAllowed} from './suite-membership.js';
import {PREMIUM_SOC_IDS,projectPremiumSoc} from './suite-premium-content.js';
import {premiumResultKey} from './suite-premium-assessment.js';
const validUid=v=>typeof v==='string'&&v.length>0&&v.length<=128&&!v.includes('/');
export function createPremiumReportReader(db,{clock=Date.now,authorize=suiteFeatureAllowed}={}){
 return async uid=>{
  if(!validUid(uid))throw Error('invalid-premium-request');
  return db.runTransaction(async tx=>{
   const now=clock();if(!Number.isSafeInteger(now)||now<0)throw Error('invalid-clock');
   const member=await tx.get(db.doc('suiteMemberships/'+uid));
   if(!authorize(member.exists?member.data():null,'advanced-reports',now))throw Error('premium-access-denied');
   const scenarios=await Promise.all(PREMIUM_SOC_IDS.map(async id=>{
    const c=await tx.get(db.doc('suitePremiumSoc/'+id));
    if(!c.exists)return {id,status:'unavailable',bestScore:null};
    const raw=c.data();let exercise;
    try{exercise=projectPremiumSoc(raw,id);}catch{return {id,status:'unavailable',bestScore:null};}
    if(!Number.isSafeInteger(raw.version)||raw.version<1||raw.version>1000000||exercise.tasks.length!==5)return {id,status:'unavailable',bestScore:null};
    const p=await tx.get(db.doc('suitePremiumSocResults/'+premiumResultKey(uid,id)));
    const base={id,title:exercise.title,version:raw.version};
    if(!p.exists)return {...base,status:'not-attempted',bestScore:null};
    const r=p.data();
    if(r.schemaVersion!==1||r.uid!==uid||r.scenarioId!==id||!Number.isSafeInteger(r.version)||r.version<1||r.version>1000000||!Number.isInteger(r.bestScore)||r.bestScore<0||r.bestScore>100||r.bestScore%20!==0||!Number.isSafeInteger(r.updatedAtMs)||r.updatedAtMs<0||r.updatedAtMs>now)throw Error('premium-report-invalid-result');
    if(r.version!==raw.version)return {...base,status:'version-changed',bestScore:null};
    return {...base,status:'assessed',bestScore:r.bestScore,updatedAtMs:r.updatedAtMs};
   }));
   const assessed=scenarios.filter(s=>s.status==='assessed');
   return {schemaVersion:1,asOf:new Date(now).toISOString(),scenarios,availableScenarios:scenarios.filter(s=>s.status!=='unavailable').length,assessedScenarios:assessed.length,averageBestScore:assessed.length?Math.round(assessed.reduce((n,s)=>n+s.bestScore,0)/assessed.length):null,credentialEligible:false,scoreKind:'verified-knowledge-only'};
  });
 };
}
