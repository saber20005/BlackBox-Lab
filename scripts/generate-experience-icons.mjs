/* global process */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const {chromium}=await import(process.env.BLACKBOX_PLAYWRIGHT_MODULE||'playwright');
const root=resolve('experience'),out=resolve(process.env.EXPERIENCE_ICON_OUTPUT||'artifacts/experience-icons');
const svg=await readFile(resolve(root,'icon-192.svg'),'utf8');
const source=svg.match(/href="data:image\/webp;base64,([A-Za-z0-9+/=]+)"/)?.[1];
assert(source,'embedded original logo not found');
const original=Buffer.from(source,'base64');
const sha=createHash('sha1').update('blob '+original.length+'\0').update(original).digest('hex');
assert.equal(sha,'d695d4ba5240c5afee92a0b026ba9a73c35ba978','original logo bytes must remain exact');
await mkdir(out,{recursive:true});
const variants=[{file:'apple-touch-icon.png',size:180,scale:.8},{file:'icon-192.png',size:192,scale:.8},{file:'icon-512.png',size:512,scale:.8},{file:'icon-maskable-512.png',size:512,scale:.55}];
let browser;
try{
 browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 const page=await browser.newPage();
 const results=[];
 for(const v of variants){
   const data=await page.evaluate(async({source,size,scale})=>{
     const image=new Image();image.src='data:image/webp;base64,'+source;await image.decode();
     const canvas=document.createElement('canvas');canvas.width=canvas.height=size;
     const ctx=canvas.getContext('2d',{alpha:false});ctx.fillStyle='#090f20';ctx.fillRect(0,0,size,size);
     const factor=Math.min(size*scale/image.width,size*scale/image.height);
     const w=Math.round(image.width*factor),h=Math.round(image.height*factor);
     ctx.drawImage(image,Math.floor((size-w)/2),Math.floor((size-h)/2),w,h);
     const png=canvas.toDataURL('image/png');
     const decoded=new Image();decoded.src=png;await decoded.decode();
     return {png:png.split(',')[1],w:decoded.naturalWidth,h:decoded.naturalHeight};
   },{source,size:v.size,scale:v.scale});
   const png=Buffer.from(data.png,'base64');assert.deepEqual([data.w,data.h],[v.size,v.size]);
   assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
   assert.equal(png.readUInt32BE(16),v.size);assert.equal(png.readUInt32BE(20),v.size);
   assert.equal(png.subarray(-12).toString('hex'),'0000000049454e44ae426082');
   assert(png.length>100&&png.length<300000,'PNG size budget');
   await writeFile(resolve(out,v.file),png);
   results.push({file:v.file,size:v.size,bytes:png.length,sha256:createHash('sha256').update(png).digest('hex')});
 }
 await writeFile(resolve(out,'manifest-evidence.json'),JSON.stringify({sourceGitBlob:sha,variants:results},null,2)+'\n');
 console.log('PASS Smart Experience original-brand PNG generation '+JSON.stringify(results));
}finally{await browser?.close();}
