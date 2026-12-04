import test from 'node:test';
import assert from 'node:assert/strict';
import {PACKETS,filterPackets,replayPolicy,assessPackets} from '../assets/modules/training/network-packet-simulator.js';
test('bounded metadata filters preserve fixed corpus',()=>{
 assert.equal(filterPackets('').length,14);
 assert.deepEqual(filterPackets('protocol=TLS dst=198.51.100.21').map(x=>x.id),[12,13]);
 assert.deepEqual(filterPackets('id=8').map(x=>x.id),[8]);
 for(const q of ['tcp','src=','unknown=1','id=1=2','x'.repeat(161)])assert.throws(()=>filterPackets(q));
 assert.equal(PACKETS.length,14);
});
test('targeted policy blocks suspicious traffic without collateral; broad rules do not',()=>{
 const targeted=replayPolicy('block-suspicious');assert.equal(targeted.suspiciousBytes,0);assert.equal(targeted.legitimateBlocked,0);
 assert.equal(replayPolicy('none').suspiciousBytes,2800);
 assert(replayPolicy('block-all-443').legitimateBlocked>0);
 assert.equal(replayPolicy('block-dns').suspiciousBytes,2800);
 assert.throws(()=>replayPolicy('anything'));
 const ids=[7,8,9,10,11,12,13];assert.deepEqual(assessPackets(ids,'block-suspicious'),{found:7,total:7,noise:0,score:100,complete:true});
 assert.equal(assessPackets(ids,'none').score,70);
 assert.equal(assessPackets([...ids,1],'block-suspicious').complete,false);
 assert.throws(()=>assessPackets([1,1],'none'));
});
