import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
const {chromium}=await import(process.env.BLACKBOX_PLAYWRIGHT_MODULE||'playwright');
const root=resolve(fileURLToPath(new URL('..',import.meta.url)));
const origin='http://blackbox-membership.test';
const config="export const accountConfig={enabled:true,firebase:{projectId:'black-box-lab'},grading:{appCheckSiteKey:'synthetic'},emulators:null};";
const sdk={
 app:"export const getApps=()=>[];export const initializeApp=(options,name)=>({options,name});",
 auth:`const auth={currentUser:null,authStateReady:async()=>{}};export const getAuth=()=>auth;
 export const onAuthStateChanged=(a,cb)=>{window.fixture.setUser=uid=>{auth.currentUser=uid?{uid}:null;cb(auth.currentUser);};cb(auth.currentUser);return ()=>{};};`,
 'app-check':"export const getAppCheck=()=>{throw Error('not initialized');};export class ReCaptchaEnterpriseProvider{};export const initializeAppCheck=()=>({});",
 functions:`export const getFunctions=()=>({});export const httpsCallable=(f,name)=>{if(name!=='getSuiteMembership')throw Error('wrong callable');return data=>{if(Object.keys(data).length)throw Error('unexpected input');return new Promise(resolve=>window.fixture.pending.push(resolve));};};`
};
const browser=await chromium.launch({headless:true});
try{
 for(const width of [320,1366]){
  const context=await browser.newContext({viewport:{width,height:844}});
  try{
   await context.addInitScript(()=>{window.fixture={pending:[]};});
   await context.route('**/*',async route=>{
    const url=new URL(route.request().url());
    const headers={'content-type':'text/javascript; charset=utf-8','access-control-allow-origin':'*'};
    if(url.origin==='https://www.gstatic.com'){
     const match=url.pathname.match(/\/firebase-(app-check|app|auth|functions)\.js$/);
     if(match)return route.fulfill({status:200,headers,body:sdk[match[1]]});
    }
    if(url.origin!==origin)return route.abort();
    if(url.pathname==='/account-config.js')return route.fulfill({status:200,headers,body:config});
    const path=resolve(root,'.'+url.pathname);
    if(!path.startsWith(root+sep))return route.abort();
    const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml'};
    if(!types[extname(path)])return route.abort();
    try{return await route.fulfill({status:200,contentType:types[extname(path)],body:await readFile(path)});}catch{return route.fulfill({status:404,body:''});}
   });
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(origin+'/pro.html');
   const button=page.locator('#personal-check');
   await button.waitFor({state:'visible'});
   assert.equal(await page.evaluate(()=>typeof window.fixture.setUser),'undefined','SDK is lazy');
   await button.click();
   await page.waitForFunction(()=>document.querySelector('#personal-status').textContent.includes('سجّل الدخول'));
   assert.equal(await page.evaluate(()=>window.fixture.pending.length),0);
   await page.evaluate(()=>window.fixture.setUser('alice'));
   await button.click();await page.waitForFunction(()=>window.fixture.pending.length===1);
   await page.evaluate(()=>{window.fixture.setUser('bob');window.fixture.pending.shift()({data:{schemaVersion:1,plan:'free',active:false,features:[],expiresAt:null}});});
   await page.waitForFunction(()=>document.querySelector('#personal-status').textContent.includes('تغيّر الحساب'));
   await button.click();await page.waitForFunction(()=>window.fixture.pending.length===1);
   await page.evaluate(()=>window.fixture.pending.shift()({data:{schemaVersion:1,plan:'free',active:false,features:[],expiresAt:null}}));
   await page.waitForFunction(()=>document.querySelector('#personal-status').textContent.includes('أكد الخادم'));
   await button.click();await page.waitForFunction(()=>window.fixture.pending.length===1);
   await page.evaluate(()=>window.fixture.pending.shift()({data:{active:true}}));
   await page.waitForFunction(()=>document.querySelector('#personal-status').textContent.includes('تعذّر'));
   assert.equal(await page.locator('.suite-elite-disabled').isDisabled(),true);
   assert.match(await page.locator('#suite-pro-price').textContent(),/4\.99/);
   assert.match(await page.locator('#suite-elite-price').textContent(),/12\.99/);
   await page.locator('#suite-plan-period input[value=annual]').check();
   assert.match(await page.locator('#suite-pro-price').textContent(),/39\.00/);
   assert.match(await page.locator('#suite-elite-price').textContent(),/غير محدد/);
   await page.locator('#suite-plan-period input[value=monthly]').check();
   assert.match(await page.locator('#suite-pro-price').textContent(),/4\.99/);
   assert.equal(await page.locator('.suite-subscribe-disabled').isDisabled(),true);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   assert.deepEqual(errors,[]);
   console.log('PASS personal membership status '+width+'px (synthetic Firebase)');
  }finally{await context.close();}
 }
}finally{await browser.close();}
