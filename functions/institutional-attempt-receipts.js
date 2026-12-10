// Private staging-only receipt writer; never callable from browser.
// Knowledge assessment is not proof of practical execution or credential eligibility.
export function recordInstitutionalAttempt(db,tx,FieldValue,{source,uid,sessionId,assessmentId,score,maxScore,rubricVersion}){
 const validId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
 if(!['blackbox','cybertrace'].includes(source)||!validId(uid)||!validId(sessionId)||!validId(assessmentId)||!Number.isSafeInteger(score)||!Number.isSafeInteger(maxScore)||maxScore<1||maxScore>100||score<0||score>maxScore||!Number.isSafeInteger(rubricVersion)||rubricVersion<1)throw Error('invalid-institutional-receipt');
 const receiptId=source+'-'+sessionId;
 tx.create(db.doc('institutionalAttemptReceipts/'+receiptId),{schemaVersion:1,projectId:'black-box-lab',source,externalUid:uid,receiptId,assessmentId,score,maxScore,rubricVersion:String(rubricVersion),verifiedAt:FieldValue.serverTimestamp(),kind:'immutable-attempt',provenance:'server-grading',assessmentKind:'knowledge-check',credentialEligible:false});
}
