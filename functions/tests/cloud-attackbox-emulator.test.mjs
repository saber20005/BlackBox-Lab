import test,{before,after} from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {readFile} from "node:fs/promises";
import {createCloudLabControl,CLOUD_LAB_POLICY as P} from "../cloud-attackbox-control.js";
if(!process.env.FIRESTORE_EMULATOR_HOST){
 test("Cloud AttackBox integration requires local emulator",{skip:true},()=>{});
}else{
 assert.match(process.env.FIRESTORE_EMULATOR_HOST,/^(localhost|127\.0\.0\.1):\d+$/);
 assert(process.env.BLACKBOX_FIREBASE_TEST_DEPS);
 const require=createRequire(process.env.BLACKBOX_FIREBASE_TEST_DEPS+"/package.json");
 const {initializeApp,deleteApp}=require("firebase-admin/app");
 const {getFirestore}=require("firebase-admin/firestore");
 const {initializeTestEnvironment,assertFails}=require("@firebase/rules-unit-testing");
 const {doc,getDoc,setDoc}=require("firebase/firestore");
 const projectId="demo-blackbox-account-tests";
 let app,db,environment,control,t=Date.now();
 before(async()=>{
  const [host,port]=process.env.FIRESTORE_EMULATOR_HOST.split(":");
  environment=await initializeTestEnvironment({projectId,firestore:{host,port:Number(port),rules:await readFile(new URL("../../firestore.rules",import.meta.url),"utf8")}});
  await environment.clearFirestore();
  app=initializeApp({projectId},"cloud-attackbox-tests");
  db=getFirestore(app);control=createCloudLabControl(db,{clock:()=>t});
 });
 after(async()=>{if(environment)await environment.cleanup();if(app)await deleteApp(app);});
 test("transactional reservation, owner isolation, one-time tickets and cleanup",async()=>{
  await assert.rejects(control.reserve("alice","arbitrary-image"),/unsupported-lab/);
  const reservations=await Promise.all(Array.from({length:4},()=>control.reserve("alice",P.labId)));
  assert.equal(new Set(reservations.map(r=>r.sessionId)).size,1);
  const id=reservations[0].sessionId;
  await assert.rejects(control.issueTicket("alice",id),/session-unavailable/);
  await assert.rejects(control.status("bob",id),/session-unavailable/);
  const claims=await Promise.allSettled([control.claim(id),control.claim(id)]);
  assert.equal(claims.filter(x=>x.status==="fulfilled").length,1);
  await assert.rejects(control.markReady(id,"arbitrary-runtime"),/invalid-runtime/);
  await control.markReady(id,id);
  assert.equal((await control.status("alice",id)).status,"ready");
  const first=await control.issueTicket("alice",id);
  const ticket=await control.issueTicket("alice",id);
  await assert.rejects(control.consumeTicket("alice",id,first.token),/ticket-invalid/);
  await assert.rejects(control.consumeTicket("bob",id,ticket.token),/session-unavailable/);
  const stored=(await db.doc("cloudAttackboxControl/pilot").get()).data();
  assert(!JSON.stringify(stored).includes(ticket.token));
  const uses=await Promise.allSettled([control.consumeTicket("alice",id,ticket.token),control.consumeTicket("alice",id,ticket.token)]);
  assert.equal(uses.filter(x=>x.status==="fulfilled").length,1);
  assert.equal(uses.find(x=>x.status==="fulfilled").value.runtimeId,id);
  const expiring=await control.issueTicket("alice",id);t+=P.ticketMs;
  await assert.rejects(control.consumeTicket("alice",id,expiring.token),/ticket-invalid/);
  const beforeStop=await control.issueTicket("alice",id);
  await assert.rejects(control.confirmRemoved(id),/cleanup-not-requested/);
  await assert.rejects(control.requestStop("bob",id),/session-unavailable/);
  await control.requestStop("alice",id);
  await assert.rejects(control.consumeTicket("alice",id,beforeStop.token),/ticket-invalid/);
  await assert.rejects(control.reserve("alice",P.labId),/cleanup-pending/);
  await control.confirmRemoved(id);
  for(let i=1;i<P.maxStartsPerHour;i++){
   const s=await control.reserve("alice",P.labId);await control.requestStop("alice",s.sessionId);await control.confirmRemoved(s.sessionId);
  }
  await assert.rejects(control.reserve("alice",P.labId),/quota/);
  assert.equal((await db.doc("blackboxUsers/alice/state/progress").get()).exists,false);
 });
 test("capacity includes expired leases until trusted cleanup, late ready rejected",async()=>{
  t+=3600_000;
  const results=await Promise.allSettled(Array.from({length:P.maxSessions+1},(_,i)=>control.reserve("learner-"+i,P.labId)));
  assert.equal(results.filter(x=>x.status==="fulfilled").length,P.maxSessions);
  const leases=results.filter(x=>x.status==="fulfilled").map(x=>x.value);
  await control.claim(leases[0].sessionId);
  t+=P.provisionMs;
  await assert.rejects(control.markReady(leases[0].sessionId,leases[0].sessionId),/session-unavailable/);
  assert.equal((await control.collectExpired()).length,P.maxSessions);
  await assert.rejects(control.reserve("new-user",P.labId),/capacity/);
  for(const lease of leases)await control.confirmRemoved(lease.sessionId);
  const s=await control.reserve("new-user",P.labId);
  await control.claim(s.sessionId);await control.markReady(s.sessionId,s.sessionId);
  t+=P.leaseMs;
  await assert.rejects(control.issueTicket("new-user",s.sessionId),/session-unavailable/);
  assert.equal((await control.collectExpired()).length,1);
  await control.confirmRemoved(s.sessionId);
 });
 test("clients cannot read or forge control registry or quota records",async()=>{
  for(const client of [environment.unauthenticatedContext(),environment.authenticatedContext("alice"),environment.authenticatedContext("admin",{admin:true})]){
   const fs=client.firestore();
   for(const path of ["cloudAttackboxControl/pilot","cloudAttackboxQuotas/forged"]){
    await assertFails(getDoc(doc(fs,path)));
    await assertFails(setDoc(doc(fs,path),{sessions:[]}));
   }
  }
 });
}
