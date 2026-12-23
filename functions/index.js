import { requireBlackBoxAdmin, requireBlackBoxReviewer, buildBlackBoxTrainingOverview } from "./admin-operations.js";
import {createBusinessMetricsHandler} from "./admin-business-metrics.js";
import {createPremiumSocAssessment} from "./suite-premium-assessment.js";
import {readPremiumSoc} from "./suite-premium-content.js";
import { createAdminMetricsHandler } from './admin-auth-metrics.js';
import { allocateGradingSession } from './session-store.js';
import { submitVerifiedGrading } from './grading-submission.js';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { onCall, onRequest, HttpsError } from 'firebase-functions/v2/https';
import { lookupPublicCertificate, requireCertificateId } from './certificate-registry.js';
import { issueVerifiedGroupCertificate } from './certificate-issuance-service.js';
import { requireCaseId } from './grading-core.js';
import { membershipForClient } from './suite-membership.js';
import { getAuth } from 'firebase-admin/auth';
import { getApps, initializeApp as initializeSecondaryApp } from 'firebase-admin/app';
import { linkCyberTraceIdentity, currentCyberTraceLink, unlinkCyberTraceIdentity } from './cybertrace-identity-service.js';
import { requireLabStageKey, beginLabStageAssessment, submitLabStageAssessment } from './lab-stage-assessment.js';
import { beginDefenseFinalExam, submitDefenseFinalExam, submitDefensePortfolio,
  getMyDefenseReadiness, readDefensePortfolioForReview, reviewDefensePortfolio,
} from './defense-final-service.js';
import { startVerifiedSocSession, submitVerifiedSocSession } from './soc-verified-service.js';
import { requireVerifiedSocId } from './soc-verified-core.js';

import { requirePurpleAssessment, beginPurpleAssessment, submitPurpleAssessment } from './purple-assessment-service.js';

import { institutionalReportOperation, validateInstitutionalRequest } from './institutional-report-service.js';

initializeApp();
const db = getFirestore();
const REGION = 'us-central1';
// Server-owned rubrics are deliberately NOT provided by the client.
// No case is enabled until a trusted rubric is provisioned by an administrator
// in server-only /gradingRubrics/{caseId} (client Firestore rules deny access).
const authUid = request => {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Sign in first.');
  return request.auth.uid;
};
const invalid = () => new HttpsError('failed-precondition', 'Challenge unavailable or invalid.');
export const startGradingSession = onCall({ region: REGION, enforceAppCheck: true, maxInstances: 10 }, async request => {
  const uid = authUid(request);
  let caseId;
  try { caseId = requireCaseId(request.data?.caseId); } catch { throw new HttpsError('invalid-argument', 'Invalid case ID.'); }
  const rubricSnap = await db.doc(`gradingRubrics/${caseId}`).get();
  if (!rubricSnap.exists || rubricSnap.data()?.enabled !== true) throw invalid();
  try {
    return await allocateGradingSession(db, FieldValue, uid, caseId);
  } catch (error) {
    if (error?.message === 'quota-exceeded') throw new HttpsError('resource-exhausted', 'Hourly session limit reached.');
    throw new HttpsError('internal', 'Unable to start a grading session.');
  }
});
export const submitGradingAnswer = onCall({ region: REGION, enforceAppCheck: true, maxInstances: 10 }, async request => {
  const uid = authUid(request);
  const { sessionId, answer } = request.data ?? {};
  let caseId;
  try {
    caseId = requireCaseId(request.data?.caseId);
    if (typeof sessionId !== 'string' || !/^[0-9a-f-]{36}$/.test(sessionId)) throw new Error('invalid-session-id');
    if (typeof answer !== 'string' || answer.length > 256) throw new Error('invalid-answer');
  } catch { throw new HttpsError('invalid-argument', 'Invalid submission.'); }
  try {
    return await submitVerifiedGrading(db, FieldValue, { uid, caseId, sessionId, answer });
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    throw invalid();
  }
});

