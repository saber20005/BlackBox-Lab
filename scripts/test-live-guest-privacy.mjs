import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';

// Read-only synthetic guest exercise on the two fixed public production routes.
// No account, real student data, credentials, or writes to an application backend.
const { chromium } = await import(process.env.BLACKBOX_PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.BLACKBOX_PLAYWRIGHT_MODULE).href : 'playwright');
const BB = 'https://blackboxlab.dev/training-kit/browser-terminal/?demo=dec23';
const CT = 'https://www.cybertracelab.dev/demo/dec23/index.html';
const sites = new Set(['https://blackboxlab.dev','https://www.blackboxlab.dev','https://cybertracelab.dev','https://www.cybertracelab.dev']);
const fonts = new Set(['https://fonts.googleapis.com','https://fonts.gstatic.com']);
const staticType = new Set(['script','stylesheet','font','image','other']);
const assertVisible = (page, selector) => page.locator(selector).waitFor({state:'visible',timeout:15000});
const assertHidden = (page, selector) => page.locator(selector).waitFor({state:'hidden',timeout:15000});
async function command(page, form, value) {
  await page.locator('#command').fill(value);
  await page.locator(form+' button[type=submit]').click();
}
async function storageEmpty(context,page,label) {
  const counts = await page.evaluate(async () => ({
    local: localStorage.length, session: sessionStorage.length, cookies: document.cookie ? 1 : 0,
    databases: (await indexedDB.databases()).length,
    caches: (await caches.keys()).length,
    workers: (await navigator.serviceWorker.getRegistrations()).length,
  }));
  const state = await context.storageState({indexedDB:true});
  const persisted = state.cookies.length + state.origins.reduce((sum,o)=>sum+o.localStorage.length+(o.indexedDB?.length||0),0);
  assert(Object.values(counts).every(n=>n===0)&&persisted===0, label+': guest persistence detected (counts only): '+JSON.stringify({...counts,persisted}));
}
async function noOverflow(page,label) {
  const size=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,client:document.documentElement.clientWidth}));
  assert(size.scroll<=size.client+1,label+': horizontal overflow '+JSON.stringify(size));
}
async function audit(browser, viewport, mobile) {
  const tag='GUEST-PRIVACY-'+randomUUID();
  const context=await browser.newContext({viewport,isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?2:1,serviceWorkers:'allow'});
  const seen={documents:0,assets:0,fontRequests:0,blocked:0,websocket:0};
  const violations=[], errors=[];
  const allowed = req => {
    const u=new URL(req.url()), method=req.method(), type=req.resourceType();
    const content=[req.url(),req.postData()||'',JSON.stringify(req.headers())].join(' ');
    if(content.includes(tag))return false;
    if(method!=='GET'&&method!=='HEAD')return false;
    if(sites.has(u.origin)){
      if(type==='document')return (u.pathname==='/training-kit/browser-terminal/'||u.pathname==='/training-kit/browser-terminal/index.html')&&u.search==='?demo=dec23'||u.pathname==='/demo/dec23/index.html'&&!u.search;
      return staticType.has(type)&&/\.(?:m?js|css|svg|woff2?|png|ico|webp)$/i.test(u.pathname);
    }
    return fonts.has(u.origin)&&['stylesheet','font'].includes(type);
  };
  await context.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());
    if(!allowed(req)){
      seen.blocked++; violations.push(req.method()+' '+u.origin+' '+req.resourceType());
      await route.abort(); return;
    }
    if(req.resourceType()==='document')seen.documents++;
    else if(fonts.has(u.origin))seen.fontRequests++;
    else seen.assets++;
    await route.continue();
  });
  await context.routeWebSocket('**/*',ws=>{seen.websocket++;violations.push('WebSocket attempted');ws.close();});
  const page=await context.newPage();
  page.on('pageerror',()=>errors.push('uncaught page error'));
  // Dismiss/accept exactly the reset confirmation; never auto-accept unrelated prompts.
  let resetDecision=null;
  page.on('dialog',async dialog=>{
    if(dialog.type()!=='confirm'||resetDecision===null){violations.push('unexpected dialog');await dialog.dismiss();return;}
    const accept=resetDecision;resetDecision=null;
    if(accept)await dialog.accept();else await dialog.dismiss();
  });
  try {
    await page.goto(BB,{waitUntil:'load',timeout:45000});
    await page.locator('#terminal-form button').waitFor({state:'visible'});
    await page.waitForFunction(()=>!document.querySelector('#terminal-form button').disabled);
    await assertHidden(page,'#demo-continue');
    await storageEmpty(context,page,'BB before');await noOverflow(page,'BB');
    for(const c of ['cd lab','cat logs/auth.log'])await command(page,'#terminal-form',c);
    const report=tag+' synthetic analysis only: two failures, one success; log alone cannot prove compromise.';
    await page.locator('#findings').fill(report);
    await page.locator('#fact-count').fill('2');
    await page.locator('#fact-time').fill('09:03');
    await page.locator('#independent-report button[type=submit]').click();
    await assertVisible(page,'#demo-continue a');await assertVisible(page,'#existing-investigation-link a');
    assert.match(await page.locator('#fact-review').innerText(),/مطابق للسجل/);
    await storageEmpty(context,page,'BB after submit');await noOverflow(page,'BB after submit');
    resetDecision=false;await page.locator('#reset').click();
    assert.equal(await page.locator('#findings').inputValue(),report,'cancel reset preserves draft');
    await assertVisible(page,'#demo-continue a');
    // Navigate using the real primary link, not a fabricated local transfer.
    assert.equal(await page.locator('#demo-continue a').getAttribute('href'),CT);
    await page.locator('#demo-continue a').click();
    await page.waitForURL(CT,{timeout:45000,waitUntil:'load'});
    await page.waitForFunction(()=>!document.querySelector('#command-form button').disabled);
    await storageEmpty(context,page,'CT before');await noOverflow(page,'CT');
    assert.equal(await page.locator('#findings').inputValue(),'','BB report must not transfer to CT');
    for(let index=0;index<2;index++){
      for(const c of ['cat auth.log','cat context.log'])await command(page,'#command-form',c);
      await page.locator('#findings').fill(tag+' synthetic case '+index+': compare independent evidence and record uncertainty.');
      await page.locator('#fact-count').fill('2');
      await page.locator('#fact-time').fill(index===0?'09:03':'09:04'); // positive and deliberately wrong facts
      await page.locator('#fact-context').fill(index===0?'CHG-104':'login-0903');
      await page.locator('#findings-form button[type=submit]').click();
      await assertVisible(page,'#next-case');
      await storageEmpty(context,page,'CT after case '+(index+1));
      await noOverflow(page,'CT case '+(index+1));
      await page.locator('#next-case').click();
    }
    await assertVisible(page,'#done');
    const out=await page.locator('#output').innerText();
    assert(out.includes('مطابق للسجل')&&out.includes('راجع السجل')&&out.includes('مرجع للمراجعة الذاتية'));
    await storageEmpty(context,page,'CT after both');
    // Reset confirmation and full reload must not restore reports.
    resetDecision=false;await page.locator('#reset').click();
    await assertVisible(page,'#done');
    resetDecision=true;await page.locator('#reset').click();await assertHidden(page,'#done');
    assert.equal(await page.locator('#findings').inputValue(),'');
    await page.reload({waitUntil:'load'});
    await page.waitForFunction(()=>!document.querySelector('#command-form button').disabled);
    assert.equal(await page.locator('#findings').inputValue(),'');
    await storageEmpty(context,page,'CT after reset and reload');
    await page.goto(BB,{waitUntil:'load'});
    await page.waitForFunction(()=>!document.querySelector('#terminal-form button').disabled);
    assert.equal(await page.locator('#findings').inputValue(),'');
    await assertHidden(page,'#demo-continue');
    await storageEmpty(context,page,'BB revisit');
    // Short observation after navigation, including deferred attempts during unload.
    await page.waitForTimeout(1000);
    assert.equal(violations.length,0,'unexpected outbound attempts: '+JSON.stringify(violations));
    assert.equal(errors.length,0,'page script errors: '+errors.length);
    console.log(JSON.stringify({viewport,emulatedMobile:mobile,guestJourney:'passed',noBrowserPersistence:true,noUnexpectedOutboundRequests:true,resetAndReload:'passed',...seen}));
  }finally{await context.close();}
}
const browser=await chromium.launch({headless:true});
try{
  await audit(browser,{width:390,height:844},true);
  await audit(browser,{width:1440,height:900},false);
}finally{await browser.close();}
