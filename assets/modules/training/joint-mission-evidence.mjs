// JM-001 local training only. Source: the existing PT-002 synthetic historical replay.
// Never treat this as output from the browser lab or evidence of a real incident.
export const EVIDENCE_VERSION = 'JM-001.evidence.v1';
export const EVIDENCE_EVENTS = Object.freeze([
  {
    "id": "E01",
    "time": "10:41:02",
    "source": "auth-service",
    "action": "login_success",
    "detail": "user=jsmith ip=192.0.2.10 geo=Cairo,EG",
    "raw": "10:41:02  auth-service   login_success   user=jsmith  ip=192.0.2.10  geo=Cairo,EG"
  },
  {
    "id": "E02",
    "time": "10:41:55",
    "source": "auth-service",
    "action": "login_success",
    "detail": "user=jsmith ip=198.51.100.20 geo=Amsterdam,NL",
    "raw": "10:41:55  auth-service   login_success   user=jsmith  ip=198.51.100.20  geo=Amsterdam,NL"
  },
  {
    "id": "E03",
    "time": "10:42:10",
    "source": "auth-service",
    "action": "mfa_prompt_sent",
    "detail": "user=jsmith ip=198.51.100.20",
    "raw": "10:42:10  auth-service   mfa_prompt_sent  user=jsmith  ip=198.51.100.20"
  },
  {
    "id": "E04",
    "time": "10:42:14",
    "source": "auth-service",
    "action": "mfa_denied",
    "detail": "user=jsmith ip=198.51.100.20",
    "raw": "10:42:14  auth-service   mfa_denied       user=jsmith  ip=198.51.100.20"
  },
  {
    "id": "E05",
    "time": "10:42:19",
    "source": "auth-service",
    "action": "mfa_denied",
    "detail": "user=jsmith ip=198.51.100.20",
    "raw": "10:42:19  auth-service   mfa_denied       user=jsmith  ip=198.51.100.20"
  },
  {
    "id": "E06",
    "time": "10:42:33",
    "source": "auth-service",
    "action": "mfa_success",
    "detail": "user=jsmith ip=198.51.100.20",
    "raw": "10:42:33  auth-service   mfa_success      user=jsmith  ip=198.51.100.20"
  },
  {
    "id": "E07",
    "time": "10:43:02",
    "source": "file-service",
    "action": "download",
    "detail": "user=jsmith file=payroll_2026.xlsx size=14MB",
    "raw": "10:43:02  file-service   download         user=jsmith  file=payroll_2026.xlsx  size=14MB"
  }
].map(event=>Object.freeze(event)));
const ids=new Set(EVIDENCE_EVENTS.map(e=>e.id));
const required=new Set(['E01','E02','E04','E05','E06','E07']);
const sequence=['E02','E03','E04','E05','E06','E07'];
function validateIds(values){
 if(!Array.isArray(values)||values.length>ids.size||new Set(values).size!==values.length||values.some(id=>!ids.has(id)))throw new TypeError('Invalid evidence IDs');
 return values;
}
export function assessEvidence(selection, timeline, conclusion){
 validateIds(selection);validateIds(timeline);
 if(!timeline.every(id=>selection.includes(id)))throw new TypeError('Timeline must reference selected evidence');
 if(!['suspected','confirmed','benign','undetermined'].includes(conclusion))throw new TypeError('Invalid conclusion');
 const hits=selection.filter(id=>required.has(id)).length;
 // E03 is useful context, not a distractor. It is not penalized.
 const evidence=Math.floor(hits*25/required.size);
 const positions=timeline.filter(id=>sequence.includes(id));
 const expected=sequence.filter(id=>positions.includes(id));
 const chronological=positions.every((id,index)=>id===expected[index])&&timeline.every((id,index)=>index===0||EVIDENCE_EVENTS.findIndex(e=>e.id===timeline[index-1])<EVIDENCE_EVENTS.findIndex(e=>e.id===id));
 const order=chronological?Math.floor(positions.length*15/sequence.length):0;
 const analysis=order+(conclusion==='suspected'?10:0);
 const core=['E02','E06','E07'];
 const essentialComplete=chronological&&conclusion==='suspected'&&core.every(id=>timeline.includes(id))&&['E04','E05'].some(id=>timeline.includes(id));
 return Object.freeze({evidence,analysis,essentialComplete,subtotal:evidence+analysis,max:50,complete:hits===required.size&&positions.length===sequence.length&&chronological&&conclusion==='suspected',missing:required.size-hits,chronological,verified:false,credentialEligible:false});
}

