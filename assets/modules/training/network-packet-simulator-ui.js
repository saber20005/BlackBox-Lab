import {PACKETS,filterPackets,replayPolicy,assessPackets} from './network-packet-simulator.js';
const el=id=>document.getElementById(id);
const root=el('network-simulator');
if(root){
 let rows=PACKETS,selected=new Set(),detail=null;
 const node=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n;};
 const button=(text,action)=>{const n=node('button',text);n.type='button';n.addEventListener('click',action);return n;};
 function render(){
  el('net-status').textContent=rows.length+' من '+PACKETS.length+' حزمة · '+selected.size+' دليلًا';
  el('net-rows').replaceChildren(...rows.map(p=>{
   const item=node('div','');item.className='net-row';
   const label=node('label',''),check=node('input','');check.type='checkbox';check.checked=selected.has(p.id);
   check.addEventListener('change',()=>{if(check.checked)selected.add(p.id);else selected.delete(p.id);el('net-result').textContent='';render();});
   label.append(check,document.createTextNode(' #'+p.id+' · '+p.protocol));
   const inspect=button(p.time+' · '+p.src+' → '+p.dst+' · '+p.info,()=>{detail=p;el('net-detail').textContent=Object.entries(p).map(([k,v])=>k+': '+v).join('\n');});
   inspect.dir='ltr';item.append(label,inspect);return item;
  }));
  el('net-selected').replaceChildren(...PACKETS.filter(p=>selected.has(p.id)).map(p=>button('إزالة #'+p.id,()=>{selected.delete(p.id);el('net-result').textContent='';render();})));
  if(!selected.size)el('net-selected').textContent='لم تحدد حزمًا بعد.';
  el('net-detail').textContent=detail?Object.entries(detail).map(([k,v])=>k+': '+v).join('\n'):'اختر حزمة';
  const policy=replayPolicy(el('net-rule').value);
  el('net-policy').textContent='الحزم المحظورة: '+policy.blocked+' · بايتات TLS إلى الوجهة المشبوهة: '+policy.suspiciousBytes+' · حزم أخرى محظورة: '+policy.legitimateBlocked;
 }
 function reset(){rows=PACKETS;selected=new Set();detail=null;el('net-filter').value='';el('net-rule').value='none';el('net-result').textContent='';render();}
 el('net-start').addEventListener('click',()=>{el('net-workspace').hidden=false;el('net-start').hidden=true;reset();});
 el('net-form').addEventListener('submit',event=>{event.preventDefault();try{rows=filterPackets(el('net-filter').value);detail=null;render();}catch{el('net-status').textContent='مرشح غير صالح؛ مثال protocol=dns';}});
 el('net-all').addEventListener('click',()=>{el('net-filter').value='';rows=PACKETS;detail=null;render();});
 el('net-rule').addEventListener('change',()=>{el('net-result').textContent='';render();});
 el('net-grade').addEventListener('click',()=>{const r=assessPackets([...selected],el('net-rule').value);el('net-result').textContent='نتيجة محلية '+r.score+'/100 · أدلة صحيحة '+r.found+'/'+r.total+' · حزم غير مرتبطة '+r.noise+(r.complete?' · اكتمل التحليل والاحتواء.':' · راجع الأدلة والقاعدة.');});
 el('net-reset').addEventListener('click',reset);
 root.hidden=false;
}