// Additional server-side assessment of BLACKBOX stage KNOWLEDGE (not sufficient
// for a practical credential without independently verified lab evidence).
// Only reviewed, administrator-installed public/private challenge pairs run.
export const beginVerifiedLabStage = onCall({
  region: REGION, enforceAppCheck: true, maxInstances: 5,
}, async request => {
  const uid=authUid(request);
  if(!request.data||Object.keys(request.data).length!==1)throw new HttpsError('invalid-argument','Only stageKey is accepted.');
  let stageKey;
  try{stageKey=requireLabStageKey(request.data.stageKey);}
  catch{throw new HttpsError('invalid-argument','Invalid stage.');}
  try{return await beginLabStageAssessment(db,FieldValue,{uid,stageKey});}
  catch(error){
    if(error.message==='lab-stage-quota-exceeded')throw new HttpsError('resource-exhausted','Assessment rate limit reached.');
    throw new HttpsError('failed-precondition','Trusted stage assessment not available for this stage.');
  }
});

export const submitVerifiedLabStage = onCall({
  region: REGION, enforceAppCheck: true, maxInstances: 5,
}, async request => {
  const uid=authUid(request);
  if(!request.data||Object.keys(request.data).length!==3||
    !Object.hasOwn(request.data,'stageKey')||!Object.hasOwn(request.data,'sessionId')||
    !Object.hasOwn(request.data,'responses'))throw new HttpsError('invalid-argument','Invalid assessment submission.');
  let stageKey;
  try{stageKey=requireLabStageKey(request.data.stageKey);}
  catch{throw new HttpsError('invalid-argument','Invalid stage.');}
  try{return await submitLabStageAssessment(db,FieldValue,{
    uid,stageKey,sessionId:request.data.sessionId,responses:request.data.responses,
  });}
  catch{throw new HttpsError('failed-precondition','Session expired, already used, or invalid.');}
});

// Independent BLACKBOX defensive-analysis group final. It is a KNOWLEDGE
// assessment with private administrator-provisioned questions and rubric,
// not a trustworthy attestation of VM execution or an issuing endpoint.
const strictRequest=(data,keys)=>data&&typeof data==='object'&&!Array.isArray(data)&&
  Object.keys(data).length===keys.length&&keys.every(key=>Object.hasOwn(data,key));
const reviewerUid=async request=>{
  const uid=authUid(request);
  if(request.auth?.token?.certificateReviewer!==true)
    throw new HttpsError('permission-denied','Certificate evidence reviewer claim required.');
  try { return await requireBlackBoxReviewer(request, getAuth, uid); }
  catch { throw new HttpsError('permission-denied','Current reviewer session required.'); }
};
export const beginDefenseFinalCapstone = onCall({
  region:REGION,enforceAppCheck:true,maxInstances:5,
},async request=>{
  const uid=authUid(request);
  if(request.data&&Object.keys(request.data).length)
    throw new HttpsError('invalid-argument','No client examination selector accepted.');
  try{return await beginDefenseFinalExam(db,FieldValue,uid);}
  catch(error){
    if(error?.message==='exam-quota-exceeded')
      throw new HttpsError('resource-exhausted','Exam attempt limit reached.');
    throw new HttpsError('failed-precondition','Reviewed final examination not available.');
  }
});
export const submitDefenseFinalCapstone = onCall({
  region:REGION,enforceAppCheck:true,maxInstances:5,
},async request=>{
  const uid=authUid(request);
  if(!strictRequest(request.data,['sessionId','responses']))
    throw new HttpsError('invalid-argument','Only sessionId and responses accepted.');
  try{return await submitDefenseFinalExam(db,FieldValue,{uid,...request.data});}
  catch{throw new HttpsError('failed-precondition','Expired, used or invalid final exam submission.');}
});
export const submitDefensePracticalPortfolio = onCall({
  region:REGION,enforceAppCheck:true,maxInstances:5,
},async request=>{
  const uid=authUid(request);
  if(!strictRequest(request.data,['artifacts','consent']))
    throw new HttpsError('invalid-argument','Structured portfolio and explicit consent required.');
  try{return await submitDefensePortfolio(db,FieldValue,{uid,...request.data});}
  catch{throw new HttpsError('failed-precondition','Portfolio cannot be accepted; exam or review requirements are not met.');}
});
export const getMyDefenseFinalReadiness = onCall({
  region:REGION,enforceAppCheck:true,maxInstances:5,
},async request=>{
  const uid=authUid(request);
  if(request.data&&Object.keys(request.data).length)
    throw new HttpsError('invalid-argument','Unexpected parameters.');
  try{return await getMyDefenseReadiness(db,uid);}
  catch{throw new HttpsError('unavailable','Readiness is not available.');}
});
// Privileged internal reviewer functions. Never trust a submitted reviewer UID
// or browser Admin UI state: require trusted Firebase Admin custom claim.
export const getDefensePortfolioForReview = onCall({
  region:REGION,enforceAppCheck:true,maxInstances:5,
},async request=>{
  const reviewer=await reviewerUid(request);
  if(!strictRequest(request.data,['candidateUid'])||
    request.data.candidateUid===reviewer)
    throw new HttpsError('invalid-argument','Candidate identity is invalid.');
  try{return await readDefensePortfolioForReview(db,request.data.candidateUid);}
  catch{throw new HttpsError('not-found','No pending review record.');}
});
export const reviewDefensePracticalPortfolio = onCall({
  region:REGION,enforceAppCheck:true,maxInstances:5,
},async request=>{
  const reviewer=await reviewerUid(request);
  if(!strictRequest(request.data,['candidateUid','decision','reviewNote']))
    throw new HttpsError('invalid-argument','Invalid review fields.');
  try{return await reviewDefensePortfolio(db,FieldValue,{...request.data,reviewerUid:reviewer});}
  catch{throw new HttpsError('failed-precondition','Review cannot be applied.');}
});

