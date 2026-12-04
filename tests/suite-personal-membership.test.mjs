import test from 'node:test';
import assert from 'node:assert/strict';
import {parseMembership} from '../assets/modules/preferences/suite-personal-membership.js';
const free={schemaVersion:1,plan:'free',active:false,features:[],expiresAt:null};
test('only exact inactive server response accepted before launch',()=>{
 assert.deepEqual(parseMembership(free),{active:false,expiresAt:null});
 for(const candidate of [null,[],{}, {...free,uid:'other'}, {...free,active:true}, {...free,features:['advanced-soc']}, {...free,expiresAt:'2027-01-01'}, {...free,schemaVersion:2}, {...free,plan:'cybertrace-blackbox-pro',active:true,features:['advanced-soc','advanced-reports'],expiresAt:'2027-01-01'}])assert.throws(()=>parseMembership(candidate));
});
