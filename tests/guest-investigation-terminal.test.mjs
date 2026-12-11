import test from "node:test";
import assert from "node:assert/strict";
import {createTerminal,nextTerminalTask} from "../assets/modules/training/browser-terminal.mjs";
test("SOC mission requires commands, not answer choices",()=>{
 const s=createTerminal({mission:true});
 assert.equal(s.run("handoff").completed.length,0);
 for(const cmd of ["pwd","ls","cd lab","cat README.txt","grep FAILED logs/auth.log"])s.run(cmd);
 let r=s.run("handoff");assert.equal(r.completed.length,5);assert.equal(nextTerminalTask(r,{mission:true})[0],"read-auth");
 assert.match(s.run("cat logs/auth.log").output,/09:03 demo login SUCCESS/);
 assert.equal(s.run("grep -c FAILED logs/auth.log").output,"2");
 assert.match(s.run("grep SUCCESS logs/auth.log").output,/09:03/);
 r=s.run("handoff");assert.equal(r.completed.length,9);assert.match(r.output,/FAILED: 2 events/);assert.equal(nextTerminalTask(r,{mission:true}),null);
});
test("normal beginner route and shell isolation are preserved",()=>{
 const s=createTerminal();for(const cmd of ["pwd","ls","cd lab","cat README.txt","grep FAILED logs/auth.log"])s.run(cmd);
 assert.equal(s.run("handoff").completed.length,5);
 assert.equal(nextTerminalTask(s.run("grep -c FAILED logs/auth.log")),null);
 const m=createTerminal({mission:true});
 assert.equal(m.run("cat /etc/passwd").completed.length,0);
 assert.equal(m.run("pwd; whoami").completed.length,0);
 assert.equal(m.run("curl https://example.com").completed.length,0);
});
