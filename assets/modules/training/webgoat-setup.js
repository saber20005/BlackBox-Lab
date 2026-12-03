// Based on the official WebGoat Docker guide. Commands are shown/copied only;
// the site never installs software or connects to the learner's local services.
export const WEBGOAT_RUN_COMMAND = 'docker run --name blackbox-webgoat -d -p 127.0.0.1:8080:8080 -p 127.0.0.1:9090:9090 webgoat/webgoat';
const esc = value => String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
const source = (url, label) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${label} ↗</a>`;

function command(label, value, kind = '') {
  return `<div class="field command-field"${kind ? ` data-webgoat-command="${kind}"` : ''}><span class="command-label">${esc(label)}</span><div class="cmd"><button type="button" class="copy" data-copy="${esc(value)}" aria-label="نسخ: ${esc(label)}">نسخ</button><code dir="ltr">${esc(value)}</code></div></div>`;
}

function platformGuide(kali) {
  const os = kali ? 'kali' : 'windows';
  const docker = value => kali ? 'sudo ' + value : value;
  const install = kali
    ? `<p>افتح طرفية Kali وثبّت حزمة <bdi>docker.io</bdi>، ثم شغّل خدمة Docker. ${source('https://www.kali.org/docs/containers/installing-docker-on-kali/', 'دليل Kali الرسمي')}</p>${command('تحديث قائمة حزم Kali', 'sudo apt update')}${command('تثبيت Docker على Kali', 'sudo apt install -y docker.io')}${command('تشغيل خدمة Docker وتفعيلها', 'sudo systemctl enable docker --now')}`
    : `<p>${source('https://docs.docker.com/desktop/setup/install/windows-install/', 'نزّل وثبّت Docker Desktop من الدليل الرسمي')}. اتّبع متطلبات WSL 2 الموضّحة في المثبّت، ثم افتح Docker Desktop وانتظر جاهزية المحرّك بوضع Linux containers. افتح PowerShell لتنفيذ الأوامر التالية.</p>`;
  return `<details class="optional-panel webgoat-os" data-webgoat-os="${os}" name="webgoat-install-platform"><summary>${kali ? 'التثبيت على Kali Linux' : 'التثبيت على Windows'}</summary>
    <ol class="webgoat-steps">
      <li><h4>ثبّت Docker وشغّله</h4>${install}</li>
      <li><h4>تأكد من جاهزية Docker</h4>${command('عرض إصدار Docker', docker('docker --version'))}${command('التحقق من اتصال Docker بالمحرّك', docker('docker info'))}<p>إذا ظهر خطأ اتصال بالمحرّك، شغّل ${kali ? 'خدمة Docker بالأمر السابق' : 'Docker Desktop'} ثم أعد التحقق.</p></li>
      <li><h4>نزّل WebGoat وشغّله لأول مرة</h4>${command('إنشاء وتشغيل حاوية WebGoat', docker(WEBGOAT_RUN_COMMAND), 'run')}<p>يُنزّل Docker الصورة عند أول تشغيل إذا لم تكن موجودة. أكمل تنزيل الحزم والصورة أثناء تجهيز البيئة، قبل جلسة التدريب المعزولة. قد يحتاج التطبيق بعض الوقت حتى يبدأ؛ وجود الحاوية بحالة Up وحده لا يكفي للتأكد من جاهزية صفحة الدخول.</p><p>الصورة تضم Java وWebWolf؛ لا تحتاج إلى تثبيت Java على الجهاز لهذا المسار.</p></li>
      <li><h4>افتح صفحة التدريب</h4>${command('عنوان WebGoat — افتحه في متصفح الجهاز نفسه', 'http://localhost:8080/WebGoat/')}<p>انتظر ظهور صفحة دخول WebGoat، ثم أنشئ حسابًا تدريبيًا محليًا لبدء الدروس. إذا كان Docker داخل Kali VM، افتح العنوان من متصفح تلك الآلة.</p>${command('عنوان WebWolf للدروس التي تحتاج إليه', 'http://localhost:9090/WebWolf/')}</li>
      <li><h4>راجع الحالة وأوقف التدريب أو استأنفه</h4>${command('عرض حالة الحاوية', docker('docker ps -a --filter name=blackbox-webgoat'))}${command('قراءة آخر رسائل بدء التشغيل', docker('docker logs --tail 50 blackbox-webgoat'))}${command('إيقاف WebGoat بعد التدريب', docker('docker stop blackbox-webgoat'))}${command('تشغيل الحاوية نفسها لاحقًا', docker('docker start blackbox-webgoat'))}<p>إذا ظهر أن الاسم مستخدم بالفعل، استخدم أمر start للحاوية الموجودة بدل تكرار أمر إنشائها. وإذا كان المنفذ 8080 أو 9090 مستخدمًا، راجع البرنامج المحلي الذي يشغله وأوقفه إن لم تعد تحتاج إليه، ثم أعد المحاولة مع إبقاء الربط على 127.0.0.1.</p></li>
    </ol>
  </details>`;
}

export function renderWebGoatSetup(trackId, stageIndex) {
  if (trackId !== 'webgoat' || stageIndex !== 0) return '';
  return `<section class="webgoat-setup" data-webgoat-setup aria-labelledby="webgoatSetupTitle"><h3 id="webgoatSetupTitle">تثبيت WebGoat وتشغيله خطوة بخطوة</h3><p>اختر نظام جهاز التدريب. تنفّذ الأوامر على الحاسوب، وتفتح عناوين localhost من الجهاز نفسه؛ عنوان الهاتف المحلي لا يصل إلى حاوية الحاسوب.</p>${platformGuide(false)}${platformGuide(true)}<p class="context-note">تبقى منافذ التطبيق على الجهاز نفسه بفضل ربطها بـ127.0.0.1. ${source('https://github.com/WebGoat/WebGoat#1-run-using-docker', 'تعليمات WebGoat الرسمية')}</p></section>`;
}
