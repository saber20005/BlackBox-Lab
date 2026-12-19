import test from "node:test";
import assert from "node:assert/strict";
import {authenticationFacts,reviewFacts,formatFactReview} from "../training-kit/browser-terminal/fact-review.mjs";
test("factual comparison supports Arabic digits without judging free text",()=>{
 assert.equal(reviewFacts(authenticationFacts,{count:"2",time:""}),null);
 const a=reviewFacts(authenticationFacts,{count:"٢",time:"۰۹:۰۳"});
 assert.deepEqual(a.map(x=>x.match),[true,true]);
 const b=reviewFacts(authenticationFacts,{count:"12",time:"09:04"});
 assert.deepEqual(b.map(x=>x.match),[false,false]);
 assert.match(formatFactReview(b),/ليس تقييمًا للاستنتاج/);
 assert.equal(reviewFacts(authenticationFacts,{count:"2",time:"x".repeat(41)}),null);
});
