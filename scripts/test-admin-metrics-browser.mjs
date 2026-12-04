// Real Chromium / synthetic Firebase modules. No production requests or credentials.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
const {chromium}=await import(process.env.BLACKBOX_PLAYWRIGHT_MODULE||'playwright');
const root=resolve(fileURLToPath(new URL('..',import.meta.url)));
const origin='http://blackbox-admin.test';
const config="export const accountConfig={enabled:true,firebase:{projectId:'demo-blackbox-account-tests'},grading:{enabled:false,appCheckSiteKey:'synthetic-only'}};";
const sdk={
 app:"export const getApps=()=>[];export const initializeApp=(config,name)=>({config,name});",
 auth:`const auth={currentUser:null};export const getAuth=()=>auth;
 export const onAuthStateChanged=(a,cb)=>{window.fixture.setUser=(role)=>{auth.currentUser=role?{uid:role,getIdTokenResult:async()=>({claims:{admin:role==='admin'}})}:null;cb(auth.currentUser)};window.fixture.setUser(null);};`,
 'app-check':"export class ReCaptchaEnterpriseProvider{};export const initializeAppCheck=()=>({});",
 functions:`export const getFunctions=()=>({});export const httpsCallable=(f,name)=>{if(name!=='getAdminAuthMetrics')throw Error('wrong callable');return ()=>{window.fixture.calls++;return new Promise((resolve,reject)=>window.fixture.pending.push({resolve,reject}));};};`
};
const browser=await chromium.launch({headless:true});
try{
 for(const viewport of [{width:390,height:844},{width:1366,height:768}]){
  for(const adminPath of ['/admin','/admin/','/admin/index.html']){
  const context=await browser.newContext({viewport});
  try{
   await context.addInitScript(()=>{window.fixture={calls:0,pending:[]};});
   await context.route('**/*',async route=>{
    const url=new URL(route.request().url());
    const js={'content-type':'text/javascript; charset=utf-8','access-control-allow-origin':'*'};
    if(url.origin==='https://www.gstatic.com'){
     const match=url.pathname.match(/\/firebase-(app-check|app|auth|functions)\.js$/);
     if(match)return route.fulfill({status:200,headers:js,body:sdk[match[1]]});
    }
    if(url.origin!==origin)return route.abort();
    if(url.pathname==='/account-config.js')return route.fulfill({status:200,headers:js,body:config});
    const pathname=url.pathname==='/admin'?'/admin/index.html':url.pathname;
    const path=resolve(root,'.'+(pathname.endsWith('/')?pathname+'index.html':pathname));
    if(!path.startsWith(root+sep))return route.abort();
    const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'};
    if(!types[extname(path)])return route.abort();
    try{return await route.fulfill({status:200,contentType:types[extname(path)],body:await readFile(path)});}
    catch{return route.fulfill({status:404,body:''});}
   });
   const page=await context.newPage();
   await page.goto(origin+adminPath);
   assert.equal(await page.locator('.metrics-shell').evaluate(node=>getComputedStyle(node).maxWidth),'960px','admin stylesheet loads for '+adminPath);
   await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('سجّل الدخول'));
   const panel=page.locator('#panel');
   assert.equal(await panel.isVisible(),false);
   await page.evaluate(()=>window.fixture.setUser('ordinary'));
   await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('حساب غير إداري'));
   assert.equal(await panel.isVisible(),false);
   assert.equal(await page.evaluate(()=>window.fixture.calls),0);
   await page.evaluate(()=>window.fixture.setUser('admin'));
   await page.waitForFunction(()=>window.fixture.pending.length===1);
   await page.evaluate(()=>window.fixture.pending.shift().resolve({data:{status:'ready',metrics:{totalAccounts:123,asOf:'2026-12-03T12:00:00Z'}}}));
   await panel.waitFor({state:'visible'});
   assert.equal(await page.locator('#metrics article').count(),9);
   assert.equal(await page.locator('#metrics strong').first().textContent(),(123).toLocaleString('ar-JO'));
   assert.equal(await page.locator('#metrics strong').last().textContent(),'غير متاح');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
   await page.locator('#refresh').click();
   await page.waitForFunction(()=>window.fixture.pending.length===1);
   await page.evaluate(()=>{window.fixture.setUser('ordinary');window.fixture.pending.shift().resolve({data:{status:'ready',metrics:{totalAccounts:456}}});});
   await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('حساب غير إداري'));
   assert.equal(await panel.isVisible(),false);
   assert.equal(await page.locator('#metrics strong').first().textContent(),'غير متاح');
   await page.evaluate(()=>window.fixture.setUser('admin'));
   await page.waitForFunction(()=>window.fixture.pending.length===1);
   await page.evaluate(()=>window.fixture.pending.shift().reject({code:'functions/permission-denied'}));
   await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('الصلاحية غير معتمدة'));
   assert.equal(await panel.isVisible(),false);
   await page.evaluate(()=>window.fixture.setUser('admin'));
   await page.waitForFunction(()=>window.fixture.pending.length===1);
   await page.evaluate(()=>window.fixture.pending.shift().resolve({data:{status:'data_source_not_configured',metrics:null}}));
   await panel.waitFor({state:'visible'});
   assert.equal(await page.locator('#metrics strong').first().textContent(),'غير متاح');
   await page.locator('#refresh').click();
   await page.waitForFunction(()=>window.fixture.pending.length===1);
   await page.evaluate(()=>{window.dispatchEvent(new Event('pagehide'));window.fixture.pending.shift().resolve({data:{status:'ready',metrics:{totalAccounts:789}}});});
   assert.equal(await panel.isVisible(),false);
   await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')));
   await page.waitForFunction(()=>window.fixture.pending.length===1);
   await page.evaluate(()=>window.fixture.pending.shift().resolve({data:{status:'ready',metrics:{totalAccounts:42}}}));
   await panel.waitFor({state:'visible'});
   assert.equal(await page.locator('#metrics strong').first().textContent(),(42).toLocaleString('ar-JO'));
   console.log('PASS admin metrics '+adminPath+' browser '+viewport.width+'x'+viewport.height+' (synthetic Firebase; no external network)');
  }finally{await context.close();}
  }
 }
}finally{await browser.close();}