// Cross-project identity proof: BLACKBOX Auth and App Check authenticate this
// call; a second, independently verified CyberTrace ID token proves possession
// of the other account. No email matching or client-provided UID is trusted.
const CYBERTRACE_PROJECT_ID = 'cybertrace-48ab0';
const cybertraceVerifier = () => {
  const app = getApps().find(value => value.name === 'cybertrace-token-verifier') ??
    initializeSecondaryApp({projectId:CYBERTRACE_PROJECT_ID},'cybertrace-token-verifier');
  return getAuth(app);
};
export const linkVerifiedCyberTraceAccount = onCall({
  region: REGION, enforceAppCheck: true, maxInstances: 5,
}, async request => {
  const uid=authUid(request), data=request.data;
  if (!data || typeof data !== 'object' || Array.isArray(data) ||
      Object.keys(data).length !== 2 || typeof data.cybertraceIdToken !== 'string' ||
      data.cybertraceIdToken.length > 8192 || data.consent !== true) {
    throw new HttpsError('invalid-argument','Explicit dual-account consent and a CyberTrace token are required.');
  }
  let claims;
  try {
    claims = await cybertraceVerifier().verifyIdToken(data.cybertraceIdToken,true);
  } catch {
    throw new HttpsError('unauthenticated','CyberTrace authentication must be refreshed.');
  }
  try {
    return await linkCyberTraceIdentity(db,FieldValue,{
      blackboxUid:uid,blackboxClaims:request.auth.token,cybertraceClaims:claims,consent:true,
    });
  } catch (error) {
    if (error.message === 'recent-login-required') {
      throw new HttpsError('failed-precondition','Sign in again to both accounts before linking.');
    }
    if (error.message === 'identity-already-linked') {
      throw new HttpsError('already-exists','One of these accounts is already linked to a different identity.');
    }
    throw new HttpsError('failed-precondition','Unable to verify account ownership.');
  }
});

export const getVerifiedCyberTraceLink = onCall({
  region: REGION, enforceAppCheck: true, maxInstances: 5,
}, async request => {
  const uid=authUid(request);
  if (request.data && Object.keys(request.data).length) throw new HttpsError('invalid-argument','Unexpected parameters.');
  try { return await currentCyberTraceLink(db,uid); }
  catch { throw new HttpsError('unavailable','Cannot read account link right now.'); }
});

export const unlinkVerifiedCyberTraceAccount = onCall({
  region: REGION, enforceAppCheck: true, maxInstances: 5,
}, async request => {
  const uid=authUid(request);
  if (!request.data || Object.keys(request.data).length !== 1 || request.data.consent !== true) {
    throw new HttpsError('invalid-argument','Explicit unlink confirmation is required.');
  }
  try { return await unlinkCyberTraceIdentity(db,uid); }
  catch { throw new HttpsError('failed-precondition','Unable to unlink; contact support.'); }
});

// Read-only membership endpoint. This cannot grant Pro access or process payments.
// Requires BLACKBOX Firebase Auth and App Check; the UID is taken exclusively
// from the verified caller, never from submitted data or CyberTrace email.
export const getSuiteMembership = onCall({ region: REGION, enforceAppCheck: true, maxInstances: 10 }, async request => {
  const uid = authUid(request);
  try {
    const snap = await db.doc(`suiteMemberships/${uid}`).get();
    return membershipForClient(snap.exists ? snap.data() : null);
  } catch {
    throw new HttpsError('unavailable', 'Membership status is temporarily unavailable.');
  }
});

