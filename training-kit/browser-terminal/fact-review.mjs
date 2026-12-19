// Local educational fact checks. No grade, text classifier, network or persistence.
export function normalizeFact(value) {
  return typeof value === "string" ? value.trim().replace(/[٠-٩۰-۹]/g,c=>"٠١٢٣٤٥٦٧٨٩".includes(c)?String("٠١٢٣٤٥٦٧٨٩".indexOf(c)):String("۰۱۲۳۴۵۶۷۸۹".indexOf(c))).toLowerCase() : "";
}
export function reviewFacts(fields,answers) {
  if(!fields.every(f=>normalizeFact(answers?.[f.key])&&normalizeFact(answers[f.key]).length<=40))return null;
  const comparable=(key,value)=>{
    const text=normalizeFact(value);
    if(key==="count"&&/^\d{1,4}$/.test(text))return String(Number(text));
    if(key==="time"&&/^\d:\d{2}$/.test(text))return "0"+text;
    return text;
  };
  return fields.map(f=>({label:f.label,match:comparable(f.key,answers[f.key])===comparable(f.key,f.expected),expected:f.expected}));
}
export function formatFactReview(items) {
  return items.map(item=>item.label+": "+(item.match?"مطابق للسجل":"راجع السجل؛ القيمة المرجعية "+item.expected)).join("\n")+"\nهذا فحص للحقائق المكتوبة فقط، وليس تقييمًا للاستنتاج أو درجة معتمدة.";
}
export const authenticationFacts=[{"key":"count","label":"عدد المحاولات الفاشلة","expected":"2"},{"key":"time","label":"وقت الدخول الناجح","expected":"09:03"}];
