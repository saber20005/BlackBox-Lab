// Curated coaching, not a live model. No user input, storage, network, scores or answers.
const entries={
 pwd:['مسار العمل','فكّر في الفرق بين مكانك الحالي وأسماء الملفات.','راجع دلالة المسار المطلق مقارنة بالمسار النسبي.','هل تستطيع وصف موقعك الحالي قبل محاولة فتح ملف؟'],
 ls:['محتويات المجلد','اعرف ما الملفات والمجلدات المتاحة قبل اختيار الخطوة التالية.','قارن الأسماء المعروضة مع المجلد الذي تحتاج الوصول إليه.','هل تحققت من الاسم والمسار بدل افتراض وجود الملف؟'],
 cd:['التنقل بين المجلدات','التنقل يغيّر مجلد العمل الحالي ولا يغيّر محتويات الملفات.','استعمل اسم المجلد الموجود في قائمة المحتويات ثم تحقق من موضعك.','راجع الفرق بين الانتقال إلى مجلد وقراءة ملف.'],
 cat:['قراءة التعليمات','اقرأ ملف التعليمات من مجلد العمل الصحيح.','تحقق أولًا من الاسم الكامل للملف ثم اقرأ محتواه.','هل دوّنت الغرض من الملف قبل الانتقال إلى تحليل السجل؟'],
 grep:['تحليل سجل المصادقة','فرّق بين البحث عن نمط في سجل وبين إثبات وقوع حادثة.','اختر نمطًا موجودًا في وصف المهمة وطبّقه على الملف المحدد.','هل فصلت بين الملاحظة وما تستطيع استنتاجه منها؟'],
 incident:['فهم الحادثة','حدّد الخدمة والحساب والتوقيت والنطاق دون القفز إلى استنتاج.','اكتب فرضية أولية قابلة للاختبار ثم حدّد الدليل الذي تحتاجه.','هل تستطيع فصل ما ورد في وصف الحادثة عن افتراضاتك؟'],
 evidence:['تحليل الأدلة','اربط التوقيت والمصدر ونوع الحدث قبل الحكم على الدليل.','قارن قرينتين مستقلتين وحدّد ما يمكن لكل منهما إثباته.','هل استبعدت التفسيرات البديلة بناء على الأدلة لا على التخمين؟'],
 decision:['قرار الاستجابة','وازن بين احتواء الحادثة وحفظ الأدلة وتقليل أثر الاستجابة.','قارن الإجراءات المتاحة وفق قوة الأدلة ونطاق الحادثة.','هل يمكنك تبرير الإجراء وما الذي ستتحقق منه بعده؟']
};
const contexts=Object.freeze(Object.fromEntries(Object.entries(entries).map(([key,value])=>[key,Object.freeze(value)])));
const intents=Object.freeze({explain:1,hint:2,'review-method':3});
const bySite=Object.freeze({blackbox:Object.freeze(['pwd','ls','cd','cat','grep']),cybertrace:Object.freeze(['incident','evidence','decision'])});
export function getTutorContext(site,step){
 if(typeof site!=='string'||typeof step!=='string'||!Object.hasOwn(bySite,site)||!bySite[site].includes(step))return null;
 return {label:contexts[step][0],context:site==='blackbox'?(step==='grep'?'terminal-log':'terminal-path'):(step==='decision'?'investigation-hypothesis':'investigation-timeline')};
}
export function getTutorHint(site,step,intent){
 if(!getTutorContext(site,step)||typeof intent!=='string'||!Object.hasOwn(intents,intent))return null;
 return contexts[step][intents[intent]];
}
