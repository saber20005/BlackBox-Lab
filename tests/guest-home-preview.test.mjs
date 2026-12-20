import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

test("public landing and training home preview do not disclose guest SOC answers",()=>{
 for (const path of ["../index.html","../app.js"]) {
  const source=readFileSync(new URL(path,import.meta.url),"utf8");
  const preview=source.match(/<div class="bb-refresh-terminal(?: bb-home-terminal)?"[^>]*>[\s\S]*?<\/div>/);
  assert.ok(preview, `Missing shell preview in ${path}`);
  const content=preview[0];
  assert.match(content,/<code>TRAINING SHELL READY<br>DATASET: SYNTHETIC<br>MODE: READ-ONLY<\/code>/);
  assert.doesNotMatch(content,/\b\d{2}:\d{2}\b|\blogin\s+(?:FAILED|SUCCESS)\b/i);
 }
});
