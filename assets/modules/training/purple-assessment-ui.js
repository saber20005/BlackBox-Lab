import {purpleConfigured,connectPurpleAssessment} from './purple-assessment-client.js';
export function mountPurpleAssessment(getLabId,{configured=purpleConfigured(),connect=connectPurpleAssessment}={}){
 const el=id=>document.getElementById(id);
 const role=el('purple-verified-role'),start=el('purple-verified-start'),cancel=el('purple-verified-cancel'),receipt=el('purple-verified-receipt'),body=el('purple-verified-content'),status=el('purple-verified-status');
 let revision=0,connection=null,session=null,busy=false,timer=null;
 const requested=new URLSearchParams(location.search).getAll('assessment');
 if(requested.length===1&&requested[0]==='defensive')role.value='defensive';
 const say=value=>{status.textContent=value;};
 const stopTimer=()=>{if(timer!==null){clearTimeout(timer);timer=null;}};
 function reset(message){
  revision++;stopTimer();connection?.close();connection=null;session=null;busy=false;
  body.replaceChildren();role.disabled=false;start.disabled=!configured;receipt.disabled=!configured;cancel.hidden=true;
  say(message??(configured?'ابدأ جلسة جديدة بحساب BLACKBOX.':'التقييم الخادمي غير مفعّل بعد. التدريب المحلي متاح.'));
 }
 function failure(error){
  if(error?.message==='sign-in-required')return 'سجّل الدخول إلى BLACKBOX أولًا، ثم أعد فتح المختبر.';
  if(error?.message==='account-changed')return 'تغيّر الحساب. أُلغيت واجهة الجلسة لحماية نتائجك.';
  if(error?.code==='functions/resource-exhausted')return 'وصلت إلى الحد المسموح لبدء الجلسات. حاول لاحقًا.';
  return 'تعذّر تأكيد الطلب من الخادم. لم نعتمد نتيجة محلية. قد يكون الطلب السابق وصل للخادم؛ استرجع أفضل نتيجة محفوظة قبل إعادة المحاولة.';
 }
 function renderSession(epoch){
  const scenario=document.createElement('pre');scenario.dir='auto';scenario.textContent=session.challenge.scenario;
  const form=document.createElement('form');form.className='purple-challenge-card';
  const fields=session.challenge.tasks.map((task,index)=>{
   const label=document.createElement('label');label.htmlFor='purple-verified-answer-'+index;label.textContent=task.prompt;
   const input=document.createElement('input');input.id=label.htmlFor;input.type='text';input.maxLength=160;input.required=true;input.autocomplete='off';input.dir='auto';form.append(label,input);
   return {taskId:task.id,input};
  });
  const send=document.createElement('button');send.type='submit';send.textContent='تسليم نهائي للتقييم';form.append(send);
  form.addEventListener('submit',async event=>{
   event.preventDefault();if(epoch!==revision||busy||!session)return;
   const responses=fields.map(({taskId,input})=>({taskId,answer:input.value.trim()}));
   if(responses.some(r=>!r.answer||r.answer.length>160)){say('أكمل الإجابات الثلاث قبل التسليم.');return;}
   busy=true;stopTimer();send.disabled=true;fields.forEach(f=>{f.input.disabled=true;});
   say('جارٍ إرسال التسليم النهائي إلى الخادم…');
   try{
    const result=await connection.submit(session,responses);
    if(epoch!==revision)return;
    session=null;busy=false;body.replaceChildren();role.disabled=false;start.disabled=false;receipt.disabled=false;cancel.hidden=true;
    // Keep the owner observer alive while a confirmed result is visible.
    say('نتيجة أكدها الخادم: '+result.score+' / 30 · أفضل نتيجة: '+result.bestScore+' / 30. لا XP ولا شهادة.');
   }catch(error){if(epoch===revision)reset(failure(error));}
  });
  body.replaceChildren(scenario,form);cancel.hidden=false;
  timer=setTimeout(()=>{if(epoch===revision&&!busy)reset('انتهت صلاحية الجلسة. ابدأ اختبارًا جديدًا.');},Math.max(0,session.expiresAtMs-Date.now()));
 }
 start.addEventListener('click',async()=>{
  if(!configured||busy||session)return;
  const id=getLabId()+'-'+role.value,epoch=++revision;
  connection?.close();connection=null;
  busy=true;start.disabled=true;receipt.disabled=true;role.disabled=true;cancel.hidden=false;say('جارٍ التحقق من حساب BLACKBOX وبدء الجلسة…');
  try{
   const next=await connect();
   if(epoch!==revision){next.close();return;}
   connection=next;
   next.watchInvalidated(()=>{if(epoch===revision)reset('تغيّر حساب BLACKBOX. أُلغيت الجلسة المعروضة.');});
   if(epoch!==revision)return;
   session=await next.begin(id);
   if(epoch!==revision)return;
   busy=false;say('الجلسة صالحة لمدة 15 دقيقة كحد أقصى. تسليم واحد فقط.');
   renderSession(epoch);
  }catch(error){if(epoch===revision)reset(failure(error));}
 });
 receipt.addEventListener('click',async()=>{
  if(!configured||busy||session)return;
  const id=getLabId()+'-'+role.value,epoch=++revision;
  connection?.close();connection=null;
  busy=true;start.disabled=true;receipt.disabled=true;role.disabled=true;cancel.hidden=false;
  say('جارٍ استرجاع أفضل نتيجة محفوظة من الخادم…');
  try{
   const next=await connect();
   if(epoch!==revision){next.close();return;}
   connection=next;
   next.watchInvalidated(()=>{if(epoch===revision)reset('تغيّر حساب BLACKBOX. أُلغيت النتيجة المعروضة.');});
   if(epoch!==revision)return;
   const saved=await next.receipt(id);
   if(epoch!==revision)return;
   busy=false;start.disabled=false;receipt.disabled=false;role.disabled=false;cancel.hidden=true;
   say(saved?'أفضل نتيجة محفوظة: '+saved.bestScore+' / 30. لا تؤكد نتيجة آخر محاولة؛ لا XP ولا شهادة.':'لا توجد نتيجة محفوظة لهذا التقييم حتى الآن. لا يؤكد ذلك أن طلبًا قيد التنفيذ لم يصل.');
  }catch(error){if(epoch===revision)reset(failure(error));}
 });
 cancel.addEventListener('click',()=>reset('أُلغيت الجلسة في الواجهة. الجلسة على الخادم تنتهي تلقائيًا خلال 15 دقيقة.'));
 role.addEventListener('change',()=>reset());
 window.addEventListener('pagehide',()=>reset());
 reset();
 return {reset:()=>reset()};
}
