import test from 'node:test';
import assert from 'node:assert/strict';
import {planQuote,PRO_ANNUAL_SAVING,PROPOSED_PLANS} from '../assets/modules/preferences/suite-plan-preview.js';
test('proposed catalog is display-only and does not invent Elite annual pricing',()=>{
 assert.equal(planQuote('free','monthly'),'$0.00');
 assert.equal(planQuote('pro','monthly'),'$4.99');
 assert.equal(planQuote('pro','annual'),'$39.00');
 assert.equal(planQuote('elite','monthly'),'$12.99');
 assert.equal(planQuote('elite','annual'),null);
 assert.equal(PRO_ANNUAL_SAVING,35);
 assert.throws(()=>planQuote('unknown','monthly'));assert.throws(()=>planQuote('pro','weekly'));
 assert(Object.isFrozen(PROPOSED_PLANS.elite));
});