/* Preview-only guided spotlight over the existing BLACKBOX workspace.
 * Enabled only by ?spotlight-preview=1. No storage, Firebase, XP, shell, or training writes. */
(() => {
  "use strict";
  let url;
  try { url=new URL(performance.getEntriesByType("navigation")[0]?.name||location.href); }
  catch { url=new URL(location.href); }
  if(url.searchParams.get("spotlight-preview")!=="1")return;
  const query=selector=>document.querySelector(selector);
  const compact=()=>matchMedia("(max-width: 700px)").matches;
  const desktop=[
    {selector:'.sidebar [data-view="tracks"]',title:"افتح المسارات",text:"اضغط «المسارات» لاختيار تدريبك."},
    {selector:'.sidebar [data-view="progress"]',title:"راجع تقدّمك",text:"افتح «تقدّمي» لمراجعة الإنجازات."},
    {selector:"#workspace-tools > summary",title:"أدوات ومساعدة",text:"افتح القائمة للوصول إلى التقارير ودليل التدريب."}
  ];
  const mobile=[
    {selector:'#nav [data-view="tracks"]',title:"افتح المسارات",text:"اضغط «التدريب» في الشريط السفلي."},
    {selector:'#nav [data-view="progress"]',title:"راجع تقدّمك",text:"افتح «تقدّمي» لمراجعة الإنجازات."},
    {selector:"#workspace-tools > summary",title:"أدوات ومساعدة",text:"افتح القائمة للوصول إلى التقارير ودليل التدريب."}
  ];
  let steps=[],index=0,active=false,target=null,lastFocus=null,frame=0,panelFrame=0,advanceTimer=0,watcher=null;
  const host=document.createElement("div");
  host.className="bb-sp-preview";host.hidden=true;
  host.innerHTML='<div class="bb-sp-hole" aria-hidden="true"></div>'+
    '<div class="bb-sp-beam" aria-hidden="true"></div>'+
    '<div class="bb-sp-lamp" aria-hidden="true"><span class="bb-sp-lamp-grip"></span><span class="bb-sp-lamp-head"></span></div>'+
    '<section class="bb-sp-panel" role="dialog" aria-modal="false" aria-labelledby="bb-sp-title" dir="rtl">'+
    '<div class="bb-sp-meta"><span>◈ BLACKBOX / INTERACTIVE GUIDE</span><span class="bb-sp-count" dir="ltr">01 / 03</span></div>'+
    '<div class="bb-sp-meter"><i></i></div><h2 id="bb-sp-title"></h2><p class="bb-sp-desc"></p>'+
    '<p class="bb-sp-hint" role="status">اضغط العنصر المضيء للمتابعة، أو اختر التخطي.</p>'+
    '<div class="bb-sp-actions"><button type="button" class="bb-sp-skip">تخطي الجولة</button>'+
    '<button type="button" class="bb-sp-restart">من البداية</button><button type="button" class="bb-sp-focus" hidden>انتقل إلى العنصر</button><button type="button" class="bb-sp-retry" hidden>إعادة البحث</button><button type="button" class="bb-sp-next" hidden>إنهاء الجولة</button></div>'+
    '<small>جولة تجريبية • لا تغيّر إنجازاتك</small></section>';
  const hole=host.querySelector(".bb-sp-hole"),panel=host.querySelector(".bb-sp-panel");
  const beam=host.querySelector(".bb-sp-beam"),lamp=host.querySelector(".bb-sp-lamp");
  const meter=host.querySelector(".bb-sp-meter i"),counter=host.querySelector(".bb-sp-count");
  const nextButton=host.querySelector(".bb-sp-next"),hint=host.querySelector(".bb-sp-hint"),skipButton=host.querySelector(".bb-sp-skip");
  const focusButton=host.querySelector(".bb-sp-focus"),retryButton=host.querySelector(".bb-sp-retry"),restartButton=host.querySelector(".bb-sp-restart");
  const replay=document.createElement("button");
  replay.type="button";replay.className="bb-sp-replay";replay.textContent="◈ إعادة الجولة الضوئية";
  replay.setAttribute("aria-label","إعادة تجربة الكشاف الضوئي");
  document.body.append(host,replay);
  function visible(el){
    if(!el||!el.isConnected)return false;
    const rect=el.getBoundingClientRect(),style=getComputedStyle(el);
    return rect.width>0&&rect.height>0&&style.display!=="none"&&style.visibility!=="hidden";
  }
  function position(){
    if(!active)return;
    if(index>=steps.length)return;
    delete panel.dataset.finished;skipButton.hidden=false;restartButton.hidden=true;
    const item=steps[index],node=query(item.selector);
    if(!visible(node)){
      target=null;hole.style.opacity="0";lamp.hidden=true;beam.hidden=true;
      panel.querySelector("#bb-sp-title").textContent=item.title;
      panel.querySelector(".bb-sp-desc").textContent=item.text;
      counter.textContent=String(index+1).padStart(2,"0")+" / "+String(steps.length).padStart(2,"0");
      meter.style.width=((index+1)/steps.length*100)+"%";
      hint.hidden=false;hint.textContent="العنصر غير ظاهر الآن. أعد البحث أو ابدأ الجولة من جديد.";
      focusButton.hidden=true;retryButton.hidden=false;nextButton.hidden=true;restartButton.hidden=false;
      Object.assign(panel.style,{visibility:"visible",left:Math.max(12,(innerWidth-panel.offsetWidth)/2)+"px",top:Math.max(12,(innerHeight-panel.offsetHeight)/2)+"px"});
      return;
    }
    hole.style.opacity="1";
    target=node;
    const first=node.getBoundingClientRect();
    if(first.bottom<=0||first.top>=innerHeight)node.scrollIntoView({block:"center",behavior:"instant"});
    const r=node.getBoundingClientRect(),pad=7;
    Object.assign(hole.style,{left:Math.max(3,r.left-pad)+"px",top:Math.max(3,r.top-pad)+"px",
      width:Math.min(innerWidth-6,r.width+pad*2)+"px",height:Math.min(innerHeight-6,r.height+pad*2)+"px"});
    // The video uses a visible rotating light fixture and a triangular cone.
    // Project a soft, non-interactive beam towards the real highlighted control.
    const tx=r.left+r.width/2,ty=r.top+r.height/2;
    const originX=r.left>=innerWidth-r.right?Math.max(54,r.left-106):Math.min(innerWidth-54,r.right+106);
    const originY=Math.max(58,Math.min(innerHeight-58,ty+(ty>innerHeight/2?-112:112)));
    const angle=Math.atan2(ty-originY,tx-originX),deg=angle*180/Math.PI;
    const startX=originX+Math.cos(angle)*29,startY=originY+Math.sin(angle)*29;
    const distance=Math.max(26,Math.hypot(tx-startX,ty-startY));
    const coneHeight=Math.min(205,Math.max(84,r.width*.85+72));
    Object.assign(lamp.style,{left:originX+"px",top:originY+"px",
      transform:"translate(-50%,-50%) rotate("+deg+"deg)"});
    Object.assign(beam.style,{left:startX+"px",top:startY+"px",
      width:distance+"px",height:coneHeight+"px",
      transform:"translateY(-50%) rotate("+deg+"deg)"});
    lamp.hidden=false;beam.hidden=false;
    panel.querySelector("#bb-sp-title").textContent=item.title;
    panel.querySelector(".bb-sp-desc").textContent=item.text;
    counter.textContent=String(index+1).padStart(2,"0")+" / "+String(steps.length).padStart(2,"0");
    meter.style.width=((index+1)/steps.length*100)+"%";hint.hidden=true;nextButton.hidden=true;
    hint.textContent="اضغط العنصر المضيء للمتابعة.";
    focusButton.hidden=false;retryButton.hidden=true;
    if(!panel.style.left)panel.style.visibility="hidden";
    cancelAnimationFrame(panelFrame);
    const placedIndex=index;
    panelFrame=requestAnimationFrame(()=>{
      if(!active||index!==placedIndex||target!==node)return;
      const w=panel.getBoundingClientRect().width,h=panel.getBoundingClientRect().height;
      const clamp=(v,max)=>Math.max(12,Math.min(Math.max(12,max),v));
      const candidates=innerWidth<720
        ? [[(innerWidth-w)/2,r.top-h-16],[(innerWidth-w)/2,r.bottom+16],[r.left-w-16,r.top],[r.right+16,r.top]]
        : [[r.left-w-24,r.top+r.height/2-h/2],[r.right+24,r.top+r.height/2-h/2],[r.left,r.top-h-16],[r.left,r.bottom+16]];
      const area=([x,y])=>Math.max(0,Math.min(x+w,r.right+pad)-Math.max(x,r.left-pad))*Math.max(0,Math.min(y+h,r.bottom+pad)-Math.max(y,r.top-pad));
      if(innerWidth<720)candidates.push([(innerWidth-w)/2,12],[(innerWidth-w)/2,innerHeight-h-12]);
      const lampOverlap=([x,y])=>Math.max(0,Math.min(x+w,originX+36)-Math.max(x,originX-36))*Math.max(0,Math.min(y+h,originY+36)-Math.max(y,originY-36));
      const score=point=>area(point)*100+lampOverlap(point);
      const [x,y]=candidates.map(([x,y])=>[clamp(x,innerWidth-w-12),clamp(y,innerHeight-h-12)]).sort((a,b)=>score(a)-score(b))[0];
      Object.assign(panel.style,{left:x+"px",top:y+"px",visibility:"visible"});
    });
  }
  function complete(){
    if(!active)return;
    index=steps.length;target=null;hole.style.opacity="0";lamp.hidden=true;beam.hidden=true;
    panel.dataset.finished="true";skipButton.hidden=true;restartButton.hidden=false;
    const tools=query("#workspace-tools");if(tools?.open)tools.open=false;
    panel.querySelector("#bb-sp-title").textContent="عرفت طريقك داخل BLACKBOX";
    panel.querySelector(".bb-sp-desc").textContent="أصبحت تعرف المسارات والتقدم وأدوات المساعدة. تابع تدريبك.";
    counter.textContent="تمت الجولة";meter.style.width="100%";
    hint.hidden=true;nextButton.hidden=false;focusButton.hidden=true;retryButton.hidden=true;
    Object.assign(panel.style,{visibility:"visible",left:Math.max(12,(innerWidth-panel.offsetWidth)/2)+"px",
      top:Math.max(12,(innerHeight-panel.offsetHeight)/2)+"px"});
    nextButton.focus({preventScroll:true});
  }
  function onClick(event){
    if(!active||panel.contains(event.target))return;
    if(target&&(event.target===target||target.contains(event.target))){
      if(!advanceTimer){const at=index;advanceTimer=setTimeout(()=>{advanceTimer=0;if(!active||index!==at)return;index++;if(index>=steps.length)complete();else position();},70);}
      return;
    }
    event.preventDefault();event.stopImmediatePropagation();
    if(target){hint.hidden=false;hint.textContent="اضغط داخل الإطار المضيء لتكمل الجولة.";onResize();}
  }
  function onKey(e){if(e.key==="Escape"){e.preventDefault();e.stopPropagation();stop();}}
  function onResize(){if(frame)cancelAnimationFrame(frame);frame=requestAnimationFrame(position);}
  function stop(){
    if(!active)return;
    active=false;host.hidden=true;replay.hidden=false;target=null;
    document.removeEventListener("click",onClick,true);document.removeEventListener("keydown",onKey,true);
    removeEventListener("resize",onResize);removeEventListener("scroll",onResize,true);
    if(frame)cancelAnimationFrame(frame);cancelAnimationFrame(panelFrame);clearTimeout(advanceTimer);advanceTimer=0;watcher?.disconnect();watcher=null;
    const restore=lastFocus;lastFocus=null;
    if(restore?.isConnected&&restore!==document.body&&visible(restore))restore.focus({preventScroll:true});
    else replay.focus({preventScroll:true});
  }
  function start(){
    if(document.querySelector("dialog[open]"))return;
    stop();steps=compact()?mobile:desktop;index=0;target=null;lastFocus=document.activeElement;
    active=true;hole.style.opacity="1";host.hidden=false;replay.hidden=true;lamp.hidden=false;beam.hidden=false;
    document.addEventListener("click",onClick,true);document.addEventListener("keydown",onKey,true);
    addEventListener("resize",onResize);addEventListener("scroll",onResize,true);
    watcher=new MutationObserver(onResize);const app=query(".app");if(app)watcher.observe(app,{childList:true,subtree:true,attributes:true,attributeFilter:["hidden","open"]});
    position();panel.querySelector(".bb-sp-skip").focus({preventScroll:true});
  }
  replay.addEventListener("click",start);panel.querySelector(".bb-sp-skip").addEventListener("click",stop);
  restartButton.addEventListener("click",()=>{clearTimeout(advanceTimer);advanceTimer=0;index=0;position();});
  retryButton.addEventListener("click",position);
  focusButton.addEventListener("click",()=>{if(visible(target))target.focus({preventScroll:true});});
  nextButton.addEventListener("click",stop);addEventListener("pagehide",stop);
  addEventListener("load",()=>{if(!document.querySelector("dialog[open]"))requestAnimationFrame(start);},{once:true});
})();