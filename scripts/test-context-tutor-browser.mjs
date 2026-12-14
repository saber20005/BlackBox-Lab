/* global process */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
const {chromium}=await import(process.env.BLACKBOX_PLAYWRIGHT_MODULE||'playwright');
const root=resolve('.');
const server=createServer(async(req,res)=>{const path=new URL(req.url,'http://localhost').pathname;const file=resolve(root,'.'+path);if(!file.startsWith(root+sep)){res.writeHead(403).end();return;}try{const data=await readFile(file);res.setHeader('Content-Type',extname(file)==='.html'?'text/html':extname(file)==='.mjs'?'text/javascript':'image/svg+xml');res.end(data);}catch{res.writeHead(404).end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;let browser;
try{browser=await chromium.launch({headless:true,args:['--no-sandbox']});for(const width of [320,390,1440]){
 const ctx=await browser.newContext({viewport:{width,height:844}});try{const page=await ctx.newPage();const errors=[],requests=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>requests.push(r.url()));await page.goto(origin+'/training-kit/browser-terminal/index.html?guided=1');
 await page.locator('#context-tutor summary').click();await page.getByRole('button',{name:'تلميح متدرج',exact:true}).click();assert.match(await page.locator('#tutor-context').innerText(),/مسار العمل/);assert((await page.locator('#tutor-answer').innerText()).length>10);const count=requests.length;const old=await page.locator('#tutor-answer').innerText();const run=async command=>{await page.locator('#command').fill(command);await page.locator('#terminal-form button').click();};
 await run('pwd');assert.equal(await page.locator('#context-tutor').evaluate(n=>n.open),false);assert.equal(await page.locator('#tutor-answer').textContent(),'');await page.locator('#context-tutor summary').click();await page.getByRole('button',{name:'تلميح متدرج',exact:true}).click();assert.notEqual(await page.locator('#tutor-answer').innerText(),old);
 await page.locator('#reset').click();assert.equal(await page.locator('#tutor-answer').textContent(),'');assert.match(await page.locator('#tutor-context').textContent(),/مسار العمل/);for(const cmd of ['pwd','ls','cd lab','cat README.txt','grep FAILED logs/auth.log'])await run(cmd);assert.equal(await page.locator('#task-progress').evaluate(n=>n.value),5);assert.equal(await page.locator('#context-tutor').isVisible(),false);assert.equal(requests.length,count);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);console.log('PASS contextual terminal coach '+width+'px: step transition, reset, no network and no grading mutation');
 await page.goto(origin+'/training-kit/browser-terminal/index.html?demo=dec23');
 await page.locator('#terminal-form button').waitFor({state:'visible'});
 assert.equal(await page.locator('.next-task').isVisible(),false);
 assert.equal(await page.locator('[data-command="pwd"]').isVisible(),false);
 assert.equal(await page.locator('#guided-tasks').isVisible(),false);
 await page.locator('#findings').fill('لاحظت أحداث المصادقة وسأوثق حدود الدليل دون الجزم بهوية صاحب الجلسة.');
 await page.locator('#independent-report button').click();
 assert.match(await page.locator('#report-status').innerText(),/افحص الأدلة/);
 await run('grep FAILED ~/lab/logs/auth.log');
 await page.locator('#independent-report button').click();
 assert.match(await page.locator('#report-status').innerText(),/افحص الأدلة/);
 assert.equal(await page.locator('#demo-continue a').isVisible(),false);
 await run('grep SUCCESS ~/lab/logs/auth.log');
 assert.match(await page.locator('#output').innerText(),/09:03 demo login SUCCESS src=192\.0\.2\.10/);
 await run('handoff');
 assert.doesNotMatch(await page.locator('#output').innerText(),/EVIDENCE SUMMARY/);
 await page.locator('#independent-report button').click();
 assert.match(await page.locator('#report-status').innerText(),/لم تُقيّم/);
 assert.equal(await page.locator('#demo-continue a').isVisible(),true);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 assert.deepEqual(errors,[]);
 console.log('PASS independent terminal '+width+'px: no visible hints, evidence before written submission and handoff');
 await page.goto(origin+'/training-kit/browser-terminal/index.html?scenario=network');
 await page.locator('#terminal-form button').waitFor({state:'visible'});
 assert.equal(await page.locator('.next-task').isVisible(),false);
 await page.locator('#findings').fill('قرأت بيانات الشبكة وربطت المصدر والوجهة وسأراجع حدود الاستنتاج.');
 await run('wc -l ~/lab/logs/flow.log');
 await run('head -n 1 ~/lab/logs/dns.log');
 await run('tail -n 1 ~/lab/logs/flow.log');
 await page.locator('#independent-report button').click();
 assert.match(await page.locator('#report-status').innerText(),/افحص الأدلة/);
 await run('grep -n CHG ~/lab/logs/change.log');
 assert.match(await page.locator('#output').innerText(),/1:09:50 CHG-205/);
 await page.locator('#independent-report button').click();
 assert.match(await page.locator('#report-status').innerText(),/لم تُقيّم/);
 assert.match(await page.locator('#demo-continue a').getAttribute('href'),/scenario=network$/);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 assert.deepEqual(errors,[]);
 console.log('PASS independent network evidence '+width+'px');
 for(const [scenario,files,target] of [
 ['linux',['files.log','audit.log','change.log'],'forensics'],
 ['web',['access.log','authorization.log','application.log'],'web']
 ]){
 await page.goto(origin+'/training-kit/browser-terminal/index.html?scenario='+scenario);
 assert.equal(await page.locator('.next-task').isVisible(),false);
 await page.locator('#findings').fill('تقرير تحليلي مستقل يربط الأدلة المتاحة ويحدد حدود الاستنتاج.');
 for(const file of files.slice(0,2))await run('cat ~/lab/logs/'+file);
 await page.locator('#independent-report button').click();
 assert.match(await page.locator('#report-status').innerText(),/افحص الأدلة/);
 await run('cat ~/lab/logs/'+files[2]);
 await page.locator('#independent-report button').click();
 assert.match(await page.locator('#report-status').innerText(),/لم تُقيّم/);
 assert.equal(new URL(await page.locator('#demo-continue a').getAttribute('href')).searchParams.get('scenario'),target);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 assert.deepEqual(errors,[]);
 console.log('PASS independent '+scenario+' '+width+'px');
 }
 await page.goto(origin+'/training-kit/browser-terminal/index.html?scenario=linux&exam=1&guided=1');
 assert.equal(await page.locator('.next-task').isVisible(),false);
 await page.locator('#findings').fill('تقرير تدريبي عن صلاحيات الملف والسجلات المتاحة وحدود الاستنتاج.');
 for(const file of ['files.log','audit.log','change.log'])await run('head -n 1 ~/lab/logs/'+file);
 await page.locator('#independent-report button').click();
 assert.match(await page.locator('#report-status').innerText(),/افحص الأدلة/);
 for(const file of ['files.log','audit.log','change.log'])await run('cat ~/lab/logs/'+file);
 await page.locator('#independent-report button').click();
 assert.match(await page.locator('#report-status').innerText(),/لم تُقيّم/);
 assert.equal(await page.locator('#findings').evaluate(n=>n.readOnly&&!n.disabled),true);
 const examLink=new URL(await page.locator('#demo-continue a').getAttribute('href'));
 assert.equal(examLink.searchParams.get('scenario'),'forensics');
 assert.equal(examLink.searchParams.get('exam'),'1');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 assert.deepEqual(errors,[]);
 console.log('PASS practical exam rehearsal '+width+'px');
 }finally{await ctx.close();}}}finally{await browser?.close();await new Promise(r=>server.close(r));}