// New server-verified SOC pilot. Disabled in production until the admin
// publishes BOTH a public catalog document and private rubric document.
// The existing free browser-scored SOC shifts and CyberTrace XP are untouched.
const socRequest = (data, names) => data && typeof data === 'object' && !Array.isArray(data) &&
  Object.keys(data).length === names.length && names.every(key => Object.hasOwn(data, key));

export const startVerifiedSocShift = onCall({ region: REGION, enforceAppCheck: true, maxInstances: 10 }, async request => {
  const uid = authUid(request);
  if (!socRequest(request.data, ['shiftId'])) throw new HttpsError('invalid-argument', 'Invalid challenge request.');
  let shiftId;
  try { shiftId = requireVerifiedSocId(request.data.shiftId); }
  catch { throw new HttpsError('invalid-argument', 'Unsupported challenge.'); }
  try {
    return await startVerifiedSocSession(db, FieldValue, uid, shiftId);
  } catch (error) {
    if (error?.message === 'quota-exceeded') throw new HttpsError('resource-exhausted', 'Session limit reached. Try again later.');
    if (error?.message === 'challenge-unavailable' || error?.message === 'invalid-private-rubric' || error?.message === 'invalid-public-challenge') {
      throw new HttpsError('failed-precondition', 'Verified SOC training is not enabled yet.');
    }
    throw new HttpsError('unavailable', 'Unable to start verified assessment.');
  }
});

export const submitVerifiedSocShift = onCall({ region: REGION, enforceAppCheck: true, maxInstances: 10 }, async request => {
  const uid = authUid(request);
  if (!socRequest(request.data, ['shiftId', 'sessionId', 'responses', 'correlationId'])) {
    throw new HttpsError('invalid-argument', 'Unexpected submission fields.');
  }
  let shiftId;
  try { shiftId = requireVerifiedSocId(request.data.shiftId); }
  catch { throw new HttpsError('invalid-argument', 'Unsupported challenge.'); }
  try {
    return await submitVerifiedSocSession(db, FieldValue, { ...request.data, uid, shiftId });
  } catch (error) {
    if (error?.message === 'invalid-submission' || error?.message === 'invalid-session-id') {
      throw new HttpsError('invalid-argument', 'Invalid answer format.');
    }
    if (['invalid-or-expired-session', 'rubric-version-mismatch'].includes(error?.message)) {
      throw new HttpsError('failed-precondition', 'Session expired or already used. Start a new challenge.');
    }
    throw new HttpsError('failed-precondition', 'Verified submission could not be accepted.');
  }
});

// Public verification reads ONLY server-issued records. The registry cannot be
// populated from this endpoint or from user-controlled Firestore progress.
// Legacy PDF training records deliberately have no valid certificate ID.
export const verifyIssuedCertificate = onRequest({
  region: REGION, maxInstances: 10,
  cors: [
    'https://blackboxlab.dev', 'https://www.blackboxlab.dev',
    'https://cybertracelab.dev', 'https://www.cybertracelab.dev',
  ],
}, async (request, response) => {
  response.set('Cache-Control', 'no-store');
  response.set('X-Content-Type-Options', 'nosniff');
  response.set('Referrer-Policy', 'no-referrer');
  if (request.method !== 'GET') {
    response.set('Allow', 'GET');
    response.status(405).json({ error: 'method-not-allowed' });
    return;
  }
  let certificateId;
  try { certificateId = requireCertificateId(request.query?.id); }
  catch { response.status(400).json({ error: 'invalid-certificate-id', valid: false }); return; }
  try {
    const record = await lookupPublicCertificate(db, certificateId);
    if (!record) {
      response.status(404).json({ status: 'not-found', valid: false });
      return;
    }
    response.status(200).json(record);
  } catch {
    response.status(503).json({ status: 'unavailable', valid: false });
  }
});

