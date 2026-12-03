// A formative, local-only exercise. These are fictional records, not trusted scores.
export function reviewEvidence(selected, conclusion) {
  const ids = new Set(selected);
  const ready = ids.size > 0 && typeof conclusion === "string" && conclusion.trim().length >= 20;
  if (!ready) return {ready:false};
  return {ready:true, failed:ids.has("failed"), success:ids.has("success"), routine:ids.has("routine")};
}
if (typeof document !== "undefined") {
  const form = document.querySelector("#starter-evidence");
  if (form) {
    const output = document.querySelector("#starter-feedback");
    form.addEventListener("submit", event => {
      event.preventDefault();
      const result = reviewEvidence([...form.querySelectorAll('input[name="evidence"]:checked')].map(input => input.value), form.querySelector("#starter-conclusion").value);
      output.hidden = false;
      if (!result.ready) {
        output.textContent = "حدّد قرينة واحدة على الأقل واكتب استنتاجًا من 20 حرفًا أو أكثر، ثم اطلب المراجعة.";
        return;
      }
      const notes = [
        result.failed ? "صحيح: تكرار فشل الدخول من المصدر نفسه قرينة مهمة." : "راجع محاولات الدخول الفاشلة المتكررة من المصدر نفسه.",
        result.success ? "صحيح: نجاح الدخول اللاحق من المصدر نفسه يزيد الاشتباه." : "ابحث عن تسجيل الدخول الناجح بعد المحاولات الفاشلة.",
        result.routine ? "تحديث النظام المجدول ليس قرينة كافية وحده لربطه بالحادثة." : "أحسنت في فصل تحديث النظام المجدول عن قرائن الدخول.",
        "الاستنتاج المحتمل: نمط دخول يستحق التحقيق، لكنه لا يثبت اختراق الحساب. راجع سجل المصادقة وتحقق من هوية المستخدم قبل اتخاذ إجراء استجابة. قارن ذلك باستنتاجك؛ النص الحر لا يُقيّم تلقائيًا."
      ];
      output.textContent = notes.join("\n");
    });
    form.querySelector('button[type="submit"]').disabled = false;
    form.addEventListener("reset", () => { output.hidden = true; output.textContent = ""; });
    form.addEventListener("input", () => { output.hidden = true; output.textContent = ""; });
  }
}
