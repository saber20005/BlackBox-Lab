// Receives the current state explicitly; no storage, DOM or account access.
export function createTrainingReportMarkdown(state, tracks, {documentedCount, now = new Date()} = {}) {
  const stageKey = (trackId, index) => `${trackId}-${index}`;
  const isDone = (id, index) => Boolean(state.completed[stageKey(id, index)]);
  const allStages = tracks.reduce((sum, track) => sum + track.stages.length, 0);
  const allChecks = tracks.reduce((sum, track) => sum + track.stages.reduce((count, stage) => count + stage.check.length, 0), 0);
  const completedCount = () => tracks.reduce((sum, track) => sum + track.stages.filter((_, index) => isDone(track.id,index)).length, 0);
  const checkedCount = () => Object.values(state.checks).reduce((sum, checks) => sum + checks.length, 0);
  const lines = ['# تقرير التدريب — BLACKBOX', '', `تاريخ إنشاء التقرير: ${now.toISOString()}`, '', `المراحل المكتملة: ${completedCount()} / ${allStages}`, `بنود التحقق المنجزة: ${checkedCount()} / ${allChecks}`, `المراحل الموثّقة: ${documentedCount}`, '', '## حالة البيئة — إدخال يدوي', ''];
  for (const [key, label] of [['kali', 'Kali Linux'], ['windows', 'Windows Host'], ['target', 'الآلة الهدف'], ['network', 'شبكة المختبر']]) lines.push(`- ${label}: ${state.devices[key]}`);
  for (const track of tracks) {
    lines.push('', `## ${track.name}`, '', track.sub);
    track.stages.forEach((stage, index) => {
      const key = stageKey(track.id, index);
      lines.push('', `### ${index + 1}. ${stage.name}`, '', `الحالة: ${isDone(track.id, index) ? 'مكتملة' : 'لم تؤكّد بعد'}`);
      if (state.completed[key]) lines.push(`تاريخ الإنجاز: ${state.completed[key]}`);
      if (state.stageUpdatedAt[key]) lines.push(`آخر تعديل: ${state.stageUpdatedAt[key]}`);
      lines.push('', stage.goal, '', 'قائمة التحقق:');
      stage.check.forEach((label, item) => lines.push(`- [${state.checks[key]?.includes(item) ? 'x' : ' '}] ${label}`));
      if (state.results[key]) lines.push('', '#### النتائج والأدلة', '', state.results[key]);
      if (state.notes[key]) lines.push('', '#### الملاحظات وخطوات المتابعة', '', state.notes[key]);
    });
  }
  return `${lines.join('\n')}\n`;
}
