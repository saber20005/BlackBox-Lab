import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {EVIDENCE_EVENTS,assessEvidence} from '../assets/modules/training/joint-mission-evidence.mjs';
const all=EVIDENCE_EVENTS.map(e=>e.id);
test('mission evidence exactly matches existing synthetic replay',()=>{
 const rows=readFileSync(new URL('../training-kit/purple-team/pt-002-incident.txt',import.meta.url),'utf8').trim().split('\n').filter(l=>!l.startsWith('#'));
 assert.deepEqual(EVIDENCE_EVENTS.map(e=>e.raw),rows);
 assert.equal(new Set(all).size,7);
});
test('evidence and ordered timeline earn only local training marks',()=>{
 const r=assessEvidence(all,all,'suspected');
 assert.deepEqual([r.evidence,r.analysis,r.subtotal,r.complete,r.verified,r.credentialEligible],[25,25,50,true,false,false]);
 assert.equal(assessEvidence(all,[...all].reverse(),'suspected').analysis,10);
 assert.equal(assessEvidence(all,all,'confirmed').complete,false);
 assert.equal(assessEvidence(['E07'],['E07'],'suspected').complete,false);
 assert.equal(assessEvidence([],[],'undetermined').subtotal,0);
});
test('reject unknown, duplicate and unselected evidence',()=>{
 assert.throws(()=>assessEvidence(['E01','E01'],[],'suspected'));
 assert.throws(()=>assessEvidence(['__proto__'],[],'suspected'));
 assert.throws(()=>assessEvidence([],['E01'],'suspected'));
 assert.throws(()=>assessEvidence(all,all,'verified'));
});
