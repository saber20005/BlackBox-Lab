import test from 'node:test';
import assert from 'node:assert/strict';
import { tracks } from '../data.js';
import { createInitialState } from '../progress.js';
import { DOCUMENTATION_TEMPLATES } from '../assets/modules/training/documentation-templates.js';
import { stageKey, isStageDone, isStageOpen, countTrackDone, countStages, countAvailableChecks, countCompleted, countChecks, countDocumented, listJournalEntries } from '../assets/modules/training/progress-selectors.js';

function frozen(value) {
 if(value && typeof value==='object'){for(const child of Object.values(value))frozen(child);Object.freeze(value);}
 return value;
}
test('explicit snapshot selectors preserve existing progress and stage rules',()=>{
 const s=createInitialState(),t=tracks[0],key=stageKey(t.id,0);
 s.completed[key]='2026-12-01T10:00:00Z';s.checks[key]=[0,1];
 frozen(s);
 assert.equal(countStages(tracks),30);
 assert.equal(countAvailableChecks(tracks),tracks.flatMap(t=>t.stages).reduce((sum,x)=>sum+x.check.length,0));
 assert.equal(countTrackDone(s,t),1);assert.equal(countCompleted(s,tracks),1);assert.equal(countChecks(s),2);
 assert.equal(isStageDone(s,t.id,0),true);assert.equal(isStageOpen(s,t.id,0),true);assert.equal(isStageOpen(s,t.id,1),true);assert.equal(isStageOpen(s,t.id,2),false);
 assert.equal(countCompleted(createInitialState(),tracks),0);
});
test('documented count ignores unedited templates and deduplicates notes/results',()=>{
 const s=createInitialState();
 s.notes['recon-0']=DOCUMENTATION_TEMPLATES.notes.text;
 s.results['recon-0']=DOCUMENTATION_TEMPLATES.result.text;
 s.notes['recon-1']='ملاحظة حقيقية';s.results['recon-1']='نتيجة';
 s.results['recon-2']='نتيجة أخرى';
 assert.equal(countDocumented(frozen(s)),2);
 assert.equal(countDocumented(createInitialState()),0);
});
test('journal retains draft/completed entries, sorts dates, and does not mix snapshots',()=>{
 const a=createInitialState(),b=createInitialState();
 a.notes['recon-0']='A private draft';a.completed['recon-1']='2026-12-01T10:00:00Z';a.results['recon-2']='A result';
 a.stageUpdatedAt['recon-0']='2026-12-02T10:00:00Z';
 b.notes['nmap-0']='B private draft';
 const entries=listJournalEntries(frozen(a),tracks);
 assert.deepEqual(entries.map(x=>x.key),['recon-0','recon-1','recon-2']);
 assert.equal(entries[2].at,null);
 assert.deepEqual(listJournalEntries(frozen(b),tracks).map(x=>x.key),['nmap-0']);
 assert.deepEqual(listJournalEntries(createInitialState(),tracks),[]);
 assert.deepEqual(listJournalEntries(a,tracks).map(x=>x.key),entries.map(x=>x.key));
});
