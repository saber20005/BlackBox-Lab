// Private control plane foundation. No exported callable, runtime provisioning,
// remote shell, client credentials, or reward writes. Trusted server use only.
import { createHash, randomBytes, randomUUID } from "node:crypto";
export const CLOUD_LAB_POLICY=Object.freeze({labId:"BB-LINUX-001",maxSessions:8,maxStartsPerHour:3,leaseMs:30*60_000,ticketMs:60_000,provisionMs:2*60_000});
const P=CLOUD_LAB_POLICY;
const sha=value=>createHash("sha256").update(value).digest("hex");
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const deny=code=>{throw new Error(code);};
const requireUid=uid=>{if(typeof uid!=="string"||!uid.length||uid.length>128)deny("invalid-identity");};
const summary=s=>({sessionId:s.id,labId:s.labId,status:s.status,expiresAt:s.expiresAt});
const live=(s,now)=>s.expiresAt>now&&s.status==="ready";
const find=(sessions,id)=>{if(typeof id!=="string"||!uuid.test(id))deny("session-unavailable");const s=sessions.find(x=>x.id===id);if(!s)deny("session-unavailable");return s;};
const owned=(sessions,id,uid)=>{requireUid(uid);const s=find(sessions,id);if(s.uid!==uid)deny("session-unavailable");return s;};
export function createCloudLabControl(db,{clock=Date.now}={}){
 const registry=db.doc("cloudAttackboxControl/pilot");
 function now(){const t=clock();if(!Number.isSafeInteger(t)||t<0)deny("invalid-clock");return t;}
 async function change(action){
  return db.runTransaction(async tx=>{
   const snap=await tx.get(registry);
   const sessions=snap.exists?snap.data().sessions:[];
   if(!Array.isArray(sessions)||sessions.length>P.maxSessions)deny("invalid-control-state");
   const result=await action(sessions,tx,now());
   tx.set(registry,{schemaVersion:1,sessions});
   return result;
  });
 }
 return Object.freeze({
  async reserve(uid,labId){
   requireUid(uid);if(labId!==P.labId)deny("unsupported-lab");
   const id=randomUUID();
   return change(async(sessions,tx,t)=>{
    const existing=sessions.find(s=>s.uid===uid);
    if(existing){
     if(existing.status!=="closing"&&existing.expiresAt>t&&(!["reserved","provisioning"].includes(existing.status)||existing.provisionBy>t))return summary(existing);
     deny("cleanup-pending");
    }
    if(sessions.length>=P.maxSessions)deny("capacity");
    const quotaRef=db.doc("cloudAttackboxQuotas/"+sha(uid));
    const snap=await tx.get(quotaRef);
    const prior=snap.exists?snap.data():null;
    const starts=(prior?.starts??[]).filter(x=>Number.isSafeInteger(x)&&x>t-3600_000);
    if(starts.length>=P.maxStartsPerHour)deny("quota");
    const s={id,uid,labId,status:"reserved",createdAt:t,expiresAt:t+P.leaseMs,provisionBy:t+P.provisionMs,runtimeId:null,ticket:null};
    sessions.push(s);tx.set(quotaRef,{starts:[...starts,t]});
    return summary(s);
   });
  },
  // Adapter MUST claim before launching. The deterministic session ID is the
  // runtime idempotency key. A reserved/claimed lease counts until cleanup.
  async claim(id){
   return change((sessions,_tx,t)=>{
    const s=find(sessions,id);
    if(s.status!=="reserved"||s.provisionBy<=t||s.expiresAt<=t)deny("session-unavailable");
    s.status="provisioning";return {sessionId:s.id,labId:s.labId,expiresAt:s.expiresAt};
   });
  },
  async markReady(id,runtimeId){
   if(typeof runtimeId!=="string"||runtimeId!==id)deny("invalid-runtime");
   return change((sessions,_tx,t)=>{
    const s=find(sessions,id);
    if(s.status!=="provisioning"||s.provisionBy<=t||s.expiresAt<=t)deny("session-unavailable");
    s.runtimeId=runtimeId;s.status="ready";return summary(s);
   });
  },
  async status(uid,id){
   requireUid(uid);
   const snap=await registry.get();
   const s=owned(snap.exists?snap.data().sessions:[],id,uid);
   const t=now();
   return {...summary(s),status:s.status==="closing"?"closing":s.expiresAt<=t||(["reserved","provisioning"].includes(s.status)&&s.provisionBy<=t)?"expired":s.status};
  },
  async issueTicket(uid,id){
   requireUid(uid);
   const token=randomBytes(32).toString("base64url");
   return change((sessions,_tx,t)=>{
    const s=owned(sessions,id,uid);
    if(!live(s,t))deny("session-unavailable");
    const expiresAt=Math.min(s.expiresAt,t+P.ticketMs);
    s.ticket={digest:sha(token),expiresAt};
    return {sessionId:id,token,expiresAt};
   });
  },
  // Only a future authenticated relay may call this after independently
  // validating Firebase identity and Origin. Never forward this ticket to logs.
  async consumeTicket(uid,id,token){
   if(typeof token!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(token))deny("ticket-invalid");
   return change((sessions,_tx,t)=>{
    const s=owned(sessions,id,uid);
    if(!live(s,t)||!s.ticket||s.ticket.expiresAt<=t||s.ticket.digest!==sha(token))deny("ticket-invalid");
    s.ticket=null;return {runtimeId:s.runtimeId,expiresAt:s.expiresAt};
   });
  },
  async requestStop(uid,id){
   return change(sessions=>{
    const s=owned(sessions,id,uid);s.status="closing";s.ticket=null;return summary(s);
   });
  },
  // Called by a future reconciler. Do not free capacity on expiration alone:
  // an orphan could still be running. Retain lease until verified teardown.
  async collectExpired(){
   return change((sessions,_tx,t)=>{
    for(const s of sessions)if(s.expiresAt<=t||(["reserved","provisioning"].includes(s.status)&&s.provisionBy<=t)){s.status="closing";s.ticket=null;}
    return sessions.filter(s=>s.status==="closing").map(s=>({sessionId:s.id,labId:s.labId}));
   });
  },
  async confirmRemoved(id){
   return change(sessions=>{
    const s=find(sessions,id);
    if(s.status!=="closing")deny("cleanup-not-requested");
    sessions.splice(sessions.indexOf(s),1);return {removed:true};
   });
  }
 });
}
