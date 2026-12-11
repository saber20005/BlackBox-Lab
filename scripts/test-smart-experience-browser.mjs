/* global process */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
const {chromium}=await import(process.env.BLACKBOX_PLAYWRIGHT_MODULE||'playwright');
const root=resolve('experience');
const type={'.mjs':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json'};
let guideVariant = '';
let hubUnavailable = false;
const guideCookies = [];
const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  if(url.pathname==='/'||url.pathname==='/index.html'){res.setHeader('Content-Type','text/html');res.end('<h1>LIVE HOME — not cached</h1>');return;}
  if(url.pathname==='/api/private'){res.setHeader('Content-Type','application/json');res.end('{"private":"fixture-only"}');return;}
  if(!url.pathname.startsWith('/experience/')){res.writeHead(404).end();return;}
  if (url.pathname === '/experience/offline.html') {
    guideCookies.push(req.headers.cookie);
    if (guideVariant === 'invalid') {
      res.writeHead(200, { 'Content-Type': 'text/html' }).end('<p>Invalid guide fixture</p>');
      return;
    }
    if (guideVariant === 'updated') {
      const guide = await readFile(resolve(root, 'offline.html'), 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html' }).end(guide + '<!-- updated guide fixture -->');
      return;
    }
  }
  if (hubUnavailable && url.pathname === '/experience/index.html') {
    res.writeHead(503, { 'Content-Type': 'text/html' }).end('<h1>Hub HTTP error fixture</h1>');
    return;
  }
  const file=resolve(root,url.pathname.slice('/experience/'.length)||'index.html');
  if(!file.startsWith(root+sep)){res.writeHead(403).end();return;}
  try{const data=await readFile(file);res.setHeader('Content-Type',type[extname(file)]||'application/octet-stream');if(file.endsWith('/sw.mjs'))res.setHeader('Service-Worker-Allowed','/');res.end(data);}catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
let browser;
try{
 browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 for(const width of [320,390,1440]){
  const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'allow'});
  try{
   const page=await ctx.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
   guideVariant = '';
   guideCookies.length = 0;
   await ctx.addCookies([{ name: 'guide_test_session', value: 'fixture', url: origin }]);
   await page.goto(origin+'/experience/index.html');
   await page.locator('#offline-readiness[data-ready="false"]').waitFor();
   assert.equal(guideCookies.length, 0, 'opening the hub should not download the guide');

   const manifest = await page.evaluate(async () => (await fetch('/experience/manifest.webmanifest')).json());
   assert.deepEqual([manifest.id, manifest.start_url, manifest.scope], ['/', '/', '/']);
   const shortcutUrls = manifest.shortcuts.map(shortcut => shortcut.url);
   const trainingUrls = await page.locator('.destinations a').evaluateAll(links => links.map(link => link.getAttribute('href')));
   assert.deepEqual(shortcutUrls, ['/experience/', '/experience/offline.html', ...trainingUrls]);
   assert(shortcutUrls.every(url => new URL(url, origin).origin === origin));
   assert.equal(await page.locator('#shortcut-help').isVisible(), false);

   const offerInstall = (outcome, sendInstalledEvent = false) => page.evaluate(({ outcome, sendInstalledEvent }) => {
     const prompt = new Event('beforeinstallprompt', { cancelable: true });
     prompt.prompt = async () => {
       if (sendInstalledEvent) window.dispatchEvent(new Event('appinstalled'));
     };
     prompt.userChoice = Promise.resolve({ outcome });
     window.dispatchEvent(prompt);
   }, { outcome, sendInstalledEvent });

   await offerInstall('dismissed');
   await page.getByRole('button', { name: 'تثبيت التطبيق', exact: true }).click();
   await page.waitForFunction(() => document.getElementById('installation-status').textContent.includes('لاحقًا'));
   assert.equal(await page.locator('#install-help').isVisible(), true);

   await offerInstall('accepted', true);
   await page.getByRole('button', { name: 'تثبيت التطبيق', exact: true }).click();
   await page.getByText('تم تثبيت التطبيق.', { exact: true }).waitFor();
   assert.equal(await page.locator('#install-description').innerText(), 'افتح التطبيق من الشاشة الرئيسية أو قائمة التطبيقات.');
   assert.equal(await page.locator('#shortcut-help').isVisible(), true);

   await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
   await page.reload();
   await page.getByText('أنت تستخدم التطبيق المثبّت.', { exact: true }).waitFor();
   assert.equal(await page.locator('#shortcut-help').isVisible(), true);
   assert.equal(await page.locator('#install-help').isVisible(), false);
   const icons=await page.evaluate(async()=>{const m=await (await fetch('/experience/manifest.webmanifest')).json();const urls=[...m.icons.map(x=>x.src),document.querySelector('link[rel="apple-touch-icon"]').getAttribute('href')];return Promise.all(urls.map(async src=>{const r=await fetch(src);if(!r.ok||r.headers.get('content-type')!=='image/png')throw Error(src);const bitmap=await createImageBitmap(await r.blob());const size=[bitmap.width,bitmap.height];bitmap.close();return size;}));});
   assert.deepEqual(icons,[[192,192],[512,512],[512,512],[180,180]]);
   await page.getByRole('button',{name:'كيف أبدأ؟'}).click();
   assert.match(await page.locator('#hint-answer').innerText(),/ابدأ/);
   await page.locator('#preview-season').selectOption('ramadan');
   assert.equal(await page.locator('link[data-experience-season]').getAttribute('href'),'/experience/season-ramadan.svg');
   await page.locator('#preview-season').selectOption('none');
   assert.equal(await page.locator('link[data-experience-season]').count(),0);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   await page.locator('#prepare-offline').click();
   await page.waitForFunction(()=>document.getElementById('install-status').textContent.startsWith('تم تجهيز'),{},{timeout:20000});
   await page.reload();
   await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
   await page.locator('#offline-readiness[data-ready="true"]').waitFor();
   const readGuide = () => page.evaluate(async () => {
     const response = await caches.match('/experience/offline.html');
     return response ? response.text() : null;
   });
   const saved = await readGuide();
   assert.match(saved, /data-offline-public="blackbox-v1"/);

   guideVariant = 'invalid';
   await page.getByRole('button', { name: 'تحديث الدليل المحفوظ' }).click();
   await page.waitForFunction(() => document.getElementById('install-status').textContent.includes('ما زالت النسخة'));
   assert.equal(await readGuide(), saved, 'invalid refresh should retain the previous guide');

   guideVariant = 'updated';
   await page.getByRole('button', { name: 'تحديث الدليل المحفوظ' }).click();
   await page.waitForFunction(() => document.getElementById('install-status').textContent.startsWith('تم تجهيز'));
   assert.match(await readGuide(), /updated guide fixture/);

   await page.evaluate(() => caches.delete('blackbox-public-guide-v1'));
   await page.reload();
   await page.locator('#offline-readiness[data-ready="false"]').waitFor();
   assert.equal(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)), true);
   await page.getByRole('button', { name: 'تجهيز الدليل دون اتصال' }).click();
   await page.locator('#offline-readiness[data-ready="true"]').waitFor();
   assert.match(await readGuide(), /updated guide fixture/);
   assert(guideCookies.length >= 4);
   assert(guideCookies.every(cookie => cookie === undefined), 'guide downloads must omit cookies');
   assert.equal(await page.evaluate(async()=>{const r=await fetch('/api/private');return (await r.json()).private;}),'fixture-only');
   const cached=await page.evaluate(async()=>{const names=await caches.keys();return Promise.all(names.map(async n=>({name:n,paths:(await (await caches.open(n)).keys()).map(r=>new URL(r.url).pathname)})));});
   assert.deepEqual(cached,[{name:'blackbox-public-guide-v1',paths:['/experience/offline.html']}]);
   // A server response still takes precedence over the saved guide.
   hubUnavailable = true;
   const unavailable = await page.goto(origin + '/experience/index.html');
   assert.equal(unavailable?.status(), 503);
   assert.equal(await page.locator('h1').innerText(), 'Hub HTTP error fixture');
   hubUnavailable = false;

   await ctx.setOffline(true);
   await page.goto(origin+'/experience/offline.html');
   assert.match(await page.locator('h1').innerText(),/دليل التدريب دون اتصال/);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   for (const hubPath of ['/experience/', '/experience/index.html']) {
     await page.goto(origin + hubPath);
     assert.match(await page.locator('h1').innerText(), /دليل التدريب دون اتصال/);
     assert.equal(await page.getByRole('link', { name: 'فتح مركز التطبيق' }).getAttribute('href'), '/experience/index.html');
   }
   const filteredHub = await ctx.newPage();
   await assert.rejects(filteredHub.goto(origin + '/experience/index.html?view=account'));
   await filteredHub.close();
   await page.goto(origin+'/');assert.match(await page.locator('h1').innerText(),/دليل التدريب دون اتصال/);
   assert.equal(await page.evaluate(async()=>{try{await fetch('/api/private');return false;}catch{return true;}}),true);
   const account=await ctx.newPage();
   await assert.rejects(account.goto(origin+'/?view=account'));
   await account.close();
   await ctx.setOffline(false);
   await page.getByRole('link', { name: 'فتح مركز التطبيق' }).click();
   await page.getByRole('heading', { name: 'BLACKBOX Lab', exact: true }).waitFor();
   assert.deepEqual(errors, []);
   console.log('PASS Smart Experience '+width+'px: manifest shortcuts, simulated install events, guide refresh, offline hub fallback and online recovery; no cached private or account data');
  }finally{await ctx.close();}
 }
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
