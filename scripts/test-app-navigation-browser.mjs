import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
const {chromium}=await import(process.env.BLACKBOX_PLAYWRIGHT_MODULE||'playwright');
const root=resolve(fileURLToPath(new URL('..',import.meta.url)));
const out=process.env.BLACKBOX_APP_NAV_ARTIFACTS||'/tmp/blackbox-app-navigation';
await mkdir(out,{recursive:true});
const config='export const accountConfig='+JSON.stringify({enabled:false,linkedSkillsEnabled:true,providers:{email:false,google:false},grading:{enabled:false,appCheckSiteKey:''},firebase:{},emulators:null})+';';
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.csv':'text/csv','.txt':'text/plain'};
const server=createServer(async(req,res)=>{try{
 const path=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
 if(!['GET','HEAD'].includes(req.method)||path.includes('\\')||path.split('/').some(part=>part.startsWith('.')))throw Error('denied');
 const file=resolve(root,'.'+(path==='/'?'/index.html':path));if(!file.startsWith(root+sep))throw Error('denied');
 let body=path==='/account-config.js'?config:path.startsWith('/_vercel/insights/')?'// disabled local analytics':await readFile(file);
 if(extname(file)==='.html')body=body.toString().replace(/<link\b(?=[^>]*\brel=["'](?:preconnect|dns-prefetch|stylesheet)["'])(?=[^>]*\bhref=["']https?:\/\/)[^>]*>/g,'');
 res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream','Cache-Control':'no-store'});res.end(body);
}catch{res.writeHead(404);res.end();}});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
let browser,page;let activeErrors=[];const report=[];
async function checkNoticeNavigation(page, width, textSize = 'normal') {
 const destinations = ['home', 'tracks', 'search', 'progress', 'account'];
 for (const destination of destinations) {
  await page.goto(origin+'/?track=logs&stage=0',{waitUntil:'domcontentloaded'});
  await page.locator('#stageNotes').waitFor();
  await page.locator('#saveDraft').click();
  const notice=page.locator('#toast');
  await notice.waitFor({state:'visible'});
  if (destination==='home') await page.screenshot({path:out+'/notice-'+width+'-'+textSize+'.png'});
  const geometry=await page.evaluate(()=>{
   const notice=document.getElementById('toast').getBoundingClientRect();
   const dock=document.getElementById('nav').getBoundingClientRect();
   const search=document.querySelector('.bb-nav-search-circle').getBoundingClientRect();
   return {noticeBottom:notice.bottom,dockTop:Math.min(dock.top,search.top),targets:[...document.querySelectorAll('#nav>button')].map(button=>{
    const box=button.getBoundingClientRect(),hit=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2);
    return {name:button.dataset.view||'search',receivesPointer:hit===button||button.contains(hit)};
   })};
  });
  assert(geometry.noticeBottom<geometry.dockTop,'save feedback stays above the whole bottom bar at '+width+'px ('+textSize+')');
  assert(geometry.targets.every(target=>target.receivesPointer),'all five bottom controls receive immediate pointer input while feedback is visible');
  assert.equal(await notice.isVisible(),true,'notice is still visible when navigating');
  const target=destination==='search'?'#bb-app-search-open':'#nav [data-view='+destination+']';
  await page.locator(target).click({timeout:2000});
  if (destination==='search') {
   await page.locator('#bb-app-search').waitFor({state:'visible'});
   await page.keyboard.press('Escape');
  } else await page.waitForFunction(view=>document.documentElement.dataset.bbView===view,destination);
  if(destination==='progress'){
   await page.locator('#assessmentOverviewTitle').waitFor();
   for(const source of ['manual','local','server'])assert.equal(await page.locator('[data-assessment-source="'+source+'"]').isVisible(),true,'separate evidence source '+source);
   assert.equal(await page.locator('[data-assessment-source="server"] a[href="./certificates.html"]').isVisible(),true);
  }
 }
 console.log('PASS save notice '+width+'px ('+textSize+'): feedback clears the dock, all five centers receive pointers and all destinations open immediately');
}
try{
 browser=await chromium.launch({executablePath:process.env.BLACKBOX_CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 for(const width of [320,390,768,1024,1440]){
  const context=await browser.newContext({viewport:{width,height:1000},reducedMotion:'reduce'});const errors=[],external=[];activeErrors=errors;
  await context.route('**/*',route=>{if(new URL(route.request().url()).origin===origin)return route.continue();external.push(new URL(route.request().url()).hostname);return route.abort('blockedbyclient');});
  page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin+'/?track=logs&stage=0',{waitUntil:'domcontentloaded'});await page.locator('#stageNotes').waitFor();
  const note='PRIVATE_APP_NAV_DRAFT_'+width;
  await page.locator('#stageNotes').fill(note);
  const textarea=await page.locator('#stageNotes').elementHandle();
  const opener=page.locator('#bb-app-search-open'),dialog=page.locator('#bb-app-search'),input=page.locator('#bb-app-search-input');
  await opener.click();assert.equal(await dialog.evaluate(node=>node.open),true);
  assert.equal(await textarea.evaluate(node=>node.isConnected),true,'opening search does not rerender an editing exercise');
  await input.fill(note);await page.locator('.bb-search-empty').waitFor();
  assert.equal(await page.locator('[data-app-search-result]').count(),0,'private drafts are excluded');
  await input.fill('<img src=x onerror="window.searchInjected=true">');
  assert.equal(await dialog.locator('img').count(),0);assert.equal(await page.evaluate(()=>window.searchInjected),undefined);
  await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});assert.equal(await dialog.evaluate(node=>node.open),false);assert.equal(await opener.evaluate(node=>document.activeElement===node),true);
  const previousOverflow=await page.evaluate(()=>document.body.style.overflow);
  await page.evaluate(()=>{document.body.style.overflow='clip';const open=document.getElementById('bb-app-search-open'),close=document.querySelector('[data-app-search-close]');open.click();close.click();open.click();});
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await dialog.evaluate(node=>node.open),true,'rapid reopen keeps the newest search open');
  assert.equal(await page.evaluate(()=>document.body.style.overflow),'hidden','a queued old close cannot unlock the current modal');
  await dialog.locator('[data-app-search-close]').click();
  assert.equal(await page.evaluate(()=>document.body.style.overflow),'clip','closing restores the original scroll setting');
  await page.evaluate(value=>{document.body.style.overflow=value;},previousOverflow);
  assert.equal(await page.locator('#stageNotes').inputValue(),note);
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('blackbox-progress-v1')).notes['logs-0']),note,'opening discovery flushes pending drafts');
  await opener.click();await input.fill('Nmap');
  await dialog.locator('[data-app-search-category=stage]').click();
  assert.equal(await dialog.locator('[data-track-id=nmap][data-stage-index="1"]').isDisabled(),true,'search preserves stage prerequisites');
  await dialog.locator('[data-app-search-category=track]').click();
  await dialog.locator('[data-app-search-result][data-track-id=nmap]').click();
  await page.waitForFunction(()=>new URL(location.href).searchParams.get('track')==='nmap');await page.locator('#selectedTrack').waitFor();
  assert.equal(await dialog.evaluate(node=>node.open),false);
  await page.goBack();await page.locator('#stageNotes').waitFor();assert.equal(await page.locator('#stageNotes').inputValue(),note,'Back restores the existing draft');
  await page.goForward();await page.waitForFunction(()=>document.documentElement.dataset.bbView==='tracks');
  assert.equal(await page.locator('.context-nav a[href="./labs.html"]').isVisible(),true,'training group exposes the lab library');
  await opener.click();await input.fill('firewall');
  await dialog.locator('a[href="./training-kit/network-simulator/index.html"]').waitFor();
  await page.keyboard.press('Escape');
  await opener.click();await input.fill('مختبرات');
  await dialog.locator('a[href="./labs.html"]').click();
  await page.locator('#browser-labs-title').waitFor();
  await page.goBack();await page.locator('#selectedTrack').waitFor();
  await page.locator('#selectedTrack [data-open=nmap][data-stage="0"]').click();await page.locator('#stageNotes').waitFor();
  await page.locator('[data-return-track]').click();await page.waitForFunction(()=>document.documentElement.dataset.bbView==='tracks');
  assert.equal(await page.locator('#selectedTrack').evaluate(node=>document.activeElement===node),false,'return restores source control rather than trapping focus in a heading');
  assert.equal(await page.locator('#nav [data-view]').count(),4);assert.equal(await page.locator('#bb-quick-dock').count(),0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'dock and page fit '+width+'px');
  assert.equal(await page.locator('#content').evaluate(node=>getComputedStyle(node).animationName),'none','reduced motion avoids route animation');
  const bar=page.locator('#nav'),box=await bar.boundingBox();
  assert.equal(await bar.evaluate(node=>getComputedStyle(node).position),'fixed','primary navigation floats on phones, tablets and computers');
  assert(box.y>=page.viewportSize().height-box.height-40&&box.y+box.height<=page.viewportSize().height,'navigation stays at the bottom');
  assert(Math.abs(box.x+box.width/2-width/2)<1,'navigation stays centered');
  await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
  assert(Math.abs((await bar.boundingBox()).y-box.y)<1,'scrolling does not move the bottom bar');
  await page.emulateMedia({media:'print'});assert.equal(await bar.isVisible(),false,'the fixed bar stays out of printed documents');await page.emulateMedia({media:'screen'});
  await page.locator('#nav [data-view=home]').click();await page.locator('.app-search-launcher').waitFor();
  const brand=await page.locator('.brand').boundingBox(),main=await page.locator('main#main-content').boundingBox();
  assert(brand.y<main.y,'branding remains in the compact header above the content');
  const targets=await bar.locator('button').evaluateAll(nodes=>nodes.map(node=>{const r=node.getBoundingClientRect();return {width:r.width,height:r.height};}));
  assert(targets.every(r=>r.width>=44&&r.height>=44),'all navigation controls stay touch-sized');
  await page.screenshot({path:out+'/workspace-'+width+'.png',fullPage:true});await opener.click();await page.screenshot({path:out+'/search-'+width+'.png'});await page.keyboard.press('Escape');
  await checkNoticeNavigation(page,width);
  if([390,1440].includes(width)){
   await page.goto(origin+'/?view=tracks&spotlight-preview=1',{waitUntil:'load'});
   const guide=page.locator('.bb-sp-preview'),target=page.locator('#nav [data-view="tracks"]');
   await guide.waitFor({state:'visible'});
   await page.locator('.bb-sp-lamp').waitFor({state:'visible'});
   assert.equal(await page.locator('.bb-sp-replay').isVisible(),false,'replay hidden while guide active');
   assert.equal(await guide.locator('.bb-sp-count').evaluate(el=>getComputedStyle(el).direction),'ltr','counter order stays correct in RTL');
   if(width<720)assert.ok((await guide.locator('.bb-sp-panel').boundingBox()).height<=page.viewportSize().height*.4+2,'compact mobile card');
   await guide.getByRole('button',{name:'انتقل إلى العنصر'}).click();
   assert.equal(await target.evaluate(el=>document.activeElement===el),true,'spotlight can focus the actual control');
   await target.evaluate(el=>{el.style.display='none';window.dispatchEvent(new Event('resize'));});
   await guide.getByRole('button',{name:'إعادة البحث'}).waitFor({state:'visible'});
   assert.equal(await page.locator('.bb-sp-lamp').isVisible(),false,'missing target hides stale beam');
   await target.evaluate(el=>{el.style.removeProperty('display');});
   await guide.getByRole('button',{name:'إعادة البحث'}).click();
   await page.locator('.bb-sp-lamp').waitFor({state:'visible'});
   await page.keyboard.press('Escape');
   await guide.waitFor({state:'hidden'});
   await page.getByRole('button',{name:'إعادة تجربة الكشاف الضوئي'}).click();
   await guide.waitFor({state:'visible'});
   await target.click();
   await guide.getByRole('heading',{name:'راجع تقدّمك'}).waitFor();
   await page.locator('#nav [data-view="progress"]').click();
   await guide.getByRole('heading',{name:'أدوات ومساعدة'}).waitFor();
   await page.locator('#workspace-tools > summary').click();
   await guide.getByRole('button',{name:'إنهاء الجولة'}).waitFor({state:'visible'});
   assert.equal(await guide.getByRole('button',{name:'تخطي الجولة'}).isVisible(),false,'no skip button after completion');
   assert.equal(await page.locator('#workspace-tools').evaluate(el=>el.open),false,'tools close when guide completes');
   await guide.getByRole('button',{name:'إنهاء الجولة'}).click();
   await guide.waitFor({state:'hidden'});
   const replay=await page.locator('.bb-sp-replay').boundingBox(),dock=await page.locator('#nav').boundingBox();
   assert.ok(replay.y+replay.height<=dock.y,'replay stays above navigation');
   console.log('PASS spotlight recovery '+width+'px: missing target, retry, focus, Escape and replay');
  }
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);report.push({width,publicSearch:true,privateDraftExcluded:true,locks:true,historyAndDraft:true,errors,external});
  console.log('PASS app navigation '+width+'px: persistent routes, native search, private draft exclusion, locks, pending save, Back/Forward and reduced motion');await context.close();
 }
 for(const width of [390,1440]) {
  const context=await browser.newContext({viewport:{width,height:1000},reducedMotion:'reduce'});
  const errors=[],external=[];activeErrors=errors;
  await context.route('**/*',route=>{if(new URL(route.request().url()).origin===origin)return route.continue();external.push(new URL(route.request().url()).hostname);return route.abort('blockedbyclient');});
  await context.addInitScript(()=>localStorage.setItem('blackbox.ui-preferences.v1',JSON.stringify({theme:'light',accent:'brand',textSize:'xlarge',density:'compact',contrast:'standard',motion:'reduce',level:'unset'})));
  page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',error=>errors.push(error.message));
  await checkNoticeNavigation(page,width,'xlarge');
  assert.equal(await page.locator('html').getAttribute('data-bb-text'),'xlarge');
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  report.push({width,textSize:'xlarge',noticeNavigation:true,errors,external});
  await context.close();
 }
 await writeFile(out+'/results.json',JSON.stringify(report,null,2));
}catch(error){console.error(JSON.stringify({error:error.message,pageErrors:activeErrors}));if(page&&!page.isClosed())await page.screenshot({path:out+'/failure.png',fullPage:true}).catch(()=>{});throw error;}
finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
