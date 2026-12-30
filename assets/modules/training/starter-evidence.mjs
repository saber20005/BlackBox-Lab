// A formative, local-only exercise. These are fictional records, not trusted scores.
export function reviewEvidence(selected, conclusion) {
  const ids = new Set(selected);
  const ready = ids.size > 0 && typeof conclusion === "string" && conclusion.trim().length >= 20;
  if (!ready) return {ready:false};
  return {ready:true, failed:ids.has("failed"), success:ids.has("success"), routine:ids.has("routine")};
}

function mountEvidenceSteps() {
  const steps = [...document.querySelectorAll('[data-evidence-step]')];
  const rows = [...document.querySelectorAll('[data-evidence-row]')];
  const controls = document.querySelector('[data-evidence-controls]');
  const counter = controls.querySelector('[data-evidence-counter]');
  const range = controls.querySelector('[data-evidence-range]');
  const question = controls.querySelector('[data-evidence-question]');
  const previous = controls.querySelector('[data-evidence-prev]');
  const next = controls.querySelector('[data-evidence-next]');
  let step = 0;

  function show(index) {
    step = Math.max(0, Math.min(steps.length - 1, index));
    steps.forEach((event, i) => { event.hidden = i !== step; });
    const current = steps[step];
    const times = [];
    for (const row of rows) {
      const active = row.dataset.evidenceRow === current.dataset.evidenceStep;
      if (active) times.push(row.textContent.slice(0, 5));
      row.toggleAttribute('data-evidence-active', active);
    }
    range.textContent = times.length > 1 ? `${times.at(0)}–${times.at(-1)}` : times[0];
    counter.textContent = `المشهد ${step + 1} من ${steps.length} · موضع القراءة:`;
    question.textContent = ` · ${current.querySelector('p').textContent}`;
    previous.setAttribute('aria-disabled', String(step === 0));
    next.setAttribute('aria-disabled', String(step === steps.length - 1));
  }

  previous.addEventListener('click', () => { if (step > 0) show(step - 1); });
  next.addEventListener('click', () => { if (step < steps.length - 1) show(step + 1); });
  controls.querySelector('[data-evidence-restart]').addEventListener('click', () => show(0));
  show(0);
  controls.hidden = false;
}

function mountCaseComparison(form) {
  const output = form.querySelector('#comparison-feedback');
  form.addEventListener('submit', event => {
    event.preventDefault();
    const answers = new FormData(form);
    const priorityFeedback = answers.get('priority') === 'case-b'
      ? 'اختيار الحالة ب مناسب.'
      : 'أعطِ الحالة ب أولوية المراجعة.';
    const reasonFeedback = answers.get('reason') === 'verification'
      ? 'القرينة هي غياب التأكيد المستقل للجلسة في الحالة ب.'
      : 'التوقيت والجهاز الجديد مشتركان بين الحالتين. راجع الفرق في ما أكّده فريق الدعم.';
    output.textContent = [
      priorityFeedback,
      reasonFeedback,
      'في الحالة أ طابق الدعم تذكرة الجهاز وأكّد الموظف الجلسة. في الحالة ب تواصل مع صاحب الحساب عبر قناة موثوقة وتحقق من الجهاز قبل الحكم على الجلسة.'
    ].join('\n');
  });
  const clearFeedback = () => { output.textContent = ''; };
  form.addEventListener('input', clearFeedback);
  form.addEventListener('reset', clearFeedback);
  form.hidden = false;
}

if (typeof document !== "undefined") {
  const comparison = document.querySelector('#case-comparison');
  if (comparison) mountCaseComparison(comparison);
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
