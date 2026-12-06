import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {publicSearchDestinations} from '../assets/modules/navigation/app-navigation.js';
test('lab discovery uses bounded same-site existing URLs and public keywords',()=>{
 const items=publicSearchDestinations();
 assert.equal(items.length,5);
 for(const item of items){assert(item.href.startsWith('./'));assert(existsSync(new URL('../'+item.href.slice(2),import.meta.url)));}
 assert.equal(publicSearchDestinations('firewall')[0].href,'./training-kit/network-simulator/index.html');
 assert.equal(publicSearchDestinations('مختبرات').some(item=>item.href==='./labs.html'),true);
 assert.deepEqual(publicSearchDestinations('firewall','stage'),[]);
 assert.deepEqual(publicSearchDestinations('<img src=x>'),[]);
});
