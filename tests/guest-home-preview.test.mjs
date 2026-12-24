import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

test("public landing and training home preview do not disclose guest SOC answers",()=>{
 const landing=readFileSync(new URL("../index.html",import.meta.url),"utf8");
 const app=readFileSync(new URL("../app.js",import.meta.url),"utf8");
 const shell=landing.match(/<div class="bb-refresh-terminal"[^>]*>[\s\S]*?<\/div>/)?.[0];
 const workbench=app.match(/<section class="hero bb-workspace-hero"[^>]*>[\s\S]*?<\/section>/)?.[0];
 assert.ok(shell && workbench);
 assert.match(shell,/<code>TRAINING SHELL READY<br>DATASET: SYNTHETIC<br>MODE: READ-ONLY<\/code>/);
 assert.match(workbench,/data-home-terminal/);
 for (const content of [shell,workbench]) {
   assert.doesNotMatch(content,/\b\d{2}:\d{2}\b|\blogin\s+(?:FAILED|SUCCESS)\b/i);
 }
});
