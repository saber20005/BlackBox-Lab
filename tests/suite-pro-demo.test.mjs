import test from 'node:test';
import assert from 'node:assert/strict';
import {demoInitial,demoTransition as next} from '../assets/modules/preferences/suite-pro-demo.js';
test('demo only accepts a reviewed period and ordered steps',()=>{
 const start=demoInitial();
 assert.deepEqual(next(start,{type:'confirm'}),start);
 assert.deepEqual(next(start,{type:'review',period:'unapproved'}),start);
 const review=next(start,{type:'review',period:'annual'});
 assert.deepEqual(review,{step:'review',period:'annual',cancelAtEnd:false});
 assert.deepEqual(next(review,{type:'back'}),start);
 const manage=next(review,{type:'confirm'});
 assert.equal(manage.step,'manage');
 assert.equal(manage.period,'annual');
 assert.equal(next(manage,{type:'toggle-cancel'}).cancelAtEnd,true);
 assert.equal(next(next(manage,{type:'toggle-cancel'}),{type:'toggle-cancel'}).cancelAtEnd,false);
 assert.deepEqual(next(manage,{type:'reset'}),start);
 assert.deepEqual(start,demoInitial());
});
