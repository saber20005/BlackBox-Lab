// Guidance only: existing stage prerequisites and completion remain authoritative.
export const CURRICULUM=Object.freeze([
 Object.freeze({id:'beginner',title:'مبتدئ — الأساسيات',goal:'فهم حدود المختبر والسجلات والشبكات قبل استخدام أدوات الاختبار.',tracks:Object.freeze(['logs','recon','network'])}),
 Object.freeze({id:'intermediate',title:'متوسط — التطبيق',goal:'تحليل الخدمات والطلبات وأدلة التحقق داخل بيئة مصرح بها.',tracks:Object.freeze(['nmap','headers','email','proxy','webgoat'])}),
 Object.freeze({id:'advanced',title:'متقدم — الربط والتحقق',goal:'تطبيق التحقق من سلامة الأدلة واستخدام إطار اختبار ضمن المختبر.',tracks:Object.freeze(['integrity','metasploit'])})
]);
export function curriculumGroups(tracks){
 const known=new Map(tracks.map(track=>[track.id,track]));
 return CURRICULUM.map(group=>({...group,items:group.tracks.map(id=>known.get(id)).filter(Boolean)}));
}
