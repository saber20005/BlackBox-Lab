import test from "node:test";
import assert from "node:assert/strict";
import {projectPremiumSoc,readPremiumSoc} from "../suite-premium-content.js";
const fixture={schemaVersion:1,id:"PRO-SOC-001",reviewed:true,enabled:true,title:"Synthetic incident",brief:"Review the incident.",evidence:["record A","record B","record C"],tasks:[{id:"one",prompt:"Find evidence",answer:"private"},{id:"two",prompt:"Explain sequence"},{id:"three",prompt:"Propose containment"}],rubric:"private",billing:"private"};
test("premium projection returns only reviewed public exercise fields",()=>{
 const result=projectPremiumSoc(fixture);
 assert.deepEqual(Object.keys(result),["schemaVersion","id","title","brief","evidence","tasks","credentialEligible"]);
 assert.equal(result.credentialEligible,false);
 assert(!JSON.stringify(result).includes("private"));
 assert.deepEqual(result.tasks[0],{id:"one",prompt:"Find evidence"});
 for(const patch of [{reviewed:false},{enabled:false},{id:"other"},{evidence:[]},{tasks:[fixture.tasks[0],fixture.tasks[0],fixture.tasks[2]]},{title:""}])assert.throws(()=>projectPremiumSoc({...fixture,...patch}),/premium-content-unavailable/);
});
test("pre-sale gate rejects even trusted membership without loading private content",async()=>{
 let reads=[];
 const db={doc:path=>path,runTransaction:fn=>fn({get:async path=>{reads.push(path);return {exists:true,data:()=>({schemaVersion:1,plan:"cybertrace-blackbox-pro",status:"active",source:"trusted-billing",expiresAt:new Date(Date.now()+3600000).toISOString()})};}})};
 await assert.rejects(readPremiumSoc(db,"alice","PRO-SOC-001"),/premium-access-denied/);
 assert.deepEqual(reads,["suiteMemberships/alice"]);
 await assert.rejects(readPremiumSoc(db,"alice","other"),/invalid-premium-request/);
 await assert.rejects(readPremiumSoc(db,"alice/other","PRO-SOC-001"),/invalid-premium-request/);
 assert.equal(reads.length,1);
});
