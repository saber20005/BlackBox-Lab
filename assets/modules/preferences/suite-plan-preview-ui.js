import {planQuote,PRO_ANNUAL_SAVING} from './suite-plan-preview.js';
const picker=document.getElementById('suite-plan-period');
if(picker){
 const render=()=>{
  const period=picker.querySelector('input:checked')?.value||'monthly';
  for(const plan of ['pro','elite']){
   const quote=planQuote(plan,period),out=document.getElementById('suite-'+plan+'-price');
   out.textContent=quote===null?'السعر السنوي غير محدد':'سعر مقترح: '+quote+(period==='annual'?' سنويًا':' شهريًا');
  }
 };
 document.getElementById('suite-plan-saving').textContent=String(PRO_ANNUAL_SAVING);
 picker.addEventListener('change',render);render();picker.hidden=false;
}