// Deliberately unsigned, public exercise answers only. No scores, identity,
// free text, tokens, dates or credentials. Recompute locally after import.
const transferVersion='JM-001.answers.v1';
export function exportEvidenceAnswers(selection,timeline,conclusion){
 assessEvidence(selection,timeline,conclusion);
 return JSON.stringify({version:transferVersion,selection:[...selection],timeline:[...timeline],conclusion});
}
export function importEvidenceAnswers(raw){
 if(typeof raw!=='string'||raw.length>512)throw new TypeError('Invalid answer packet size');
 const p=JSON.parse(raw);
 if(!p||Object.getPrototypeOf(p)!==Object.prototype||Object.keys(p).sort().join(',')!=='conclusion,selection,timeline,version'||p.version!==transferVersion)throw new TypeError('Invalid answer packet');
 const assessment=assessEvidence(p.selection,p.timeline,p.conclusion);
 return Object.freeze({selection:Object.freeze([...p.selection]),timeline:Object.freeze([...p.timeline]),conclusion:p.conclusion,assessment});
}

/** Read-only fictional investigation console. No OS, network or account access. */
export function createEvidenceConsole(){
 let selection=[], timeline=[], conclusion='undetermined';
 const sources=[...new Set(EVIDENCE_EVENTS.map(event=>event.source))];
 const snapshot=()=>Object.freeze({selection:Object.freeze([...selection]),timeline:Object.freeze([...timeline]),conclusion});
 const result=(output,ok=true,changed=false)=>Object.freeze({output,ok,changed,...snapshot()});
 const rows=events=>events.map(event=>event.id+'  '+event.raw).join('\n')||'لا توجد نتائج مطابقة.';
 const validIds=values=>values.length>0&&values.length<=ids.size&&new Set(values).size===values.length&&values.every(id=>ids.has(id));
 return {
  snapshot,
  load(raw){const packet=importEvidenceAnswers(raw);selection=[...packet.selection];timeline=[...packet.timeline];conclusion=packet.conclusion;return snapshot();},
  run(raw){
   if(typeof raw!=='string'||raw.length>256||/[\r\n]/.test(raw))return result('أمر غير صالح أو طويل.',false);
   const line=raw.trim();if(!line)return result('اكتب أمرًا أو help.',false);
   const [cmd,...args]=line.split(/\s+/);
   const usage=text=>result('الاستخدام: '+text,false);
   switch(cmd.toLowerCase()){
    case 'help': return args.length?usage('help'):result('sources | logs [source] | find <literal> | collect <IDs> | timeline <IDs> | conclude <state> | status | clear\nconclude: suspected (اشتباه) / confirmed (مؤكد) / benign (اعتيادي) / undetermined (غير محدد)\nأوامر تدريب محلية فقط.');
    case 'sources': return args.length?usage('sources'):result(sources.join('\n'));
    case 'logs': return args.length>1||args.length===1&&!sources.includes(args[0])?usage('logs [source]'):result(rows(EVIDENCE_EVENTS.filter(e=>!args.length||e.source===args[0])));
    case 'find': return !args.length?usage('find <literal>'):result(rows(EVIDENCE_EVENTS.filter(e=>(e.id+' '+e.raw).toLowerCase().includes(args.join(' ').toLowerCase()))));
    case 'collect': {const values=args.map(x=>x.toUpperCase());if(!validIds(values))return usage('collect <IDs>');selection=[...new Set([...selection,...values])];return result('تم جمع: '+selection.join(' '),true,true);}
    case 'timeline': {const values=args.map(x=>x.toUpperCase());if(!validIds(values)||values.some(id=>!selection.includes(id)))return usage('timeline <collected IDs in order>');timeline=values;return result(timeline.join(' → '),true,true);}
    case 'conclude': if(args.length!==1||!['suspected','confirmed','benign','undetermined'].includes(args[0]))return usage('conclude <state> (help)');conclusion=args[0];return result('تم تسجيل درجة اليقين: '+conclusion,true,true);
    case 'status': return args.length?usage('status'):result('Evidence: '+(selection.join(' ')||'—')+'\nTimeline: '+(timeline.join(' → ')||'—')+'\nConclusion: '+conclusion);
    case 'clear': return args.length?usage('clear'):result('—');
    default:return result('أمر غير مدعوم. استخدم help.',false);
   }
  }
 };
}
