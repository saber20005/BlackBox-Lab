// A formative, local-only exercise. These are fictional records, not trusted scores.
export function reviewEvidence(selected, conclusion) {
  const ids = new Set(selected);
  const ready = ids.size > 0 && typeof conclusion === "string" && conclusion.trim().length >= 20;
  if (!ready) return {ready:false};
  return {ready:true, failed:ids.has("failed"), success:ids.has("success"), routine:ids.has("routine")};
}

function mountEvidenceSteps() {
  const steps = [...document.querySelectorAll('[data-evidence-step]')];
  const controls = document.querySelector('[data-evidence-controls]');
  const fullLog = document.querySelector('[data-evidence-full]');
  const counter = controls.querySelector('[data-evidence-counter]');
  const previous = controls.querySelector('[data-evidence-prev]');
  const next = controls.querySelector('[data-evidence-next]');
  let step = 0;

  function show(index) {
    step = Math.max(0, Math.min(steps.length - 1, index));
    steps.forEach((event, i) => { event.hidden = i !== step; });
    const heading = steps[step].querySelector('h3');
    counter.textContent = `المشهد ${step + 1} من ${steps.length} · ${heading.textContent}`;
    previous.setAttribute('aria-disabled', String(step === 0));
    next.setAttribute('aria-disabled', String(step === steps.length - 1));
  }

  previous.addEventListener('click', () => { if (step > 0) show(step - 1); });
  next.addEventListener('click', () => { if (step < steps.length - 1) show(step + 1); });
  controls.querySelector('[data-evidence-restart]').addEventListener('click', () => show(0));
  fullLog.querySelector('code').textContent = steps.map(event => event.querySelector('code').textContent).join('\n');
  show(0);
  controls.hidden = false;
  fullLog.hidden = false;
}

if (typeof document !== "undefined") {
  const form = document.querySelector("#starter-evidence");
  if (form) {
    mountEvidenceSteps();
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
