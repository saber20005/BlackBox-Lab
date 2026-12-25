import test from 'node:test';
import assert from 'node:assert/strict';
import {createEvidenceConsole,assessEvidence,exportEvidenceAnswers} from '../assets/modules/training/joint-mission-evidence.mjs';
test('read-only console correlates sources, evidence, chronology and conclusion',()=>{
 const shell=createEvidenceConsole();
 assert.match(shell.run('sources').output,/auth-service\nfile-service/);
 assert.match(shell.run('logs file-service').output,/E07/);
 assert.doesNotMatch(shell.run('logs file-service').output,/E01/);
 assert.match(shell.run('find MFA_DENIED').output,/E04/);
 assert.match(shell.run('find MFA_DENIED').output,/E05/);
 assert.equal(shell.run('collect E01 E02 E03 E04 E05 E06 E07').ok,true);
 assert.equal(shell.run('timeline E01 E02 E03 E04 E05 E06 E07').ok,true);
 assert.equal(shell.run('conclude suspected').ok,true);
 const s=shell.snapshot();assert.equal(assessEvidence(s.selection,s.timeline,s.conclusion).subtotal,50);
 const other=createEvidenceConsole();other.load(exportEvidenceAnswers(s.selection,s.timeline,s.conclusion));assert.deepEqual(other.snapshot(),s);
});
test('invalid commands cannot mutate a session or import forged fields',()=>{
 const shell=createEvidenceConsole();shell.run('collect E02');const before=shell.snapshot();
 for(const command of ['collect E99','collect E02 E02','timeline E07','conclude forged','curl example.com','logs unknown','collect E03\ncollect E04','x'.repeat(257)]){
  assert.equal(shell.run(command).ok,false);assert.deepEqual(shell.snapshot(),before);
 }
 assert.throws(()=>shell.load(JSON.stringify({version:'JM-001.answers.v1',selection:[],timeline:[],conclusion:'suspected',score:100})));
 assert.deepEqual(shell.snapshot(),before);assert.equal(shell.run('clear').output,'—');
 assert.deepEqual(createEvidenceConsole().snapshot().selection,[]);
});
