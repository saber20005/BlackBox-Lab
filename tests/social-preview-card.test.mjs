import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
test("social sharing card has a versioned HTTPS URL, valid PNG dimensions and bounded size",()=>{
 const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
 const image=readFileSync(new URL("../social-preview-20261206.png",import.meta.url));
 const url="https://blackboxlab.dev/social-preview-20261206.png";
 for(const key of ["og:image","og:image:secure_url","twitter:image"]){
   assert.ok(html.includes(key+'" content="'+url+'"'),key);
 }
 assert.ok(html.includes('og:image:type" content="image/png"'));
 assert.ok(html.includes('og:image:width" content="1200"'));
 assert.ok(html.includes('og:image:height" content="630"'));
 assert.equal(image.subarray(0,8).toString("hex"),"89504e470d0a1a0a");
 assert.equal(image.subarray(12,16).toString("ascii"),"IHDR");
 assert.equal(image.readUInt32BE(16),1200);
 assert.equal(image.readUInt32BE(20),630);
 assert.ok(image.length<250000,"card exceeds 250 kB");
});
