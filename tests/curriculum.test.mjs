import test from 'node:test';
import assert from 'node:assert/strict';
import {tracks} from '../data.js';
import {curriculumGroups} from '../assets/modules/training/curriculum.js';
test('recommended sequence covers each existing track exactly once without mutating the catalogue',()=>{
 const before=tracks.map(t=>t.id);
 const groups=curriculumGroups(tracks),ids=groups.flatMap(g=>g.items.map(t=>t.id));
 assert.deepEqual([...ids].sort(),[...before].sort());
 assert.equal(new Set(ids).size,tracks.length);
 assert.deepEqual(tracks.map(t=>t.id),before);
 assert.deepEqual(groups.map(g=>g.id),['beginner','intermediate','advanced']);
});