// No group certificate may be issued from production before per-group verified
// rubrics, review, Auth/App Check configuration, and owner approval are complete.
// Changing this gate is a SEPARATE security-reviewed release, not a database toggle.
const CERTIFICATE_ISSUANCE_ENABLED = false;
export const issueGroupCertificate = onCall({
  region: REGION, enforceAppCheck: true, maxInstances: 5,
}, async request => {
  const uid=authUid(request);
  if (!CERTIFICATE_ISSUANCE_ENABLED) {
    throw new HttpsError('failed-precondition', 'Verified certificate issuance is not enabled.');
  }
  const data=request.data;
  if (!data || typeof data!=='object' || Array.isArray(data) ||
      Object.keys(data).length!==3 ||
      !Object.hasOwn(data,'issuer') || !Object.hasOwn(data,'groupId') ||
      data.consent!==true) {
    throw new HttpsError('invalid-argument','Invalid certificate request.');
  }
  try {
    return await issueVerifiedGroupCertificate(db,FieldValue,{
      uid,issuer:data.issuer,groupId:data.groupId,consent:true,
    });
  } catch (error) {
    if (['unsupported-certificate-group','consent-required'].includes(error?.message)) {
      throw new HttpsError('invalid-argument','Unsupported request.');
    }
    if (['group-assessments-not-available','certificate-policy-disabled',
        'verified-assessments-incomplete','identity-link-required'].includes(error?.message)) {
      throw new HttpsError('failed-precondition','Server-graded requirements are not yet met.');
    }
    throw new HttpsError('unavailable','Certificate issuance could not be completed.');
  }
});

// New assessment pilot: independently reviewed fixtures, no client-provided
// scores or identities. Explicit backend release gate; no credential issuance.
const purpleEnabled=()=>{
 if(process.env.PURPLE_VERIFIED_ENABLED!=='true')
  throw new HttpsError('failed-precondition','Verified Purple Team assessment is not enabled.');
};
export const beginVerifiedPurpleAssessment=onCall({region:REGION,enforceAppCheck:true,maxInstances:5},async request=>{
 const uid=authUid(request);purpleEnabled();
 if(!strictRequest(request.data,['assessmentId']))throw new HttpsError('invalid-argument','Invalid assessment request.');
 let assessmentId;
 try{assessmentId=requirePurpleAssessment(request.data.assessmentId);}
 catch{throw new HttpsError('invalid-argument','Unsupported assessment.');}
 try{return await beginPurpleAssessment(db,FieldValue,{uid,assessmentId});}
 catch(error){
  if(error?.message==='purple-quota-exceeded')throw new HttpsError('resource-exhausted','Hourly assessment limit reached.');
  throw new HttpsError('failed-precondition','Reviewed assessment is unavailable.');
 }
});
export const submitVerifiedPurpleAssessment=onCall({region:REGION,enforceAppCheck:true,maxInstances:5},async request=>{
 const uid=authUid(request);purpleEnabled();
 if(!strictRequest(request.data,['assessmentId','sessionId','responses']))throw new HttpsError('invalid-argument','Invalid submission fields.');
 try{return await submitPurpleAssessment(db,FieldValue,{...request.data,uid});}
 catch{throw new HttpsError('failed-precondition','Session invalid, expired, used or assessment unavailable.');}
});

 
// Aggregate-only account statistics; no user records are returned.
// One handler per runtime instance preserves the bounded cache and quota.
const adminMetricsHandler = createAdminMetricsHandler({
  getAuth, HttpsError, enabled: () => process.env.ADMIN_AUTH_METRICS_ENABLED === 'true',
});
export const getAdminAuthMetrics = onCall({
  region: REGION, enforceAppCheck: true, maxInstances: 2, timeoutSeconds: 60,
}, async request => adminMetricsHandler(request));

// Read-only premium pilot. Hard not-for-sale gate denies access.
export const getSuitePremiumSoc = onCall({region:REGION,enforceAppCheck:true,maxInstances:5},async request=>{
 const uid=authUid(request);
 if(!strictRequest(request.data,["scenarioId"]))throw new HttpsError("invalid-argument","Invalid premium request.");
 try{return await readPremiumSoc(db,uid,request.data.scenarioId);}
 catch(error){
  if(error?.message==="invalid-premium-request")throw new HttpsError("invalid-argument","Unsupported scenario.");
  if(error?.message==="premium-access-denied")throw new HttpsError("permission-denied","Premium content is not available.");
  throw new HttpsError("unavailable","Premium scenario unavailable.");
 }
});

