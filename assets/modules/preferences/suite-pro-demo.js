// A local UI rehearsal, not an account, payment or entitlement service.
export const demoInitial=()=>({step:'choose',period:null,cancelAtEnd:false});
export function demoTransition(state,action){
 if(action?.type==='reset')return demoInitial();
 if(state.step==='choose'&&action?.type==='review'&&['monthly','annual'].includes(action.period))return {step:'review',period:action.period,cancelAtEnd:false};
 if(state.step==='review'&&action?.type==='confirm')return {...state,step:'manage'};
 if(state.step==='review'&&action?.type==='back')return demoInitial();
 if(state.step==='manage'&&action?.type==='toggle-cancel')return {...state,cancelAtEnd:!state.cancelAtEnd};
 return state;
}
const root=typeof document==='undefined'?null:document.getElementById('suite-demo');
if(root){
 let state=demoInitial();
 const el=id=>document.getElementById(id);
 const panels=[...root.querySelectorAll('[data-demo-step]')];
 function render(focus=false){
  for(const p of panels)p.hidden=p.dataset.demoStep!==state.step;
  el('demo-period-label').textContent=state.period==='annual'?'سنوي (افتراضي)':'شهري (افتراضي)';
  el('demo-manage-period').textContent=el('demo-period-label').textContent;
  el('demo-renewal').textContent=state.cancelAtEnd?'إلغاء افتراضي عند نهاية الفترة':'تجديد افتراضي';
  el('demo-cancel').textContent=state.cancelAtEnd?'التراجع عن الإلغاء الافتراضي':'محاكاة إلغاء التجديد';
  if(state.step==='choose')el('demo-period-monthly').checked=true;
  if(focus)panels.find(p=>!p.hidden)?.querySelector('h3')?.focus();
 }
 function dispatch(action){state=demoTransition(state,action);render(action.type!=='toggle-cancel');}
 root.addEventListener('click',event=>{
  const button=event.target.closest('button[data-demo-action]');
  if(!button||!root.contains(button))return;
  dispatch({type:button.dataset.demoAction,period:root.querySelector('input[name="demo-period"]:checked')?.value});
 });
 window.addEventListener('pagehide',()=>{state=demoInitial();render();});
 render();root.hidden=false;
}
