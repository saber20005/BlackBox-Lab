import test from "node:test";
import assert from "node:assert/strict";
import {dispatchTrainingCommand} from "../assets/modules/training/purple-terminal.js";
import {createBrowserControlModel} from "../assets/modules/training/purple-browser-workbench.js";
test("fixed commands exercise actual browser model without shell execution",()=>{
 const id="PT-001",model=createBrowserControlModel(id);
 assert.equal(dispatchTrainingCommand(id,model,"search Analyst's handbook").events[0].rows,1);
 assert.equal(dispatchTrainingCommand(id,model,"read customers").events[0].outcome,"denied");
 assert.equal(dispatchTrainingCommand(id,model,"run control-test").events.length,4);
 for(const value of ["curl example.com","python3 file.py","read customers; id","help\nreset","x".repeat(201)])assert.deepEqual(dispatchTrainingCommand(id,model,value).events,[]);
});
test("terminal and buttons share model state; clear does not revoke or reset",()=>{
 const id="PT-002",model=createBrowserControlModel(id);
 assert.equal(dispatchTrainingCommand(id,model,"check old-employee").events[0].allowed,true);
 assert.equal(dispatchTrainingCommand(id,model,"revoke employee").events[0].revoked,2);
 assert.equal(model.checkSession("old-employee").allowed,false);
 assert.equal(dispatchTrainingCommand(id,model,"clear").action,"clear");
 assert.equal(model.checkSession("other-user").allowed,true);
 assert.equal(dispatchTrainingCommand(id,model,"reset").action,"reset");
});
