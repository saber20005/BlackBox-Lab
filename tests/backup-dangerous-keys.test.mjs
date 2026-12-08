import test from 'node:test';
import assert from 'node:assert/strict';
import {createBackup,createInitialState,parseBackup} from '../progress.js';
test('reject dangerous own JSON keys even in nested arrays and deeply nested objects',()=>{
 for(const key of ['__proto__','constructor','prototype']){
   for(const value of ['{'+JSON.stringify(key)+':{}}','['+'['.repeat(32)+'{'+JSON.stringify(key)+':1}'+']'.repeat(32)+']']){
     const backup=JSON.stringify(createBackup(createInitialState()));
     const input=backup.slice(0,-1)+',"extra":'+value+'}';
     assert.throws(()=>parseBackup(input),/لا يحتوي على نسخة BLACKBOX/);
   }
 }
 assert.equal(Object.prototype.polluted,undefined);
});
test('valid backups and notes containing the names of keys remain valid',()=>{
 const state=createInitialState();state.notes['recon-0']='__proto__ constructor prototype';
 const backup=createBackup(state);
 assert.equal(parseBackup(JSON.stringify(backup)).notes['recon-0'],state.notes['recon-0']);
});
