// Session-only orchestration: no storage, network, accounts or verified awards.
import {createTerminal,nextTerminalTask} from './browser-terminal.mjs';
import {createPurpleRoom} from './purple-room.js';
import {assessEvidence} from './joint-mission-evidence.mjs';
import {reviewJointMission} from './joint-mission-contract.mjs';
const terminalTasks=['pwd','ls','cd','cat','grep'];
const reportFields=['scope','evidence','analysis','response'];
export function createJointMissionSession(){
 const terminal=createTerminal(), room=createPurpleRoom('PT-002');
 const stages={brief:false,terminal:false,containment:false,evidence:false,analysis:false,report:false};
 const marks={tools:0,evidence:0,analysis:0,report:0};
 let terminalDone=0,roomDone=0;
 const snapshot=()=>reviewJointMission({...marks},{...stages});
 const requireStage=id=>{if(snapshot().next!==id)throw new Error('Complete the current stage first');};
 return {
  snapshot,
  acceptBrief(){requireStage('brief');stages.brief=true;return snapshot();},
  terminalCommand(command){
   requireStage('terminal');const r=terminal.run(command);
   terminalDone=terminalTasks.filter(id=>r.completed.includes(id)).length;
   marks.tools=terminalDone*2;
   if(['cd','cat','grep'].every(id=>r.completed.includes(id))){stages.terminal=true;room.start();}
   return {output:r.output,clear:r.clear,completed:terminalDone,total:5,nextTask:stages.terminal?null:nextTerminalTask(r),cwd:r.cwd,review:snapshot()};
  },
  containmentCommand(command){
   requireStage('containment');const r=room.execute(command);
   if(r.error)return {error:r.error,review:snapshot()};
   roomDone=r.state.completed;marks.tools=terminalDone*2+roomDone*5;
   if(roomDone===4){stages.containment=true;room.stop();}
   return {row:r.row,completed:roomDone,total:4,review:snapshot()};
  },
  submitEvidence(selection,timeline,conclusion){
   requireStage('evidence');const r=assessEvidence(selection,timeline,conclusion);
   marks.evidence=r.evidence;marks.analysis=r.analysis;
   if(r.essentialComplete){stages.evidence=true;stages.analysis=true;}
   return {assessment:r,review:snapshot()};
  },
  submitReport(fields,checks){
   requireStage('report');
   if(!fields||!checks||Object.keys(fields).some(k=>!reportFields.includes(k))||Object.keys(checks).some(k=>!reportFields.includes(k)))throw new TypeError('Invalid report');
   if(!reportFields.every(k=>Object.hasOwn(fields,k)&&typeof fields[k]==='string'&&fields[k].trim().length>=20&&fields[k].length<=1200&&Object.hasOwn(checks,k)&&typeof checks[k]==='boolean'))throw new TypeError('Complete all four report fields');
   // User-attested rubric, not automatic semantic grading. No verified score.
   marks.report=reportFields.filter(k=>checks[k]).length*5;
   stages.report=checks.scope&&checks.response;
   return snapshot();
  }
 };
}
