import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('script CSP trial cannot weaken enforced controls or silently turn into an enforced rollout',()=>{
 const config=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url),'utf8'));
 const headers=config.headers.find(rule=>rule.source==='/(.*)').headers;
 const find=key=>headers.filter(item=>item.key.toLowerCase()===key);
 const enforced=find('content-security-policy'),trial=find('content-security-policy-report-only');
 assert.equal(enforced.length,1);assert.equal(trial.length,1);
 assert.equal(enforced[0].value,"frame-ancestors 'none'; base-uri 'self'; object-src 'none'; upgrade-insecure-requests");
 const directives=Object.fromEntries(trial[0].value.split(';').map(row=>{const [key,...values]=row.trim().split(/\s+/);return [key,values]}));
 assert.deepEqual(directives['script-src'],["'self'","https://www.gstatic.com/firebasejs/","https://www.google.com/recaptcha/","https://www.gstatic.com/recaptcha/","https://apis.google.com/js/","https://www.googletagmanager.com/gtag/"]);
 assert.deepEqual(directives['script-src-attr'],["'none'"]);
 assert(!/unsafe-inline|unsafe-eval|report-uri|report-to|\*/.test(trial[0].value));
 assert.equal(find('strict-transport-security')[0].value,'max-age=31536000');
 assert.equal(find('x-frame-options')[0].value,'DENY');
 assert.equal(find('x-content-type-options')[0].value,'nosniff');
});
