import test from 'node:test';
import assert from 'node:assert/strict';
import {createTrainingReportMarkdown} from '../assets/modules/reports/training-report-markdown.js';
test('Markdown report preserves explicit state, dates, checkboxes and notes without mutation',()=>{
 const tracks=[{id:'lab',name:'تدريب',sub:'مختبر',stages:[{name:'أول',goal:'تحقق',check:['واحد','اثنان']},{name:'ثان',goal:'راجع',check:['ثلاثة']}]}];
 const state={completed:{'lab-0':'2026-12-01'},stageUpdatedAt:{'lab-0':'2026-12-02'},checks:{'lab-0':[0,1]},devices:{kali:'on',windows:'on',target:'unknown',network:'isolated'},notes:{'lab-0':'ملاحظة'},results:{'lab-0':'دليل'}};
 const before=JSON.stringify(state);
 const report=createTrainingReportMarkdown(state,tracks,{documentedCount:1,now:new Date('2026-12-06T00:00:00Z')});
 for(const text of ['2026-12-06T00:00:00.000Z','المراحل المكتملة: 1 / 2','بنود التحقق المنجزة: 2 / 3','المراحل الموثّقة: 1','تاريخ الإنجاز: 2026-12-01','آخر تعديل: 2026-12-02','- [x] واحد','- [x] اثنان','- [ ] ثلاثة','لم تؤكّد بعد','دليل','ملاحظة'])assert(report.includes(text),text);
 assert.equal(JSON.stringify(state),before);
 assert(report.endsWith('\n'));
});
