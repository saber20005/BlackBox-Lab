import test from 'node:test';
import assert from 'node:assert/strict';
import {mountInstitutionalPanel} from '../training-kit/browser-terminal/institutional.mjs';

const base={schemaVersion:1,role:'student',scenario:'auth',state:'started',deadlineMs:1797310000000,provenance:'student-authored-unverified-execution'};
const receipt={...base,state:'blackbox_submitted',blackbox:{executionVerified:false}};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
function element(){
 const listeners=new Map();
 return {value:'',checked:false,disabled:false,textContent:'',addEventListener(type,fn){listeners.set(type,fn);},fire(type){if(type==='click'&&this.disabled)return;listeners.get(type)?.();}};
}
function setup(t,handle){
 const el=Object.fromEntries(['attempt','start','send','consent','status'].map(k=>[k,element()]));
 const resetButton=element(),findings=element(),calls=[];
 let submitted=false,accountChanged;
 const old=globalThis.document;
 globalThis.document={querySelector:()=>({hidden:true,querySelector:selector=>el[selector.replace('#institutional-','')]})};
 t.after(()=>{if(old===undefined)delete globalThis.document;else globalThis.document=old;});
 const panel=mountInstitutionalPanel({config:{},scenario:'auth',findings,isSubmitted:()=>submitted,resetButton,makeClient:async()=>({
  watch:fn=>{accountChanged=fn;},call:async data=>{calls.push(data);return handle(data);}
 })});
 el.attempt.value='synthetic-attempt';
 return {el,resetButton,findings,calls,panel,changeAccount:()=>accountChanged(),submitLocal(text){findings.value=text;submitted=true;panel.refresh();},resetLocal(){assert.equal(panel.beforeReset(),true);submitted=false;findings.value='';panel.refresh();}};
}
const text='Synthetic student report with evidence and limitations.';
test('consent is tied to a locally submitted report; reset clears consent',async t=>{
 const h=setup(t,()=>base);
 assert.equal(h.el.consent.disabled,true);
 h.el.start.fire('click');await tick();
 assert.equal(h.el.consent.disabled,true);
 h.submitLocal(text);h.el.consent.checked=true;h.el.consent.fire('change');
 assert.equal(h.el.send.disabled,false);
 h.resetLocal();
 assert.equal(h.el.consent.checked,false);assert.equal(h.el.send.disabled,true);
 h.submitLocal(text+' Updated.');
 assert.equal(h.el.send.disabled,true);assert.equal(h.calls.filter(c=>c.action==='blackbox').length,0);
});
test('unconfirmed submission retains the original report and requires explicit retry; receipt locks further sends',async t=>{
 const first=deferred();let sends=0;
 const h=setup(t,data=>data.action==='blackbox'?(++sends===1?first.promise:receipt):base);
 h.el.start.fire('click');await tick();
 h.submitLocal(text);h.el.consent.checked=true;h.el.consent.fire('change');
 h.el.send.fire('click');await tick();
 assert.equal(h.resetButton.disabled,true);assert.equal(h.panel.beforeReset(),false);
 assert.equal(h.el.send.disabled,true);
 first.reject(Error('lost response'));await tick();
 assert.equal(h.resetButton.disabled,true);assert.equal(h.el.consent.checked,false);
 assert.match(h.el.status.textContent,/لم يؤكد/);
 h.findings.value='Changed text must not replace the pending report.';
 h.el.consent.checked=true;h.el.consent.fire('change');h.el.send.fire('click');await tick();
 assert.equal(h.calls.filter(c=>c.action==='blackbox').length,2);
 assert.ok(h.calls.filter(c=>c.action==='blackbox').every(c=>c.report===text&&c.consent===true));
 assert.equal(h.el.send.disabled,true);assert.equal(h.el.consent.disabled,true);assert.equal(h.resetButton.disabled,false);
 h.resetLocal();h.submitLocal(text+' New.');
 assert.equal(h.el.send.disabled,true);
});
test('previously received report is recovered read-only, including after deadline',async t=>{
 for(const state of ['blackbox_submitted','submitted','graded','expired']){
  await t.test(state,async sub=>{
   const h=setup(sub,()=>({...receipt,state}));
   h.submitLocal(text);h.el.start.fire('click');await tick();
   assert.deepEqual(h.calls.map(c=>c.action),['read']);
   assert.equal(h.el.send.disabled,true);assert.equal(h.el.consent.disabled,true);assert.match(h.el.status.textContent,/محفوظ/);
  });
 }
});
test('an account switch invalidates the pending operation; a late response cannot show success',async t=>{
 const pending=deferred(),h=setup(t,data=>data.action==='blackbox'?pending.promise:base);
 h.el.start.fire('click');await tick();
 h.submitLocal(text);h.el.consent.checked=true;h.el.consent.fire('change');h.el.send.fire('click');
 await tick();h.changeAccount();pending.resolve(receipt);await tick();
 assert.match(h.el.status.textContent,/تغيّر الحساب/);assert.equal(h.el.send.disabled,true);assert.equal(h.el.consent.checked,false);
});
