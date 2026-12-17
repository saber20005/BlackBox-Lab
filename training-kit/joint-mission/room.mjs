import {createJointMissionSession} from '../../assets/modules/training/joint-mission-session.mjs';
import {JOINT_MISSION} from '../../assets/modules/training/joint-mission-contract.mjs';
import {createEvidenceConsole} from '../../assets/modules/training/joint-mission-evidence.mjs';
const get=id=>document.getElementById(id);
const node=(tag,text,attrs={})=>{const el=document.createElement(tag);if(text!==null)el.textContent=text;for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);return el;};
let session=createJointMissionSession(), finalReport=null;
const fields={scope:'النطاق وحدود التفويض',evidence:'الأدلة ومعرّفاتها',analysis:'الفرضية وحدود الثقة',response:'إجراءات الاحتواء والتحقق'};
const body=get('stage-body'),feedback=get('feedback');
function msg(value){feedback.textContent=value;}
function button(text,fn,primary=false){const b=node('button',text,{type:'button'});if(primary)b.className='primary';b.addEventListener('click',fn);return b;}
function hints(first,second){const d=node('details',null);d.append(node('summary','تلميح تدريجي'),node('p',first));const more=node('details',null);more.append(node('summary','تلميح إضافي'),node('p',second));d.append(more);body.append(d);}
function update(review=session.snapshot()){
 get('progress').value=review.done;get('progress-label').textContent=review.done+' / 6 مراحل';
 get('marks').textContent='الدرجة التدريبية: '+review.total+' / 100';
 get('stage-list').replaceChildren(...JOINT_MISSION.stages.map((s,i)=>{const item=node('span',(review.steps[i].complete?'✓ ':'')+(i+1)+'. '+s.title);if(review.next===s.id)item.setAttribute('aria-current','step');return item;}));
}
function advance(){render();get('stage-title').focus();}
function commandStage(id){
 const terminal=id==='terminal';body.append(node('p',terminal?'نفّذ الانتقال إلى المختبر وقراءة التعليمات والبحث في السجل. تحديد المسار وعرض الملفات مهمتان إضافيتان؛ نفّذهما قبل إنهاء المهام الأساسية.':'قارن جلسة الموظف قبل الإبطال وبعده، وتأكد من استمرار عمل الحساب الآخر. أوامر محاكاة فقط.'));
 const form=node('form',null),label=node('label','أمر المحاكاة'),input=node('input',null,{id:'command',dir:'ltr',autocomplete:'off',maxlength:'200',required:''}),out=node('pre','—',{id:'output',role:'log','aria-live':'polite'});label.append(input);form.append(label,node('button','تنفيذ',{type:'submit',class:'primary'}));body.append(form,out);
 hints(terminal?'استخدم أوامر التنقل والقراءة فقط.':'افحص الجلسة القديمة أولًا قبل الإبطال.',terminal?'pwd ثم ls ثم cd lab ثم cat README.txt ثم grep FAILED logs/auth.log':'check old-employee ثم revoke employee ثم check old-employee ثم check other-user');
 const currentHint=terminal?node('code','pwd',{id:'jm-terminal-next-hint',dir:'ltr'}):null;
 const currentTask=terminal?node('p','حدد مسار العمل الحالي.',{id:'jm-terminal-next-task','aria-live':'polite'}):null;
 if(terminal){const detail=node('details',null);detail.append(node('summary','أمر مناسب لمجلدك الحالي'),currentHint);body.append(currentTask,detail);}
 form.addEventListener('submit',e=>{e.preventDefault();const raw=input.value;const r=terminal?session.terminalCommand(raw):session.containmentCommand(raw);input.value='';if(r.error){msg(r.error);return;}out.textContent=terminal?(r.clear?'—':r.output||'تم التنفيذ.'):JSON.stringify(r.row,null,2);if(terminal){currentTask.textContent=r.nextTask?.[1]??'اكتملت المهام الأساسية للطرفية.';currentHint.textContent=r.nextTask?.[2]??'—';}msg('التمارين المنجزة: '+r.completed+' / '+r.total);update(r.review);if(r.review.next!==id){form.querySelector('button').disabled=true;input.disabled=true;body.append(button('تابع المرحلة التالية',advance,true));}});
}
function evidenceStage(){
 body.append(node('p','حقق في سجلات اصطناعية تاريخية من خدمتي المصادقة والملفات. لا تمثل هذه السجلات ناتج الطرفية أو حادثة حقيقية.'));
 body.append(node('a','فتح غرفة الأدلة في CyberTrace في تبويب جديد',{href:'https://www.cybertracelab.dev/?view=journeys',target:'_blank',rel:'noopener noreferrer'}),node('p','يمكنك نقل إجابات التدريب فقط من CyberTrace. اترك الصفحة مفتوحة؛ لا نقل تلقائي أو حفظ للجلسة.'));
 const shell=createEvidenceConsole(), form=node('form',null), label=node('label','أمر التحقيق'), input=node('input',null,{id:'evidence-command',dir:'ltr',maxlength:'256',autocomplete:'off',spellcheck:'false',required:''}), out=node('pre','اكتب help لعرض الأوامر المتاحة.',{id:'evidence-output',role:'log','aria-live':'polite'}), status=node('p','',{id:'evidence-status','aria-live':'polite'});label.append(input);form.append(label,node('button','تنفيذ أمر التحقيق',{type:'submit',class:'primary'}));body.append(form,out,status);
 const refresh=()=>{const s=shell.snapshot();status.textContent='الأدلة: '+(s.selection.join(' ')||'—')+' | الخط الزمني: '+(s.timeline.join(' → ')||'—')+' | درجة اليقين: '+s.conclusion;};refresh();
 form.addEventListener('submit',e=>{e.preventDefault();const r=shell.run(input.value);out.textContent=r.output;input.value='';refresh();});
 const noteLabel=node('label','اكتب فرضيتك وحدود الأدلة بكلماتك (مراجعة ذاتية؛ لا تدخل في الدرجة)'),note=node('textarea',null,{id:'evidence-note',rows:'4',maxlength:'1200'});noteLabel.append(note);body.append(noteLabel);
 const transfer=node('details',null),transferLabel=node('label','ألصق إجابات الأدلة من CyberTrace فقط'),packet=node('textarea',null,{id:'evidence-packet',dir:'ltr',maxlength:'512',rows:'3',autocomplete:'off'});transferLabel.append(packet);transfer.append(node('summary','استيراد إجابات الأدلة من CyberTrace'),transferLabel,button('تحميل الإجابات للمراجعة',()=>{try{shell.load(packet.value);refresh();packet.value='';note.value='';msg('تم تحميل الإجابات المحلية؛ اكتب تفسيرك هنا ثم راجعها. لا يُعد الاستيراد إثباتًا لهوية أو إنجاز.');}catch{msg('حزمة الإجابات غير صالحة أو لا تطابق إصدار المهمة.');}}));body.append(transfer);
 hints('ابدأ بعرض مصادر السجلات ثم ابحث عن الأحداث المرتبطة.','قارن توقيتات المصادقة والتنزيل. فرّق بين ما يثبته السجل وما يبقى فرضية.');
 body.append(button('راجع الأدلة والتحليل',()=>{if(note.value.trim().length<20){msg('اكتب تفسيرًا من 20 حرفًا على الأقل قبل المراجعة.');note.focus();return;}const s=shell.snapshot(),r=session.submitEvidence(s.selection,s.timeline,s.conclusion);update(r.review);msg('الأدلة '+r.assessment.evidence+'/25 · التحليل '+r.assessment.analysis+'/25 · الأدلة الكاملة الناقصة '+r.assessment.missing+(r.assessment.chronological?' · ترتيب زمني':' · خطأ في الترتيب')+' · النص مراجعة ذاتية');if(r.assessment.essentialComplete){for(const el of body.querySelectorAll('button,input,textarea'))el.disabled=true;body.append(button('انتقل إلى التقرير',advance,true));}},true));
}
function reportStage(){
 body.append(node('p','اكتب تقريرًا من أربعة أقسام. الدرجة هنا مراجعة ذاتية وفق البنود، وليست حكمًا آليًا على جودة النص. كل قسم يستحق 5 درجات عند استيفاء المعيار. مراجعة النطاق وإجراءات الاحتواء إلزامية؛ اكتب الأقسام الأربعة حتى لو لم تمنح نفسك كل الدرجات.'));
 const form=node('form',null),inputs={},checks={};
 for(const [k,title] of Object.entries(fields)){const label=node('label',title),area=node('textarea',null,{id:'report-'+k,rows:'3',minlength:'20',maxlength:'1200',required:''});label.append(area);const check=node('label',null,{class:'check'}),box=node('input',null,{type:'checkbox'});check.append(box,node('span','راجعت القسم ويستوفي معيار '+title));form.append(label,check);inputs[k]=area;checks[k]=box;}
 form.append(node('button','مراجعة التقرير النهائي',{type:'submit',class:'primary'}));body.append(form);
 form.addEventListener('submit',e=>{e.preventDefault();try{const r=session.submitReport(Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,v.value])),Object.fromEntries(Object.entries(checks).map(([k,v])=>[k,v.checked])));update(r);if(r.next===null){finalReport=Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,v.value]));advance();}else msg('راجع على الأقل النطاق وإجراءات الاحتواء قبل إنهاء التقرير.');}catch{msg('أكمل الأقسام الأربعة (20 حرفًا على الأقل لكل قسم).');}});
}
function render(){const r=session.snapshot();update(r);body.replaceChildren();msg('');const title=get('stage-title');const stage=JOINT_MISSION.stages.find(s=>s.id===r.next);title.textContent=stage?.title||'المراجعة النهائية';
 if(r.next==='brief'){body.append(node('p',JOINT_MISSION.scope),node('p','شركة افتراضية: تدرب على تحليل دخول مشبوه، واحتواء جلسات الهوية، ثم فسّر سجلًا تاريخيًا مستقلاً واكتب تقريرًا.'),button('أوافق على النطاق وأبدأ',()=>{session.acceptBrief();advance();},true));}
 else if(['terminal','containment'].includes(r.next))commandStage(r.next);
 else if(r.next==='evidence')evidenceStage();
 else if(r.next==='report')reportStage();
 else if(!r.next){body.append(node('p','نتيجة تدريبية محلية: '+r.total+'/100. '+(r.passed?'اجتزت المراجعة المحلية':'لم تجتز المراجعة المحلية')+'. التقرير مُراجع ذاتيًا؛ لا شهادة أو نقاط موثقة.'));if(finalReport){const summary=node('section',null,{id:'final-report','aria-label':'التقرير النهائي'});for(const [key,title] of Object.entries(fields))summary.append(node('h3',title),node('p',finalReport[key]));body.append(summary);}}
}
get('reset').addEventListener('click',()=>{session=createJointMissionSession();finalReport=null;advance();});
window.addEventListener('pagehide',()=>{session=createJointMissionSession();finalReport=null;render();});
render();