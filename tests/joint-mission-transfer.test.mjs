import test from 'node:test';
import assert from 'node:assert/strict';
import {assessEvidence,exportEvidenceAnswers,importEvidenceAnswers} from '../assets/modules/training/joint-mission-evidence.mjs';
const ids=['E01','E02','E03','E04','E05','E06','E07'];
test('answer transfer round trip recomputes grade; no identity, notes, or scores',()=>{
 const raw=exportEvidenceAnswers(ids,ids,'suspected'), p=importEvidenceAnswers(raw);
 assert.equal(p.assessment.subtotal,50);assert.equal(p.assessment.verified,false);
 assert.deepEqual(Object.keys(JSON.parse(raw)).sort(),['conclusion','selection','timeline','version']);
 assert.throws(()=>importEvidenceAnswers(JSON.stringify({...JSON.parse(raw),score:100})));
 assert.throws(()=>importEvidenceAnswers(JSON.stringify({...JSON.parse(raw),uid:'x'})));
 assert.throws(()=>importEvidenceAnswers(JSON.stringify({...JSON.parse(raw),version:'unknown'})));
 assert.throws(()=>importEvidenceAnswers(raw+' '.repeat(513)));
 assert.throws(()=>importEvidenceAnswers('{"version":"JM-001.answers.v1","selection":["E99"],"timeline":[],"conclusion":"suspected"}'));
 assert.throws(()=>importEvidenceAnswers(JSON.stringify({...JSON.parse(raw),timeline:['E02','E02']})));
});
test('critical evidence can be complete below maximum; wrong chronology or overclaim blocks it',()=>{
 const core=['E02','E04','E06','E07'];
 const a=assessEvidence(core,core,'suspected');
 assert.equal(a.essentialComplete,true);assert.equal(a.complete,false);assert.equal(a.subtotal,36);
 assert.equal(assessEvidence(core,[...core].reverse(),'suspected').essentialComplete,false);
 assert.equal(assessEvidence(core,core,'confirmed').essentialComplete,false);
 assert.equal(assessEvidence(['E02','E06','E07'],['E02','E06','E07'],'suspected').essentialComplete,false);
});