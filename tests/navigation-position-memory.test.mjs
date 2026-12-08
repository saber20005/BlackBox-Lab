import test from 'node:test';
import assert from 'node:assert/strict';
import { createNavigationPositionMemory } from '../assets/modules/navigation/navigation-position-memory.js';

function setup() {
  const calls=[], byId=new Map(), local=new Map(), global=new Map();
  const document={activeElement:null,getElementById:id=>byId.get(id),querySelector:selector=>{calls.push(['global',selector]);return global.get(selector);}};
  const content={querySelector:selector=>{calls.push(['local',selector]);return local.get(selector);}};
  const window={scrollY:0,scrollTo:options=>calls.push(['scroll',options])};
  const memory=createNavigationPositionMemory({document,window,content,escapeSelector:value=>value.replaceAll('"','\\"')});
  const target=name=>({focus:options=>calls.push(['focus',name,options])});
  return {calls,byId,local,global,document,window,memory,target};
}
test('distinct routes restore their own scroll and stable element id',()=>{
  const {calls,byId,document,window,memory,target}=setup();
  byId.set('search',target('search'));
  document.activeElement={id:'search'};window.scrollY=480;memory.remember('/?view=tracks');
  document.activeElement=null;window.scrollY=20;memory.remember('/?view=progress');
  memory.restore('/?view=tracks');
  memory.restore('/?view=progress');
  assert.deepEqual(calls,[['focus','search',{preventScroll:true}],['scroll',{top:480,behavior:'instant'}],['scroll',{top:20,behavior:'instant'}]]);
});
test('semantic navigation focus is scoped to content before document and escaped',()=>{
  const {calls,local,global,document,window,memory,target}=setup();
  const attrs={'data-open':'logs','data-stage':'0','data-nav':'a"b'};
  document.activeElement={closest:()=>({hasAttribute:k=>Object.hasOwn(attrs,k),getAttribute:k=>attrs[k]})};
  window.scrollY=300;memory.remember('/?view=tracks');
  const selector='[data-open="logs"][data-stage="0"][data-nav="a\\"b"]';
  local.set(selector,target('inside'));global.set(selector,target('outside'));
  memory.restore('/?view=tracks');
  assert.deepEqual(calls,[['local',selector],['focus','inside',{preventScroll:true}],['scroll',{top:300,behavior:'instant'}]]);
  calls.length=0;local.delete(selector);memory.restore('/?view=tracks');
  assert.deepEqual(calls,[['local',selector],['global',selector],['focus','outside',{preventScroll:true}],['scroll',{top:300,behavior:'instant'}]]);
});
test('missing target still restores scroll, unknown routes and cleared owners do nothing',()=>{
  const {calls,document,window,memory}=setup();
  memory.remember(null);memory.restore(null);memory.restore('/unknown');
  assert.deepEqual(calls,[]);
  document.activeElement={id:'old-input'};window.scrollY=75;memory.remember('/private');
  memory.restore('/private');assert.deepEqual(calls,[['scroll',{top:75,behavior:'instant'}]]);
  calls.length=0;memory.clear();memory.restore('/private');assert.deepEqual(calls,[]);
  document.activeElement=null;window.scrollY=5;memory.remember('/private');memory.restore('/private');
  assert.deepEqual(calls,[['scroll',{top:5,behavior:'instant'}]]);
});
test('independent instances never share navigation state',()=>{
  const a=setup(),b=setup();a.window.scrollY=90;a.memory.remember('/same');b.memory.restore('/same');
  assert.deepEqual(b.calls,[]);
});
