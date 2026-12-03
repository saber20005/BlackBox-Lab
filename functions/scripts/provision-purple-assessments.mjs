// Admin-only provisioning. Run from a trusted workstation; never place private
// assessment files or credentials inside the public repository.
import {readFile,realpath} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {relative,isAbsolute,sep} from 'node:path';
import {purpleAssessmentBundle,PURPLE_ASSESSMENTS} from '../purple-assessment-service.js';

const [file,mode='--validate-only',...extra]=process.argv.slice(2);
if(!file||!isAbsolute(file)||extra.length||!['--validate-only','--apply-reviewed'].includes(mode))
 throw Error('Usage: node functions/scripts/provision-purple-assessments.mjs /private/file.json [--validate-only|--apply-reviewed]');
const path=await realpath(file),root=await realpath(fileURLToPath(new URL('../../',import.meta.url)));
const rel=relative(root,path);
if(!(rel==='..'||rel.startsWith('..'+sep)||isAbsolute(rel)))throw Error('Private assessment file must be outside the repository.');
const bytes=await readFile(path);if(bytes.length>100000)throw Error('File exceeds size limit.');
let data;
try{data=JSON.parse(bytes.toString('utf8'));}catch{throw Error('Invalid private assessment JSON.');}
if(!Array.isArray(data)||data.length!==PURPLE_ASSESSMENTS.length)throw Error('Exactly four assessment pairs required.');
const byId=new Map();
for(const pair of data){
 if(!pair||typeof pair!=='object'||Object.keys(pair).length!==2||!Object.hasOwn(pair,'catalog')||!Object.hasOwn(pair,'rubric'))throw Error('Invalid pair.');
 const {catalog,rubric}=pair,id=catalog?.assessmentId;
 if(catalog?.enabled!==false||rubric?.enabled!==false||catalog?.reviewed!==false||rubric?.reviewed!==false||byId.has(id))throw Error('Expected unique disabled unreviewed fixtures.');
 purpleAssessmentBundle({...catalog,enabled:true,reviewed:true},{...rubric,enabled:true,reviewed:true},id);
 byId.set(id,{catalog,rubric});
}
if(!PURPLE_ASSESSMENTS.every(id=>byId.has(id)))throw Error('Missing assessment ID.');
console.log('Validated four private assessment pairs; no answer values logged.');
if(mode==='--validate-only'){console.log('Dry run: no Firebase connection or write.');process.exit(0);}
if(process.env.FIRESTORE_EMULATOR_HOST||process.env.FIREBASE_AUTH_EMULATOR_HOST)throw Error('Use a separate emulator provisioning workflow for tests.');
if(process.env.PURPLE_PROVISION_PROJECT!=='black-box-lab')throw Error('Explicit PURPLE_PROVISION_PROJECT=black-box-lab required.');
const {initializeApp,applicationDefault,deleteApp}=await import('firebase-admin/app');
const {getFirestore}=await import('firebase-admin/firestore');
const app=initializeApp({credential:applicationDefault(),projectId:'black-box-lab'},'purple-private-provision');
try{
 const db=getFirestore(app);
 await db.runTransaction(async tx=>{
  const writes=PURPLE_ASSESSMENTS.flatMap(id=>{
   const pair=byId.get(id);
   return [[db.doc('purpleAssessmentCatalog/'+id),{...pair.catalog,reviewed:true}],
    [db.doc('purpleAssessmentRubrics/'+id),{...pair.rubric,reviewed:true}]];
  });
  const existing=await Promise.all(writes.map(([ref])=>tx.get(ref)));
  if(existing.some(s=>s.exists))throw Error('Existing assessment documents detected; no overwrite performed.');
  for(const [ref,value] of writes)tx.create(ref,value);
 });
 console.log('Created eight reviewed, DISABLED documents. No production activation performed.');
}finally{await deleteApp(app);}
