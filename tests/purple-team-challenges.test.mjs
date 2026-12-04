import test from "node:test";
import assert from "node:assert/strict";
import {challengesFor,newChallengeState,revealChallengeHint,challengeHints,submitChallenge,challengeExplanation} from "../assets/modules/training/purple-team-challenges.js";

const answers={
 "sql-table":"products","sql-denial":"denied","sql-empty":"0",
 "sql-request":"req-7284","sql-rows":"18400","sql-principal":"catalog_reader",
 "session-count":"2","session-other":"other-user","session-old":"false",
 "identity-denied":"2","identity-time":"10:42:33","identity-file":"payroll_2026.xlsx"
};
test("12 unique evidence questions, three per lab and role, no answer exposed by prompt API",()=>{
 const ids=[];
 for(const lab of ["PT-001","PT-002"])for(const side of ["practical","defensive"]){
  const qs=challengesFor(lab,side);assert.equal(qs.length,3);
  for(const q of qs){ids.push(q.id);assert.deepEqual(Object.keys(q),["id","prompt"]);assert(Object.hasOwn(answers,q.id));}
 }
 assert.equal(new Set(ids).size,12);assert.deepEqual(challengesFor("__proto__","practical"),[]);
});
for(const [id,answer] of Object.entries(answers))test(id+" hints, wrong retry, correct answer and idempotent completion",()=>{
 const initial=newChallengeState();
 assert.equal(challengeExplanation(id,initial),"");
 assert.deepEqual(challengeHints(id,initial),[]);
 const invalid=submitChallenge(id,initial," ");assert.equal(invalid.attempts,0);assert.equal(invalid.feedback,"invalid");
 assert.equal(submitChallenge(id,initial,"x".repeat(161)).attempts,0);
 const wrong=submitChallenge(id,initial,"not-an-answer");assert.equal(wrong.attempts,1);assert.equal(wrong.solved,false);
 const hint1=revealChallengeHint(id,wrong),hint2=revealChallengeHint(id,hint1);
 assert.equal(challengeHints(id,hint1).length,1);assert.equal(challengeHints(id,hint2).length,2);
 assert.equal(revealChallengeHint(id,hint2),hint2);
 const solved=submitChallenge(id,hint2,"  "+answer.toUpperCase()+"  ");
 assert.equal(solved.solved,true);assert.equal(solved.attempts,2);assert.equal(solved.hints,2);
 assert(challengeExplanation(id,solved).length>0);
 assert.equal(submitChallenge(id,solved,"wrong"),solved);
 assert.equal(revealChallengeHint(id,solved),solved);
 assert.deepEqual(initial,newChallengeState());
});
test("Arabic digits accepted and unsupported ids fail closed",()=>{
 assert.equal(submitChallenge("sql-rows",newChallengeState(),"١٨٤٠٠").solved,true);
 assert.equal(submitChallenge("identity-time",newChallengeState(),"۱۰:۴۲:۳۳").solved,true);
 assert.throws(()=>submitChallenge("__proto__",newChallengeState(),"x"));
 assert.throws(()=>revealChallengeHint("sql-table",{...newChallengeState(),hints:3}));
});
