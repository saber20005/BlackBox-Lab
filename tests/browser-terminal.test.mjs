import test from "node:test";
import assert from "node:assert/strict";
import {createTerminal} from "../assets/modules/training/browser-terminal.mjs";
test("five beginner tasks complete using valid commands",()=>{
 const t=createTerminal();
 assert.equal(t.run("pwd").output,"/home/student");
 assert.equal(t.run("ls").output,"lab/");
 assert.equal(t.run("cd lab").cwd,"/home/student/lab");
 assert.match(t.run("cat README.txt").output,/fictional/);
 const result=t.run("grep FAILED logs/auth.log");
 assert.equal(result.output.split("\n").length,2);
 assert.deepEqual(result.completed,["pwd","ls","cd","cat","grep"]);
});
test("invalid commands and files do not affect session",()=>{
 const t=createTerminal();
 for(const command of ["ls; pwd","cat /etc/passwd","cd missing","curl https://example.com","grep -R logs","ls > test","echo $(pwd)"]) {
  const result=t.run(command);assert.equal(result.cwd,"/home/student");assert.deepEqual(result.completed,[]);
 }
});
test("path normalization and reset",()=>{
 const t=createTerminal();t.run("cd lab");
 assert.equal(t.run("cd ../../../../").cwd,"/");
 assert.equal(t.run("cd ~").cwd,"/home/student");
 assert.equal(t.run("clear").clear,true);
 assert.deepEqual(createTerminal().run("whoami").completed,[]);
});
test("command and argument bounds",()=>{
 const t=createTerminal();assert.match(t.run("x".repeat(257)).output,/طويل/);
 assert.deepEqual(t.run("pwd extra").completed,[]);
 assert.match(t.run("grep MISSING lab/logs/auth.log").output,/لا توجد/);
});