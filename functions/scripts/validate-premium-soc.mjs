// Local validation only. No Admin SDK, network, deployment or writes.
import {readFile,stat} from "node:fs/promises";
import {realpath} from "node:fs/promises";
import {relative,resolve,isAbsolute,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {premiumAssessmentBundle} from "../suite-premium-assessment.js";
try{
 if(process.argv.length!==3)throw Error("Specify one private JSON file outside the repository.");
 const root=await realpath(fileURLToPath(new URL("../../",import.meta.url)));
 const file=await realpath(resolve(process.argv[2]));
 const rel=relative(root,file);
 if(!isAbsolute(rel)&&rel!==".."&&!rel.startsWith(".."+sep))throw Error("Private fixture must stay outside the repository.");
 const info=await stat(file);
 if(!info.isFile()||info.size>65536)throw Error("Invalid file size.");
 const input=JSON.parse(await readFile(file,"utf8"));
 if(!input||Object.keys(input).length!==2||!input.catalog||!input.rubric||
 input.catalog.enabled!==false||input.catalog.reviewed!==false||input.rubric.enabled!==false||input.rubric.reviewed!==false)throw Error("Expected disabled, unreviewed fixture.");
 const bundle=premiumAssessmentBundle({...input.catalog,enabled:true,reviewed:true},{...input.rubric,enabled:true,reviewed:true});
 console.log("PASS: "+bundle.challenge.id+" · "+bundle.challenge.tasks.length+" tasks. Validation only; nothing was written or enabled.");
}catch(error){console.error("Private fixture validation failed: "+(error instanceof SyntaxError?"invalid JSON":error.message));process.exitCode=1;}