// Same BLACKBOX account entitlement on every operation. No client override.
const premiumAssessment=createPremiumSocAssessment(db);
const premiumError=error=>{
 if(["invalid-premium-request","invalid-premium-submission","invalid-premium-answer"].includes(error?.message))return new HttpsError("invalid-argument","Invalid premium assessment request.");
 if(error?.message==="premium-access-denied")return new HttpsError("permission-denied","Premium access unavailable.");
 if(error?.message==="premium-quota")return new HttpsError("resource-exhausted","Hourly limit reached.");
 return new HttpsError("failed-precondition","Premium assessment unavailable or expired.");
};
export const beginSuitePremiumSoc=onCall({region:REGION,enforceAppCheck:true,maxInstances:5},async request=>{
 const uid=authUid(request);
 if(!strictRequest(request.data,["scenarioId"]))throw new HttpsError("invalid-argument","Unexpected request fields.");
 try{return await premiumAssessment.begin(uid,request.data.scenarioId);}
 catch(error){throw premiumError(error);}
});
export const submitSuitePremiumSoc=onCall({region:REGION,enforceAppCheck:true,maxInstances:5},async request=>{
 const uid=authUid(request);
 if(!strictRequest(request.data,["scenarioId","sessionId","responses"]))throw new HttpsError("invalid-argument","Unexpected request fields.");
 try{return await premiumAssessment.submit(uid,request.data.scenarioId,request.data.sessionId,request.data.responses);}
 catch(error){throw premiumError(error);}
});

const businessMetricsHandler=createBusinessMetricsHandler({db,getAuth,HttpsError,enabled:()=>process.env.ADMIN_BUSINESS_METRICS_ENABLED==="true"});
export const getAdminBusinessMetrics=onCall({region:REGION,enforceAppCheck:true,maxInstances:2,timeoutSeconds:30},async request=>businessMetricsHandler(request));

// Private, read-only admin operations pilot. It has no user-list, score-aggregation,
// write, billing or certificate features. App Check is mandatory and roles are
// independently verified against Firebase Admin (including revoked sessions).
export const getAdminTrainingOverview = onCall({
  region: REGION, enforceAppCheck: true, maxInstances: 5,
}, async request => {
  const uid = authUid(request);
  if (request.data != null &&
      (typeof request.data !== 'object' || Array.isArray(request.data) ||
       Object.keys(request.data).length !== 0)) {
    throw new HttpsError('invalid-argument', 'This operation accepts no parameters.');
  }
  try {
    await requireBlackBoxAdmin(request, async () => getAuth(), uid);
  } catch {
    throw new HttpsError('permission-denied', 'Administrator access denied.');
  }
  if (process.env.ADMIN_TRAINING_OVERVIEW_ENABLED !== 'true') return {status:'data_source_not_configured',metrics:null};
  return buildBlackBoxTrainingOverview();
});

// Disabled by default; requires server-provisioned assignments and membership.
// Auth and App Check are not evidence of lab execution.
export const institutionalPilotAttempt = onCall({
 region: REGION, enforceAppCheck: true, maxInstances: 5, timeoutSeconds: 30,
}, async request=>{
 const uid=authUid(request);
 if(process.env.INSTITUTIONAL_PILOT_ENABLED!=='true')
  throw new HttpsError('failed-precondition','Institutional pilot is not enabled.');
 try{validateInstitutionalRequest(request.data);}catch{
  throw new HttpsError('invalid-argument','Invalid institutional request.');
 }
 const jwt=/^Bearer ([A-Za-z0-9._-]{1,8192})$/.exec(request.rawRequest?.headers?.authorization||'')?.[1];
 let cybertraceUid=null;
 try{
  if(!jwt||(await getAuth().verifyIdToken(jwt,true)).uid!==uid)throw Error('invalid identity');
  if(request.data.action==='cybertrace'){
   const claims=await cybertraceVerifier().verifyIdToken(request.data.cybertraceIdToken,true);
   if(claims.aud!=='cybertrace-48ab0')throw Error('invalid project');
   cybertraceUid=claims.uid;
  }
 }catch{throw new HttpsError('unauthenticated','Refresh the linked account authentication.');}
 try{return await institutionalReportOperation(db,{uid,data:request.data,cybertraceUid});}
 catch(error){
  const codes=['invalid-argument','permission-denied','failed-precondition'];
  if(codes.includes(error?.message))throw new HttpsError(error.message,'Institutional request rejected.');
  throw new HttpsError('unavailable','Institutional service unavailable.');
 }
});
