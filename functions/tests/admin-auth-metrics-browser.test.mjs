import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../../admin/metrics.js',import.meta.url),'utf8')
 .replace(/^import[^\n]*\n/,'')
 .replace(/^void init\(\).+$/m,'');
function fixture(){
 const nodes=new Map();
 const make=()=>({hidden:false,disabled:false,textContent:'',children:[],replaceChildren(){this.children=[];},append(...items){this.children.push(...items);}});
 const document={hidden:false,getElementById(id){if(!nodes.has(id))nodes.set(id,make());return nodes.get(id);},createElement:make};
 const navigator={onLine:true};
 const user={uid:'admin',getIdTokenResult:async()=>({claims:{admin:true}})};
 const mockAuth={currentUser:user};
 let calls=0,resolve;
 const reply=()=>{calls++;return new Promise(r=>{resolve=r;});};
 const context=vm.createContext({document,navigator,mockAuth,reply,console});
 vm.runInContext(source+'\nauth=mockAuth;read=reply;',context);
 const run=code=>vm.runInContext(code,context);
 return {run,nodes,document,navigator,mockAuth,user,calls:()=>calls,finish:()=>resolve({data:{status:'ready',metrics:{totalAccounts:123}}})};
}
const tick=()=>new Promise(r=>setImmediate(r));
test('account switch invalidates an outstanding result',async()=>{
 const f=fixture();
 const first=f.run('load(auth.currentUser,true)');await tick();
 assert.equal(f.calls(),1);
 f.mockAuth.currentUser={uid:'other',getIdTokenResult:async()=>({claims:{admin:false}})};
 await f.run('load(auth.currentUser,true)');
 f.finish();await first;
 assert.equal(f.nodes.get('panel').hidden,true);
 assert.ok(!JSON.stringify(f.nodes.get('metrics')).includes('123'));
});
test('offline and hidden state prevent requests; resume bypasses debounce',async()=>{
 const f=fixture();
 const first=f.run('load(auth.currentUser,true)');await tick();
 f.navigator.onLine=false;f.run('clearPanel();recheck(true)');f.finish();await first;
 assert.equal(f.nodes.get('panel').hidden,true);
 assert.equal(f.calls(),1);
 f.navigator.onLine=true;f.document.hidden=true;f.run('resume()');await tick();
 assert.equal(f.calls(),1);
 f.document.hidden=false;f.run('resume()');await tick();
 assert.equal(f.calls(),2);
 f.finish();await tick();
 assert.equal(f.nodes.get('panel').hidden,false);
});
test('pagehide prevents read until pageshow',async()=>{
 const f=fixture();
 const first=f.run('load(auth.currentUser,true)');await tick();
 f.run('pageActive=false;clearPanel();recheck(true)');f.finish();await first;
 assert.equal(f.calls(),1);
 assert.equal(f.nodes.get('panel').hidden,true);
 f.run('pageActive=true;resume()');await tick();
 assert.equal(f.calls(),2);f.finish();await tick();
});
