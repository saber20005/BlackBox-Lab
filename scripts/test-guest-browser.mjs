import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, sep, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tracks } from '../data.js';
import { STORAGE_KEY } from '../progress.js';
import { WEBGOAT_RUN_COMMAND } from '../assets/modules/training/webgoat-setup.js';

const { chromium } = await import(process.env.BLACKBOX_PLAYWRIGHT_MODULE || 'playwright');
const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const artifactDirectory = process.env.BLACKBOX_BROWSER_ARTIFACTS || '/tmp/blackbox-browser-artifacts';
const stageCount = tracks.reduce((count, track) => count + track.stages.length, 0);
const testConfig = `export const accountConfig = Object.freeze(${JSON.stringify({
  enabled: false, linkedSkillsEnabled: true, providers: { email: false, google: false },
  grading: { enabled: false, appCheckSiteKey: '' }, firebase: {}, emulators: null,
})});`;
const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.zip': 'application/zip', '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8', '.eml': 'message/rfc822',
};
const localRequests = [];
const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://127.0.0.1');
    const pathname = decodeURIComponent(url.pathname);
    localRequests.push({ method: request.method, pathname });
    if (!['GET', 'HEAD'].includes(request.method)) {
      response.writeHead(405); response.end(); return;
    }
    if (pathname.includes('\0') || pathname.includes('\\') || pathname.split('/').some(part => part.startsWith('.'))) {
      response.writeHead(403); response.end(); return;
    }
    const path = resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (!path.startsWith(root + sep)) { response.writeHead(403); response.end(); return; }
    let body;
    let contentType = mime[extname(path)] || 'application/octet-stream';
    if (pathname === '/account-config.js') body = Buffer.from(testConfig);
    else if (pathname.startsWith('/_vercel/insights/')) {
      body = Buffer.from('// Analytics intentionally disabled in the local guest test.');
      contentType = mime['.js'];
    } else {
      body = await readFile(path);
      if (extname(path) === '.html') {
        // Preserve application markup/scripts while omitting third-party font hints.
        body = Buffer.from(body.toString('utf8').replace(/<link\b(?=[^>]*\brel=["'](?:preconnect|dns-prefetch|stylesheet)["'])(?=[^>]*\bhref=["']https?:\/\/)[^>]*>/g, ''));
      }
    }
    response.writeHead(200, { 'Content-Type': contentType, 'Content-Length': body.length, 'Cache-Control': 'no-store' });
    response.end(request.method === 'HEAD' ? undefined : body);
  } catch {
    response.writeHead(404); response.end();
  }
});
await new Promise((yes, no) => { server.once('error', no); server.listen(0, '127.0.0.1', yes); });
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({
  executablePath: process.env.BLACKBOX_CHROMIUM_PATH || undefined,
  headless: true, args: ['--no-sandbox'],
}).catch(async error => { await new Promise(yes => server.close(yes)); throw error; });
const report = { mode: 'local-disabled-account-guest-regression', viewports: [], blockedExternalHosts: [] };
let activePage;
let deadline;

async function settleUI(page) {
  await page.evaluate(() => new Promise(yes => requestAnimationFrame(() => requestAnimationFrame(yes))));
}
async function navigate(page, path) {
  await page.goto(origin + path, { waitUntil: 'domcontentloaded' });
}
async function disclosure(page, selector, open = true, keyboard = false) {
  const panel = page.locator(selector).first();
  await panel.waitFor({ state: 'visible' });
  if (await panel.evaluate(element => element.open) !== open) {
    const summary = panel.locator(':scope > summary');
    if (keyboard) { await summary.focus(); await summary.press('Space'); }
    else await summary.click();
  }
  assert.equal(await panel.evaluate(element => element.open), open, `${selector} follows its native disclosure state`);
}
async function openTools(page) { await disclosure(page, '#workspace-tools'); }
async function openView(page, view) {
  const group = ['plan', 'journal', 'skills'].includes(view) ? 'progress'
    : ['backups', 'troubleshoot'].includes(view) ? 'account' : view;
  await page.locator(`#nav [data-view="${group}"]`).click();
  if (group !== view) await page.locator(`.context-nav [data-nav="${view}"]`).click();
  await page.locator('#content h1').first().waitFor({ state: 'visible' });
  assert.equal(await page.locator('#nav [aria-current="page"]').getAttribute('data-view'), group, 'secondary views keep their primary group active');
}
async function assertPrimaryNavigation(page) {
  assert.deepEqual(await page.locator('#nav [data-view]').evaluateAll(nodes => nodes.filter(node => node.getClientRects().length).map(node => node.dataset.view)),
    ['home', 'tracks', 'progress', 'account'], 'the primary navigation has four reachable items');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'primary navigation fits the viewport');
}
async function assertCompactHome(page) {
  const home = page.locator('[data-training-home]');
  await home.waitFor({ state: 'visible' });
  const sections = home.locator(':scope > section:not(.hero)');
  assert.equal(await sections.count(), 4, 'training home presents resume, discovery, compact progress and one next-session suggestion');
  assert.equal(await sections.nth(0).evaluate(node => node.classList.contains('resume-card')), true, 'resume action comes first');
  assert.equal(await sections.nth(1).evaluate(node => node.classList.contains('home-track-discovery')), true, 'discovery follows resume');
  assert.equal(await sections.nth(3).evaluate(node => node.classList.contains('plan-teaser')), true, 'one next-session suggestion remains last');
  assert.equal(await home.locator('.home-track-discovery a[href="./labs.html"]').isVisible(),true,'training library directly reachable without extra dashboard panels');
  assert.equal(await home.locator('.bb-home-destinations').locator('button,a').count(),3,'three explicit learning destinations');
  assert.equal(await home.locator('.bb-home-progress-links a[href="./certificates.html"]').isVisible(),true,'certificates remain reachable from real progress');
  assert.equal(await home.locator('.home-track-group').count(), 2);
  assert.equal(await home.locator('.home-track-discovery [data-track]').count(), tracks.length);
  assert.equal(await home.locator('.home-track-discovery').evaluate(node => node.scrollWidth <= node.clientWidth + 1), true, 'discovery fits viewport');
  assert.equal(await home.locator('.path, #defenseIntroTitle, #partnerTitle').count(), 0, 'the complete catalogue and promotional blocks belong outside training home');
  assert.equal(await page.locator('#bb-whats-new-open').isVisible(), false, 'feature announcements stay inside closed tools');
  const resume = await home.locator('.resume-button').boundingBox();
  assert(resume && resume.y >= 0 && resume.y + resume.height <= page.viewportSize().height, 'the main training action is visible without scrolling past announcements');
  if (page.viewportSize().width <= 700) assert.equal(await home.locator('.resume-button').evaluate(node => {const r=node.getBoundingClientRect();return node.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));}),true,'the persistent phone bar leaves the main training action reachable');
}
async function guidedAuthenticationLog() {
  for (const width of [320, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 760 }, reducedMotion: 'reduce' });
    try {
      await context.route('**/*', route => new URL(route.request().url()).origin === origin
        ? route.continue() : route.abort('blockedbyclient'));
      const page = await context.newPage();
      await navigate(page, '/beginner-journey.html');
      const counter = page.locator('[data-evidence-counter]');
      await counter.waitFor();
      const log = page.locator('.journey-log');
      const highlighted = log.locator('[data-evidence-active]');
      const range = page.locator('[data-evidence-range][dir=ltr]');
      const highlightedTimes = () => highlighted.evaluateAll(rows => rows.map(row => row.textContent.slice(0, 5)));
      assert.equal(await log.locator('[data-evidence-row]:visible').count(), 5);
      assert.deepEqual(await highlightedTimes(), ['09:01', '09:02', '09:03']);
      assert.equal(await range.innerText(), '09:01–09:03');
      const next = page.getByRole('button', { name: 'التالي', exact: true });
      await next.press('Enter');
      assert.equal(await next.evaluate(node => node === document.activeElement), true);
      assert.match(await counter.innerText(), /2 من 3/);
      assert.equal(await range.innerText(), '09:04');
      assert.deepEqual(await highlightedTimes(), ['09:04']);
      assert.match(await page.locator('[data-evidence-question]').textContent(), /ما الذي تغيّر/);
      await next.press('Space');
      assert.deepEqual(await highlightedTimes(), ['09:05']);
      await page.getByRole('button', { name: 'السابق', exact: true }).press('Enter');
      assert.deepEqual(await highlightedTimes(), ['09:04']);
      await page.getByRole('button', { name: 'أعد القراءة', exact: true }).click();
      assert.deepEqual(await highlightedTimes(), ['09:01', '09:02', '09:03']);
      assert.equal(await log.evaluate(node => node.scrollWidth <= node.clientWidth), true);

      const handoff = page.getByRole('link', { name: /افتح قضية/ });
      assert.equal(await handoff.isVisible(), true, 'the comparison is optional');
      const storage = () => page.evaluate(() => [JSON.stringify(localStorage), JSON.stringify(sessionStorage)]);
      const originalStorage = await storage();
      const comparison = page.locator('.journey-comparison');
      await comparison.locator('summary').press('Enter');
      const form = comparison.locator('form');
      const feedback = form.getByRole('status');
      const review = form.getByRole('button', { name: 'راجع قراري' });
      await review.press('Enter');
      assert.equal(await feedback.textContent(), '', 'both answers are required');
      await form.getByRole('radio', { name: 'الحالة أ', exact: true }).press('Space');
      await form.getByRole('radio', { name: 'توقيت تسجيل الدخول' }).press('Space');
      await review.press('Enter');
      assert.match(await feedback.innerText(), /أعطِ الحالة ب.*التوقيت والجهاز الجديد/s);
      await form.getByRole('radio', { name: 'الحالة ب', exact: true }).check();
      assert.equal(await feedback.textContent(), '');
      await form.getByRole('radio', { name: 'غياب التأكيد المستقل للجلسة' }).check();
      await review.click();
      assert.match(await feedback.innerText(), /اختيار الحالة ب مناسب.*غياب التأكيد المستقل.*قناة موثوقة/s);
      assert.equal(await comparison.evaluate(node => node.scrollWidth <= node.clientWidth), true);
      await form.getByRole('button', { name: 'امسح اختياراتي' }).click();
      assert.equal(await form.locator('input:checked').count(), 0);
      assert.equal(await feedback.textContent(), '');
      assert.deepEqual(await storage(), originalStorage);
    } finally { await context.close(); }
  }
  const fallback = await browser.newContext({ viewport: { width: 320, height: 760 }, javaScriptEnabled: false });
  try {
    const page = await fallback.newPage();
    await navigate(page, '/beginner-journey.html');
    assert.equal(await page.locator('[data-evidence-step]:visible').count(), 3);
    assert.equal(await page.locator('[data-evidence-row]:visible').count(), 5);
    assert.equal(await page.getByRole('link', { name: /افتح قضية/ }).isVisible(), true);
    await page.locator('.journey-comparison summary').click();
    assert.equal(await page.locator('.journey-case-grid pre:visible').count(), 2);
    assert.equal(await page.locator('#case-comparison').isVisible(), false);
  } finally { await fallback.close(); }
  console.log('PASS guided authentication log and case comparison: exact highlights, feedback, keyboard, narrow layout and readable fallback');
}
async function freshPrimaryLinks() {
  for (const view of ['home', 'tracks', 'progress', 'account']) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const external = [], errors = [];
    await context.route('**/*', route => {
      if (new URL(route.request().url()).origin === origin) return route.continue();
      external.push(new URL(route.request().url()).hostname); return route.abort('blockedbyclient');
    });
    const page = await context.newPage(); activePage = page;
    page.on('pageerror', error => errors.push(error.message));
    try {
      // Each direct view starts without an intro marker, cached DOM or learner state.
      await navigate(page, '/?view=' + view);
      await page.waitForFunction(() => document.documentElement.dataset.bbAppReady === 'true'
        && document.documentElement.dataset.bbLandingReady === 'true');
      await page.locator('#content h1').waitFor({ state: 'visible' });
      assert.equal(await page.locator('body').evaluate(node => node.classList.contains('bb-landing-active')), false,
        `fresh ${view} remains in the workspace after both startup scripts settle`);
      await assertPrimaryNavigation(page);
      assert.equal(await page.locator('#nav [aria-current="page"]').getAttribute('data-view'), view);
      if (view === 'home') {
        const start = page.locator('[data-training-home] .resume-button');
        assert.equal(await start.getAttribute('data-open'), 'logs', 'a new learner can begin inside the browser');
        assert.match(await page.locator('.resume-mode').innerText(), /داخل المتصفح دون تثبيت/);
        assert((await page.locator('.plan-teaser').innerText()).includes(tracks.find(track => track.id === 'logs').name), 'home and next-session suggestion agree on the browser-first start');
        const discovery = page.locator('.home-track-discovery');
        const groups = discovery.locator('details.home-track-group');
        assert.equal(await groups.count(), 2, 'two training domains replace the rail');
        assert.equal(await page.locator('.app-track-chip,.app-track-categories').count(), 0, 'no horizontal rail remains');
        assert.deepEqual(await groups.nth(0).locator('[data-track]').evaluateAll(nodes => nodes.map(node => node.dataset.track)), ['logs', 'integrity', 'headers', 'email']);
        assert.deepEqual(await groups.nth(1).locator('[data-track]').evaluateAll(nodes => nodes.map(node => node.dataset.track)), ['recon', 'nmap', 'network', 'webgoat', 'proxy', 'metasploit']);
        assert.equal(await discovery.locator('[data-track]').count(), tracks.length, 'all training tracks remain discoverable');
        assert.equal(await groups.nth(0).locator('[data-track]').first().isVisible(), false);
        await groups.nth(0).locator('summary').click();
        assert.equal(await groups.nth(0).locator('[data-track]').first().isVisible(), true);
        assert.equal(await discovery.evaluate(node => node.scrollWidth <= node.clientWidth + 1), true, 'expanded discovery fits viewport');
        await groups.nth(0).locator('[data-track="logs"]').click();
        await page.locator('#selectedTrack').waitFor();
        assert.equal(new URL(page.url()).searchParams.get('track'), 'logs', 'category opens the intended track');
        await navigate(page, '/?view=home');
        await start.waitFor();
        await start.click();
        await page.locator('#stageNotes').waitFor();
        assert.equal(new URL(page.url()).searchParams.get('track'), 'logs');
        await navigate(page, '/?track=recon&stage=0');
        await page.locator('#stageNotes').waitFor();
        await page.locator('#nav [data-view="home"]').click();
        assert.equal(await start.getAttribute('data-open'), 'recon', 'an explicit local-lab choice becomes the existing resume activity');
        await page.reload({ waitUntil: 'domcontentloaded' });
        await start.waitFor();
        assert.equal(await start.getAttribute('data-open'), 'recon', 'returning learners retain their selected training after reload');
      }
      assert.deepEqual(errors, []); assert.deepEqual(external, []);
    } finally { await context.close(); }
  }
  report.freshPrimaryLinks = true;
  console.log('PASS fresh primary links: training home, tracks, progress and account remain usable after both startup scripts settle');
}
async function freshDeepLinkAndNavigation() {
  for (const viewport of [{ width: 320, height: 740 }, { width: 390, height: 844 }, { width: 1440, height: 1000 }]) {
    const context = await browser.newContext({ viewport });
    const external = [], errors = [];
    await context.route('**/*', route => {
      if (new URL(route.request().url()).origin === origin) return route.continue();
      external.push(new URL(route.request().url()).hostname); return route.abort('blockedbyclient');
    });
    const page = await context.newPage(); activePage = page;
    page.on('pageerror', error => errors.push(error.message));
    try {
      // No stored introduction marker or learner state exists in this context.
      await navigate(page, '/?track=logs&stage=0');
      await page.locator('#stageNotes').waitFor({ state: 'visible' });
      assert.equal(await page.locator('body').evaluate(node => node.classList.contains('bb-landing-active')), false, 'first-visit training links enter the workspace directly');
      await assertPrimaryNavigation(page);
      assert.equal(await page.locator('[data-training-hints-disclosure]').evaluate(node => node.open), false);
      assert.equal(await page.locator('[data-training-resources]').evaluate(node => node.open), false);
      assert.equal(await page.locator('#workspace-tools').evaluate(node => node.open), false);
      for (const view of ['home', 'tracks', 'progress', 'account']) {
        await openView(page, view);
        await assertPrimaryNavigation(page);
        if (view === 'home') await assertCompactHome(page);
      }
      await page.locator('[data-environment-settings] summary').click();
      await page.locator('a[href*="intro=1"]').click();
      await page.locator('#local-lab-setup').waitFor({ state: 'visible' });
      await page.waitForFunction(() => document.documentElement.dataset.bbLandingReady === 'true');
      assert.equal(await page.locator('#local-lab-setup').evaluate(node => node.open), true, 'requesting local setup opens its optional guide');
      assert.equal(new URL(page.url()).searchParams.get('intro'), '1', 'initial route normalization preserves the explicit help request');
      await page.goBack({ waitUntil: 'domcontentloaded' });
      await page.locator('[data-environment-settings]').waitFor({ state: 'visible' });
      await assertPrimaryNavigation(page);
      assert.deepEqual(errors, []); assert.deepEqual(external, []);
      console.log(`PASS simplified workspace at ${viewport.width}px: fresh deep link, four primary destinations, compact home and folded tools`);
    } finally { await context.close(); }
  }
  report.freshDeepLinksAndCompactNavigation = true;
}
async function downloadBytes(page, selector) {
  const pending = page.waitForEvent('download');
  await page.locator(selector).first().click();
  const download = await pending;
  const path = await download.path();
  assert(path, 'download must be materialized locally');
  return readFile(path);
}
async function webGoatInstallationGuide() {
  for (const width of [320, 390, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 1000 } });
    const errors = [], external = [];
    await context.route('**/*', route => {
      if (new URL(route.request().url()).origin === origin) return route.continue();
      external.push(route.request().url()); return route.abort('blockedbyclient');
    });
    await context.addInitScript(() => {
      window.webgoatCopied = [];
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async text => window.webgoatCopied.push(text) } });
    });
    const page = await context.newPage(); activePage = page;
    page.on('pageerror', error => errors.push(error.message));
    const progress = () => page.evaluate(key => {
      const value = JSON.parse(localStorage.getItem(key));
      return { completed: value.completed, checks: value.checks, notes: value.notes, results: value.results };
    }, STORAGE_KEY);
    try {
      await navigate(page, '/?track=webgoat&stage=0');
      await page.locator('#stageNotes').waitFor();
      await page.locator('[data-webgoat-setup]').waitFor();
      const before = await progress();
      for (const os of ['windows', 'kali']) {
        const panel = page.locator(`[data-webgoat-os="${os}"]`);
        assert.equal(await panel.evaluate(node => node.open), false, 'installation choice starts folded');
        await panel.locator('summary').focus(); await page.keyboard.press('Enter');
        assert.equal(await panel.evaluate(node => node.open), true, 'keyboard opens the selected installation guide');
        assert.match(await panel.innerText(), /http:\/\/localhost:8080\/WebGoat\//);
        assert.match(await panel.innerText(), /http:\/\/localhost:9090\/WebWolf\//);
        await panel.locator('[data-webgoat-command="run"] [data-copy]').click();
        assert.equal(await page.evaluate(() => window.webgoatCopied.at(-1)), (os === 'kali' ? 'sudo ' : '') + WEBGOAT_RUN_COMMAND, 'copy preserves the full platform-specific loopback command');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'long installation commands fit ' + width + 'px');
      }
      assert.deepEqual(await progress(), before, 'reading/copying installation steps never checks or completes training');
      await page.locator('#stageNotes').fill('تعلمت تشغيل الحاوية على الجهاز نفسه؛ توثيق تجريبي محلي.');
      await page.locator('#saveDraft').click();
      for (let index = 0; index < 3; index++) await page.locator(`[data-check="webgoat-0"][data-index="${index}"]`).check();
      await page.locator('#confirmStage').click();
      assert.equal(await page.locator('[data-webgoat-os="kali"]').evaluate(node => node.open), true, 'same-stage save/completion repaint preserves the open installation guide');
      if ([390, 1440].includes(width)) {
        await mkdir(artifactDirectory, { recursive: true });
        await page.locator('[data-webgoat-setup]').scrollIntoViewIfNeeded();
        await page.screenshot({ path: resolve(artifactDirectory, `webgoat-installation-${width}.png`), fullPage: true });
      }
      await page.locator('[data-open="webgoat"][data-stage="1"]').click();
      await page.locator('#stageNotes').waitFor();
      assert.equal(await page.locator('[data-webgoat-setup]').count(), 0, 'setup guide belongs only to the installation stage');
      await page.locator('[data-return-track]').click();
      await page.locator('#selectedTrack [data-open="webgoat"][data-stage="0"]').click();
      assert.equal(await page.locator('[data-webgoat-os="kali"]').evaluate(node => node.open), false, 'a different route starts the guide folded');
      assert.match(await page.locator('#stageNotes').inputValue(), /توثيق تجريبي/);
      assert.equal(await page.locator('#confirmStage').isDisabled(), true, 'manual completion survives without migration');
      assert.deepEqual(errors, []); assert.deepEqual(external, []);
      console.log(`PASS WebGoat installation ${width}px: Windows/Kali keyboard guide, exact copy, local-only URLs, preserved draft/completion and no requests to local services`);
    } finally { await context.close(); }
  }
  report.webGoatInstallationGuide = true;
}
async function previewBackup(page, buffer) {
  await page.locator('#importFile').setInputFiles({ name: 'guest-progress.json', mimeType: 'application/json', buffer });
  await page.locator('#confirmImport').waitFor({ state: 'visible' });
  return page.locator('.import-preview').innerText();
}
async function runViewport(viewport) {
  const context = await browser.newContext({ viewport, acceptDownloads: true });
  const errors = [];
  const blockedHosts = new Set();
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) {
      blockedHosts.add(url.hostname);
      return route.abort('blockedbyclient');
    }
    return route.continue();
  });
  const page = await context.newPage();
  activePage = page;
  page.setDefaultTimeout(10000); page.setDefaultNavigationTimeout(15000);
  page.on('pageerror', error => errors.push(error.message));
  const result = { width: viewport.width, height: viewport.height };
  report.activeViewport = result;
  try {
    await navigate(page, '/?intro=1');
    await page.locator('#landing-start-tour').click();
    assert.equal(await page.locator('#bb-tour-overlay').isVisible(), true);
    assert.equal(await page.locator('#bb-whats-new').evaluate(el => el.open), false, 'new-features modal must not open automatically over onboarding');
    assert.equal(await page.locator('#bb-tour-bubble').getAttribute('aria-modal'), 'false', 'interactive navigation tour is nonmodal');
    if (viewport.width < 700) {
      // Exercise the real guide-button event while the custom tour owns focus.
      await page.evaluate(() => document.getElementById('bb-whats-new-open').click());
      assert.equal(await page.locator('#bb-tour-overlay').isVisible(), false, 'opening a native guide stops the active custom tour');
      assert.equal(await page.locator('#bb-whats-new').evaluate(el => el.open), true);
      await page.locator('#bb-whats-new-close').click();
    } else {
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('#bb-tour-overlay').isVisible(), false);
      assert.equal(await page.evaluate(() => {
        const element = document.activeElement;
        return element !== document.body && Boolean(element?.getClientRects().length);
      }), true, 'closing the tour restores focus to a visible control');
    }

    await openTools(page);
    await page.locator('#bb-whats-new-open').click();
    assert.equal(await page.locator('#bb-whats-new').evaluate(el => el.open), true);
    await page.locator('#bb-whats-new-close').click();
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'bb-whats-new-open');
    await page.locator('#bb-whats-new-open').click();
    assert.equal(await page.locator('#bb-whats-new').evaluate(el => el.open), true, 'seen guide can be reopened');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#bb-whats-new').evaluate(el => el.open), false);
    result.guideOpenCloseReopen = true;
    await disclosure(page, '#workspace-tools', false);
    await assertPrimaryNavigation(page);

    for (const view of ['home', 'tracks', 'progress', 'account', 'plan', 'skills', 'journal', 'backups', 'troubleshoot']) {
      await openView(page, view);
      if (view === 'tracks') {
        const pathCard=page.locator('.paths .path').first();
        await pathCard.waitFor({state:'visible'});
        const initial=await pathCard.evaluate(el=>({pseudo:getComputedStyle(el,'::before').content,shadow:getComputedStyle(el).boxShadow,image:getComputedStyle(el).backgroundImage}));
        assert.equal(initial.pseudo,'none','training card has no decorative pseudo-element');
        assert.equal(initial.shadow,'none','training card has no decorative glow');
        assert.equal(initial.image,'none','training card uses a flat surface');
        await pathCard.click({trial:true});
        await page.keyboard.press('Tab');
        await pathCard.focus();
        assert.equal(await pathCard.evaluate(el=>document.activeElement===el),true,'training card remains keyboard focusable');
        assert.equal(await pathCard.evaluate(el=>{const s=getComputedStyle(el);return el.matches(':focus-visible')&&s.outlineStyle==='solid'&&parseFloat(s.outlineWidth)>=2;}),true,'keyboard focus has a visible outline');
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${view} must fit the viewport`);
    }
    result.navigation = true;

    await navigate(page, '/?track=recon&stage=0');
    assert.equal(await page.locator('[data-training-hints-disclosure]').evaluate(element => element.open), false, 'hints start folded');
    await disclosure(page, '[data-training-hints-disclosure]', true, true);
    await page.locator('[data-hint-next]').waitFor({ state: 'visible' });
    assert.equal(await page.locator('[data-hint-level="3"]').count(), 0, 'review text is absent before explicit reveal');
    await page.locator('[data-hint-next]').click();
    await page.locator('[data-hint-level="1"]').waitFor({ state: 'visible' });
    await page.locator('[data-hint-next]').click();
    await page.locator('[data-hint-level="2"]').waitFor({ state: 'visible' });
    assert.equal(await page.locator('[data-hint-review]').isDisabled(), true, 'review requires a written attempt');
    await page.locator('[data-template="result"]').click();
    assert.equal(await page.locator('[data-hint-review]').isDisabled(), true, 'an untouched writing template is not an attempt');
    await page.locator('#nav [data-view="home"]').click();
    assert.equal((await page.locator('[data-stat="notes"]').innerText()).trim(), '0');
    await openView(page, 'backups');
    const templateBackup = await downloadBytes(page, '[data-backup]');
    assert.match(await previewBackup(page, templateBackup), /0\s+مراحل موثّقة/, 'untouched writing prompts must not count as evidence in import preview');
    await page.locator('#cancelImport').click();

    await navigate(page, '/?track=recon&stage=0');
    const note = `Synthetic local guest note at viewport ${viewport.width}.`;
    await page.locator('#stageResult').fill('Synthetic browser regression result; no actual lab was performed.');
    await page.locator('#stageNotes').fill(note);
    await disclosure(page, '[data-training-hints-disclosure]');
    await page.locator('[data-hint-next]').click();
    await page.locator('[data-hint-next]').click();
    assert.equal(await page.locator('[data-hint-review]').isDisabled(), false);
    await page.locator('[data-hint-review]').click();
    await page.locator('[data-hint-level="3"]').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#stageNotes').inputValue(), note, 'revealing review preserves the learner draft');
    await disclosure(page, '[data-training-hints-disclosure]', false);
    await disclosure(page, '[data-training-hints-disclosure]', true, true);
    await page.locator('[data-hint-level="3"]').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#stageNotes').inputValue(), note, 'folding and reopening hints preserves the draft and revealed review');
    await page.waitForFunction(note => JSON.parse(localStorage.getItem('blackbox-progress-v1') || '{}').notes?.['recon-0'] === note, note);
    await page.reload({ waitUntil: 'domcontentloaded' });
    assert.equal(await page.locator('#stageNotes').inputValue(), note);

    // Security regression: locally saved, user-authored evidence must remain
    // literal text across the exercise textarea and journal HTML render paths.
    // Include a closing textarea marker to catch parser-context breakouts.
    const syntheticMarkup = '</textarea><svg onload="window.__bbXssTest=1"></svg><img src=x onerror="window.__bbXssTest=1">';
    await page.locator('#stageResult').fill(syntheticMarkup);
    await page.locator('#stageNotes').fill(syntheticMarkup);
    await page.waitForFunction(value => {
      const stored = JSON.parse(localStorage.getItem('blackbox-progress-v1') || '{}');
      return stored.notes?.['recon-0'] === value && stored.results?.['recon-0'] === value;
    }, syntheticMarkup);
    await openView(page, 'journal');
    await page.locator('.journal-entry').first().waitFor({ state: 'visible' });
    assert((await page.locator('.journal-entry').first().innerText()).includes(syntheticMarkup),
      'journal displays the exact saved note as text');
    assert.equal(await page.locator('.journal-entry svg, .journal-entry img').count(), 0,
      'saved HTML/SVG-like evidence must not become active journal DOM elements');
    assert.equal(await page.evaluate(() => window.__bbXssTest ?? null), null,
      'saved HTML/SVG-like evidence must not execute browser event handlers');
    await navigate(page, '/?track=recon&stage=0');
    assert.equal(await page.locator('#stageResult').inputValue(), syntheticMarkup,
      'a closing textarea tag in saved evidence remains literal');
    assert.equal(await page.locator('#stageNotes').inputValue(), syntheticMarkup,
      'a closing textarea tag in saved notes remains literal');
    assert.equal(await page.evaluate(() => window.__bbXssTest ?? null), null);
    await page.locator('#stageResult').fill('Synthetic browser regression result; no actual lab was performed.');
    await page.locator('#stageNotes').fill(note);
    await page.waitForFunction(value => {
      const stored = JSON.parse(localStorage.getItem('blackbox-progress-v1') || '{}');
      return stored.notes?.['recon-0'] === value &&
        stored.results?.['recon-0'] === 'Synthetic browser regression result; no actual lab was performed.';
    }, note);
    result.savedHtmlSvgRemainsText = true;
    assert.equal(await page.locator('#confirmStage').isDisabled(), true);
    const checks = page.locator('[data-check]');
    const checkCount = await checks.count();
    for (let index = 0; index < checkCount; index++) await checks.nth(index).check();
    assert.equal(await page.locator('#confirmStage').isEnabled(), true);
    await page.locator('#confirmStage').click();
    await page.locator('#content [data-open="recon"][data-stage="1"]').click();
    await page.locator('#stageResult').waitFor({ state: 'visible' });
    await navigate(page, '/?track=recon&stage=2');
    await page.locator('#trackSearch').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#stageResult').count(), 0, 'a direct URL must not unlock an unfinished prerequisite');
    result.draftsAndStageLocks = true;

    await openView(page, 'backups');
    const savedBackup = await downloadBytes(page, '[data-backup]');
    const saved = JSON.parse(savedBackup.toString('utf8'));
    assert.equal(saved.data.notes['recon-0'], note);
    assert.equal(Object.keys(saved.data.completed).length, 1);
    assert.match(await previewBackup(page, savedBackup), /1\s+مراحل مكتملة/);
    await page.locator('#cancelImport').click();
    assert.equal(await page.locator('#confirmImport').count(), 0);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('blackbox-progress-v1')).notes['recon-0']), note);
    // Reject nested forbidden keys through the actual import UI without changing saved progress.
    const oldProgress=await page.evaluate(()=>localStorage.getItem('blackbox-progress-v1'));
    const invalid=savedBackup.toString('utf8').trim().slice(0,-1)+',"extra":'+'['.repeat(35)+'{"__proto__":{"polluted":true}}'+']'.repeat(35)+'}';
    await page.locator('#importFile').setInputFiles({name:'invalid-deep.json',mimeType:'application/json',buffer:Buffer.from(invalid)});
    await page.locator('#importStatus[role=alert]').waitFor();
    assert.equal(await page.locator('#confirmImport').count(),0);
    assert.equal(await page.evaluate(()=>Object.prototype.polluted),undefined);
    assert.equal(await page.evaluate(()=>localStorage.getItem('blackbox-progress-v1')),oldProgress);
    await previewBackup(page,savedBackup);
    await page.locator('#cancelImport').click();
    assert.equal(await page.evaluate(()=>localStorage.getItem('blackbox-progress-v1')),oldProgress);
    console.log('PASS Arabic maintenance backup boundary '+viewport.width+'px: deep key denied, valid preview remains available, progress unchanged');
    result.backupDownloadPreviewCancel = true;

    assert.equal(tracks.length, 10, 'the approved expansion publishes ten tracks');
    assert.equal(stageCount, 30, 'the approved expansion preserves eighteen stages and adds twelve');
    await navigate(page, '/?track=logs&stage=0');
    await page.locator('#stageResult').waitFor({ state: 'visible' });
    assert.equal(await page.locator('[data-training-resources]').evaluate(element => element.open), false, 'optional local resources start folded');
    await disclosure(page, '[data-training-resources]', true, true);
    const kit = page.locator('[data-training-kit]').first();
    assert.match(await kit.getAttribute('href'), /downloads\/blackbox-defense-kit\.zip$/);
    const archive = await downloadBytes(page, '[data-training-kit]');
    assert.equal(archive.readUInt32LE(0), 0x04034b50, 'training archive must be a downloadable ZIP');
    assert.equal(await page.locator('#sideProgress').innerText(), `1 / ${stageCount}`, 'old completion survives the expanded catalogue');
    result.defensiveKitDownload = true;
    await disclosure(page, '[data-training-resources]', false);
    assert.equal(await page.locator('[data-training-hints-disclosure]').evaluate(element => element.open), false);
    assert.equal(await page.evaluate(() => {
      const guide = document.querySelector('.stage-guide');
      const evidence = document.querySelector('[data-evidence-workbench]');
      const answer = document.querySelector('#stageResult');
      const complete = document.querySelector('#confirmStage');
      return Boolean(guide.compareDocumentPosition(evidence) & Node.DOCUMENT_POSITION_FOLLOWING)
        && Boolean(evidence.compareDocumentPosition(answer) & Node.DOCUMENT_POSITION_FOLLOWING)
        && Boolean(answer.compareDocumentPosition(complete) & Node.DOCUMENT_POSITION_FOLLOWING);
    }), true, 'the task precedes evidence, answer and completion');

    await page.locator('[data-evidence-search]').waitFor({ state: 'visible' });
    await page.waitForFunction(() => document.querySelectorAll('[data-evidence-line]').length === 12);
    await page.locator('[data-evidence-search]').fill('session-lab-02');
    await page.waitForFunction(() => document.querySelectorAll('[data-evidence-line]').length === 4);
    await page.locator('[data-evidence-search]').fill('');
    await page.locator('[data-evidence-filter-event]').selectOption('file_read');
    await page.waitForFunction(() => document.querySelectorAll('[data-evidence-line]').length === 2);
    await page.locator('[data-evidence-filter-event]').selectOption('');
    const draftResult = 'Synthetic existing result before selecting a source row.';
    const draftNote = 'Synthetic note must survive adding a citation.';
    await page.locator('#stageResult').fill(draftResult);
    await page.locator('#stageNotes').fill(draftNote);
    await page.locator('[data-evidence-select="6"]').check();
    await disclosure(page, '[data-training-resources]', true);
    await disclosure(page, '[data-training-resources]', false, true);
    assert.equal(await page.locator('[data-evidence-select="6"]').isChecked(), true, 'resource toggling preserves the evidence selection');
    assert.equal(await page.locator('#stageResult').inputValue(), draftResult);
    assert.equal(await page.locator('#stageNotes').inputValue(), draftNote);
    await page.locator('[data-evidence-append]').click();
    const cited = await page.locator('#stageResult').inputValue();
    assert(cited.startsWith(draftResult));
    assert.match(cited, /auth-events\.csv/);
    assert.match(cited, /السطر 6/);
    assert.match(cited, /198\.51\.100\.20/);
    assert.equal(await page.locator('#stageNotes').inputValue(), draftNote);
    assert.equal(await page.locator('#confirmStage').isDisabled(), true, 'selecting evidence does not award stage completion');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.reload({ waitUntil: 'domcontentloaded' });
    assert.equal(await page.locator('#stageResult').inputValue(), cited);
    assert.equal(await page.locator('#stageNotes').inputValue(), draftNote);
    assert.equal(await page.locator('#sideProgress').innerText(), `1 / ${stageCount}`);
    result.evidenceFilteringCitationAndDrafts = true;

    // Leave before the debounced save, then return through browser history.
    const navigatedDraft = cited + '\nSynthetic navigation draft.';
    await page.locator('#stageResult').fill(navigatedDraft);
    await openView(page, 'account');
    await page.goBack();
    await page.locator('#stageResult').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#stageResult').inputValue(), navigatedDraft, 'account navigation and browser Back preserve a pending draft');
    assert.equal(await page.locator('#stageNotes').inputValue(), draftNote);
    result.disclosureAndHistoryPreserveDrafts = true;

    await disclosure(page, '[data-training-resources]');
    const openedGuide = page.waitForEvent('popup');
    await page.locator('[data-training-guide]').click();
    const guide = await openedGuide;
    guide.on('pageerror', error => errors.push(error.message));
    await guide.waitForURL(new URL('/training-guide.html', origin).href);
    await guide.waitForLoadState('domcontentloaded');
    assert.equal(new URL(guide.url()).pathname, '/training-guide.html', 'the learner link opens a rendered guide instead of raw Markdown');
    await guide.locator('main h1').waitFor({ state: 'visible' });
    assert.equal(await guide.locator('html').getAttribute('dir'), 'rtl');
    assert.equal(await guide.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'the readable guide must fit the viewport');
    assert(await guide.locator('body').evaluate(el => parseFloat(getComputedStyle(el).fontSize) >= 16), 'guide body text must remain legible on mobile');
    assert.equal(await guide.locator('a[href$=".md"]').count(), 0, 'the guide does not send readers to another raw Markdown page');
    for (const id of ['logs', 'integrity', 'headers', 'email']) {
      const href = await guide.locator(`[data-guide-track="${id}"]`).getAttribute('href');
      const target = new URL(href, guide.url());
      assert.equal(target.origin, origin);
      assert.equal(target.searchParams.get('track'), id);
      assert.equal(target.searchParams.get('stage'), '0');
    }
    const guideArchive = await downloadBytes(guide, '[data-training-kit]');
    assert(archive.equals(guideArchive), 'the readable guide downloads the existing evidence kit');
    await guide.locator('[data-guide-track="email"]').click();
    await guide.locator('#stageNotes').waitFor({ state: 'visible' });
    assert.equal(new URL(guide.url()).searchParams.get('track'), 'email', 'guide start link opens the real exercise');
    await guide.close();
    assert.equal(await page.locator('#sideProgress').innerText(), `1 / ${stageCount}`, 'opening the guide preserves the original training tab');
    result.readableTrainingGuide = true;

    await navigate(page, '/labs.html');
    await page.locator('#catalog article').first().waitFor({ state: 'visible' });
    if (await page.locator('#lab-intro').evaluate(el => el.open)) await page.locator('#lab-intro-close').click();
    const start = page.locator('[data-lab-start]').first();
    assert.equal(await start.count(), 1, 'catalogue has a real start link');
    await start.click();
    await page.locator('#stageResult').waitFor({ state: 'visible' });
    result.catalogueStartsTraining = true;

    await navigate(page, '/vm-report.html');
    await page.locator('#vm-report-file').waitFor({ state: 'visible' });
    await page.evaluate(() => {
      const original = File.prototype.text;
      window.pendingVMReads = {};
      File.prototype.text = function () {
        if (this.name.startsWith('delayed-')) return new Promise(resolve => { window.pendingVMReads[this.name] = resolve; });
        return original.call(this);
      };
    });
    const vmBody = name => JSON.stringify({ ok: true, mode: 'read-only', machines: [{
      id: '00000000-0000-4000-8000-000000000001', name, state: 'poweroff', adapters: [{ slot: 1, attachment: 'hostonly' }],
    }] });
    const vmFile = (name, machine) => ({ name, mimeType: 'application/json', buffer: Buffer.from(vmBody(machine)) });
    await page.locator('#vm-report-file').setInputFiles(vmFile('delayed-old.json', 'Stale-A'));
    await page.waitForFunction(() => typeof window.pendingVMReads['delayed-old.json'] === 'function');
    await page.locator('#vm-report-file').setInputFiles(vmFile('current.json', 'Newest-B'));
    await page.locator('#vm-report-results h3').waitFor({ state: 'visible' });
    await page.evaluate(body => window.pendingVMReads['delayed-old.json'](body), vmBody('Stale-A'));
    await settleUI(page);
    assert.deepEqual(await page.locator('#vm-report-results h3').allTextContents(), ['Newest-B']);
    await page.locator('#vm-report-file').setInputFiles(vmFile('delayed-clear.json', 'Cleared-C'));
    await page.waitForFunction(() => typeof window.pendingVMReads['delayed-clear.json'] === 'function');
    await page.locator('#vm-report-clear').click();
    await page.evaluate(body => window.pendingVMReads['delayed-clear.json'](body), vmBody('Cleared-C'));
    await settleUI(page);
    assert.equal(await page.locator('#vm-report-results article').count(), 0);
    assert.match(await page.locator('#vm-report-status').innerText(), /لم يُحمّل/);
    result.vmReadCancellation = true;

    assert.deepEqual(errors, [], 'the complete guest journey must have no uncaught JavaScript errors');
    assert.deepEqual([...blockedHosts], [], 'the disabled-account fixture must not attempt external network calls');
    report.viewports.push(result);
    delete report.activeViewport;
    console.log(`PASS guest browser journey at ${viewport.width}px: guides, navigation, drafts, locks, backup, defensive kit, readable learner guide, catalogue and VM read cancellation`);
  } catch (error) {
    await mkdir(artifactDirectory, { recursive: true });
    try { await page.screenshot({ path: resolve(artifactDirectory, 'failure.png'), fullPage: true }); } catch {}
    throw error;
  } finally {
    report.blockedExternalHosts.push(...blockedHosts);
    await context.close();
  }
}

try {
  await guidedAuthenticationLog();
  await Promise.race([
    (async () => { await freshPrimaryLinks(); await freshDeepLinkAndNavigation(); await webGoatInstallationGuide(); for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) await runViewport(viewport); })(),
    new Promise((_, no) => { deadline = setTimeout(() => no(new Error('Guest browser regression exceeded its three-minute deadline')), 180000); }),
  ]);
  const staticGuideContext = await browser.newContext({ viewport: { width: 320, height: 740 }, javaScriptEnabled: false });
  const staticExternalHosts = new Set();
  await staticGuideContext.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    staticExternalHosts.add(url.hostname);
    return route.abort('blockedbyclient');
  });
  try {
    const guide = await staticGuideContext.newPage();
    activePage = guide;
    await navigate(guide, '/training-guide.html');
    await guide.locator('main h1').waitFor({ state: 'visible' });
    assert.equal(await guide.locator('[data-guide-track]').count(), 4, 'all track links remain available without JavaScript');
    assert.equal(await guide.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'guide fits a narrow 320px screen without JavaScript');
    await guide.locator('[data-guide-track="logs"]').focus();
    assert.equal(await guide.evaluate(() => document.activeElement.dataset.guideTrack), 'logs');
    assert.deepEqual([...staticExternalHosts], [], 'the static guide loads without external dependencies');
    report.staticGuideWithoutJavaScript = true;
    console.log('PASS readable training guide at 320px with JavaScript disabled');
  } finally { await staticGuideContext.close(); }
  // Direct final-capstone route: no unexpected external calls or awards in
  // the disabled production configuration, including narrow 320px phones.
  for (const viewport of [{ width: 320, height: 740 }, { width: 390, height: 844 }, { width: 1440, height: 1000 }]) {
    const ctx = await browser.newContext({ viewport });
    const blocked = [], errors = [];
    await ctx.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      blocked.push(url.hostname); return route.abort('blockedbyclient');
    });
    const page = await ctx.newPage();
    activePage = page;
    page.on('pageerror', error => errors.push(error.message));
    try {
      await navigate(page, '/defense-final.html');
      await page.locator('#exam-status').waitFor({ state: 'visible' });
      assert.match(await page.locator('#exam-status').innerText(), /غير مفعّل/);
      assert.equal(await page.locator('#exam-start').isDisabled(), true);
      assert.equal(await page.locator('#portfolio-form').isVisible(), false);
      assert.equal(await page.locator('#reviewer-console').isVisible(), false);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false,
        'the new final-capstone page fits narrow phones');
      assert.deepEqual(errors, [], 'no JavaScript crashes in disabled final exam route');
      assert.deepEqual(blocked, [], 'no external grading calls when disabled');
    } finally { await ctx.close(); }
  }
  report.finalCapstonePhoneSafety = true;
  console.log('PASS final capstone disabled safely at 320px, 390px and desktop without network calls');

  // Inspect the new read-only suite page directly, including 320px phones.
  for (const viewport of [{width:320,height:740},{width:390,height:844},{width:1440,height:1000}]) {
    const suiteContext = await browser.newContext({viewport});
    const suiteErrors=[],suiteExternal=[];
    await suiteContext.route('**/*', route => {
      if(new URL(route.request().url()).origin===origin) return route.continue();
      suiteExternal.push(route.request().url()); return route.abort('blockedbyclient');
    });
    const suitePage = await suiteContext.newPage();
    activePage=suitePage;
    suitePage.on('pageerror',error=>suiteErrors.push(error.message));
    try {
      await navigate(suitePage,'/?view=journeys');
      await suitePage.locator('.suite-card').first().waitFor({state:'visible'});
      assert.equal(await suitePage.locator('.suite-card').count(),4,'suite page lists all four pathways');
      assert.equal(await suitePage.locator('.suite-step').count(),16,'suite page links to sixteen actual steps');
      const journeyPanels=suitePage.locator('details.suite-card');
      assert.equal(await journeyPanels.count(),4,'all suite paths are native details');
      assert.equal(await journeyPanels.first().evaluate(node=>node.open),true);
      assert.equal(await journeyPanels.nth(1).evaluate(node=>node.open),false);
      const secondSummary=journeyPanels.nth(1).locator('summary');
      await secondSummary.focus();
      await secondSummary.press('Enter');
      assert.equal(await journeyPanels.nth(1).evaluate(node=>node.open),true,'keyboard opens journey');
      await secondSummary.press('Enter');
      assert.equal(await journeyPanels.nth(1).evaluate(node=>node.open),false,'keyboard closes journey');
      assert.equal(await suitePage.locator('#nav [aria-current="page"]').getAttribute('data-view'),'tracks','suite is part of the training nav');
      assert.equal(await suitePage.locator('.context-nav [data-nav="journeys"]').getAttribute('aria-current'),'page');
      assert.equal(await suitePage.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'suite steps fit narrow mobile screens');
      assert.deepEqual(await suitePage.locator('.suite-step a').evaluateAll(links=>links.map(a=>new URL(a.href).origin).filter(x=>!['https://blackboxlab.dev','https://www.cybertracelab.dev'].includes(x))),[],'suite links use only the two known public origins');
      assert.deepEqual(suiteErrors,[],'suite UI raises no uncaught errors');
      assert.deepEqual(suiteExternal,[],'suite does not fetch the partner site or transmit user data');
    } finally {await suiteContext.close();}
  }
  report.suiteJourneysMobileSafe=true;
  console.log('PASS suite learning journeys: four paths and 16 safe links, mobile/desktop fit, zero cross-site requests');

  // Experience Studio V2: controls must really work, persist and fit phones.
  for(const viewport of [{width:320,height:740},{width:390,height:844},{width:1440,height:1000}]){
    const studioContext=await browser.newContext({viewport});
    const studioErrors=[];
    await studioContext.route('**/*',route=>{
      const uri=new URL(route.request().url());
      return uri.origin===origin?route.continue():route.abort('blockedbyclient');
    });
    const page=await studioContext.newPage();
    activePage=page;
    page.on('pageerror',error=>studioErrors.push(error.message));
    try{
      await navigate(page,'/?view=settings');
      await page.locator('.bb-studio-preview').waitFor({state:'visible'});
      assert.equal(await page.locator('.bb-studio-preset').count(),3);
      assert.equal(await page.locator('.bb-studio-theme').count(),3);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'studio fits '+viewport.width+'px');
      const original=await page.locator('.bb-studio-preview').evaluate(el=>getComputedStyle(el).backgroundColor);
      await page.locator('[data-bb-choice-key="theme"][data-bb-choice-value="stealth"]').click();
      assert.equal(await page.evaluate(()=>document.documentElement.dataset.bbTheme),'stealth');
      const updated=await page.locator('.bb-studio-preview').evaluate(el=>getComputedStyle(el).backgroundColor);
      assert.notEqual(updated,original,'preview theme responds to live selection');
      await page.locator('[data-bb-choice-key="accent"][data-bb-choice-value="violet"]').click();
      assert.equal(await page.evaluate(()=>document.documentElement.dataset.bbAccent),'violet');
      await page.locator('[data-bb-preset="reading"]').click();
      assert.equal(await page.evaluate(()=>document.documentElement.dataset.bbTheme),'light');
      assert.equal(await page.evaluate(()=>document.documentElement.dataset.bbContrast),'high');
      await page.locator('[data-bb-ui-key="level"]').selectOption('advanced');
      await page.locator('[data-bb-preset="focus"]').click();
      assert.equal(await page.locator('[data-bb-ui-key="level"]').inputValue(),'advanced','presets preserve self-reported level');
      assert.equal(await page.evaluate(()=>document.documentElement.dataset.bbMotion),'reduce');
      assert.equal(await page.evaluate(()=>document.documentElement.dataset.bbDensity),'compact');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'focused studio remains phone-safe');
      await page.reload({waitUntil:'domcontentloaded'});
      await page.locator('.bb-studio-preview').waitFor({state:'visible'});
      assert.equal(await page.evaluate(()=>document.documentElement.dataset.bbTheme),'stealth','theme survives reload');
      assert.equal(await page.locator('[data-bb-ui-key="level"]').inputValue(),'advanced');
      await page.locator('[data-bb-ui-reset]').click();
      assert.equal(await page.evaluate(()=>document.documentElement.dataset.bbTheme),'dark');
      assert.equal(await page.evaluate(()=>document.documentElement.dataset.bbAccent),'brand');
      assert.deepEqual(studioErrors,[],'no unexpected studio browser exceptions');
    } finally {await studioContext.close();}
  }
  report.experienceStudioMobileSafe=true;
  console.log('PASS experience studio: live controls, presets, persistence, account-state isolation, 320/390/1440 fit');

  // Download the exact user-facing HTML report, then open it offline at phone sizes.
  // Markdown remains available separately; do not infer display fidelity from a raw .md viewer.
  for(const viewport of [{width:320,height:740},{width:390,height:844},{width:1440,height:1000}]){
    const reportContext=await browser.newContext({viewport,acceptDownloads:true});
    const outside=[],pageErrors=[];
    await reportContext.route('**/*',route=>{
      const target=new URL(route.request().url());
      if(target.origin===origin || target.protocol==='about:')return route.continue();
      outside.push(route.request().url());return route.abort('blockedbyclient');
    });
    const appPage=await reportContext.newPage();
    activePage=appPage;
    appPage.on('pageerror',error=>pageErrors.push(error.message));
    try{
      await navigate(appPage,'/?view=backups');
      const defaultAction=appPage.locator('[data-report]').first();
      await defaultAction.waitFor({state:'visible'});
      assert.match(await defaultAction.innerText(),/HTML/,'the default format is browser-readable');
      const [htmlFile]=await Promise.all([appPage.waitForEvent('download'),defaultAction.click()]);
      assert.match(htmlFile.suggestedFilename(),/^blackbox-report-\d{4}-\d{2}-\d{2}\.html$/);
      const html=await readFile(await htmlFile.path(),'utf8');
      assert.match(html,/<html lang="ar" dir="rtl">/);
      assert.match(html,/طباعة أو حفظ PDF/);
      assert.equal((html.match(/<details class="stage"/g)||[]).length,stageCount,'all original stages exported');
      assert.match(html,/لم تُسجّل نتائج لهذه المرحلة/);
      const reportPage=await reportContext.newPage();
      activePage=reportPage;
      reportPage.on('pageerror',error=>pageErrors.push(error.message));
      await reportPage.setContent(html,{waitUntil:'domcontentloaded'});
      assert.equal(await reportPage.locator('h1').innerText(),'تقرير التدريب');
      assert.equal(await reportPage.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth),false,
        'exported report must fit '+viewport.width+'px without horizontal scroll');
      assert.equal(await reportPage.locator('.stage').count(),stageCount);
      const initialOpen=await reportPage.locator('.stage[open]').count();
      await reportPage.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));
      assert.equal(await reportPage.locator('.stage[open]').count(),stageCount,'print shows every stage');
      await reportPage.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
      assert.equal(await reportPage.locator('.stage[open]').count(),initialOpen,'print restores previous section state');
      await reportPage.evaluate(()=>{window.print=()=>{document.body.dataset.printRequested='yes';};});
      await reportPage.locator('#printReport').click();
      assert.equal(await reportPage.locator('body').getAttribute('data-print-requested'),'yes',
        'Save PDF action invokes browser print rather than a fake export');
      assert.deepEqual(pageErrors,[],'no application or standalone report errors');
      assert.deepEqual(outside,[],'the standalone report never fetches external content');
    }finally{await reportContext.close();}
  }
  report.mobileReportExportVerified=true;
  console.log('PASS standalone RTL report: real HTML download, offline viewing, print all sections, 320/390/1440 fit');

  // First-time BLACKBOX onboarding must work in the REAL static SPA, not only unit markup.
  for (const viewport of [{width:320,height:740},{width:390,height:844},{width:1440,height:1000}]) {
    const tourContext=await browser.newContext({viewport});
    const tourErrors=[],outside=[];
    await tourContext.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin===origin)return route.continue();
      outside.push(url.href);return route.abort('blockedbyclient');
    });
    const tourPage=await tourContext.newPage();activePage=tourPage;
    tourPage.on('pageerror',error=>tourErrors.push(error.message));
    try{
      await navigate(tourPage,'/');
      await tourPage.locator('[data-training-home] .resume-button').waitFor({state:'visible'});
      assert.equal(await tourPage.locator('[data-bb-first-visit]').count(),0,'a new guest can start training directly');
      await tourPage.locator('.bb-workbench-links [data-nav="welcome"]').click();
      await tourPage.locator('[data-bb-first-visit]').waitFor({state:'visible'});
      assert.equal(await tourPage.evaluate(()=>new URL(location.href).searchParams.get('view')),'welcome');
      assert.equal(await tourPage.locator('body.bb-welcome-active').count(),1);
      assert.equal(await tourPage.locator('#landing-page').isVisible(),false,'old landing is not layered under new guide');
      assert.equal(await tourPage.locator('.bb-tour-progress button').count(),6);
      assert.equal(await tourPage.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'intro fits '+viewport.width+'px');
      assert.equal(await tourPage.locator('.bb-tour-logo img[src="./favicon.svg"]').count(),1);
      assert.equal(await tourPage.locator('.bb-tour-console').count(),1,'meaningful lab console per step');
      assert.equal(await tourPage.locator('.bb-mission-start-grid button[data-bb-tour-step]').count(),2,'first choice guides user into simulation');
      const title=tourPage.locator('#bb-tour-main-title');
      await tourPage.locator('[data-bb-tour-next]').click();
      assert.match(await title.innerText(),/اختر طريقك/);
      assert.equal(await title.evaluate(el=>document.activeElement===el),true,'step receives keyboard focus');
      await tourPage.locator('.bb-tour-progress [data-bb-tour-step="2"]').click();
      assert.match(await title.innerText(),/اضبط شبكة المختبر/);
      assert.equal(await tourPage.locator('[data-bb-mission-adapter="nat"]').getAttribute('aria-pressed'),'true');
      await tourPage.locator('[data-bb-mission-adapter="bridged"]').click();
      assert.match(await tourPage.locator('.bb-mission-feedback').innerText(),/Bridged/);
      await tourPage.locator('[data-bb-mission-adapter="host-only"]').click();
      await tourPage.locator('[data-bb-mission-snapshot]').check();
      assert.match(await tourPage.locator('.bb-mission-readiness').innerText(),/جاهز/);
      await tourPage.locator('[data-bb-tour-next]').click();
      assert.match(await title.innerText(),/اكتب الأمر/);
      const command=tourPage.locator('#bb-mission-command');
      await command.fill('help');
      await tourPage.locator('[data-bb-mission-terminal] button[type="submit"]').click();
      assert.match(await tourPage.locator('[data-bb-mission-console]').innerText(),/AVAILABLE/);
      await command.fill('ip a');
      await tourPage.locator('[data-bb-mission-terminal] button[type="submit"]').click();
      assert.match(await tourPage.locator('[data-bb-mission-console]').innerText(),/192\.168\.56\.20/);
      await command.fill('curl https://example.com');
      await tourPage.locator('[data-bb-mission-terminal] button[type="submit"]').click();
      assert.match(await tourPage.locator('[data-bb-mission-console]').innerText(),/NOT EXECUTED/);
      // Alternative target changes the synthetic result, never the network.
      await tourPage.locator('[data-bb-mission-scenario="hardened"]').click();
      assert.equal(await tourPage.locator('[data-bb-mission-scenario="hardened"]').getAttribute('aria-pressed'),'true');
      assert.match(await tourPage.locator('.bb-mission-context').innerText(),/HTTPS/);
      await tourPage.locator('[data-bb-mission-scenario="web"]').click();
      await command.fill('nmap -sV 192.168.56.10');
      await tourPage.locator('[data-bb-mission-terminal] button[type="submit"]').click();
      assert.match(await tourPage.locator('[data-bb-mission-console]').innerText(),/22\/tcp/);
      assert.match(await tourPage.locator('[data-bb-mission-console]').innerText(),/80\/tcp/);
      assert.equal(await tourPage.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'terminal fits mobile width '+viewport.width);
      await tourPage.locator('[data-bb-tour-next]').click();
      assert.match(await title.innerText(),/التقط دليل/);
      await tourPage.locator('[data-bb-mission-capture="22/tcp"]').click();
      assert.equal(await tourPage.locator('[data-bb-mission-capture="22/tcp"]').isDisabled(),true);
      await tourPage.locator('#bb-mission-finding').fill('المنفذ 22 يعرّض خدمة SSH، وسأراجع إعدادات الوصول والتفويض في المختبر.');
      await tourPage.locator('[data-bb-mission-report] button[type="submit"]').click();
      assert.match(await tourPage.locator('.bb-mission-panel .bb-mission-feedback').innerText(),/اكتمل تقرير المهمة/);
      await tourPage.locator('[data-bb-tour-next]').click();
      assert.match(await title.innerText(),/أنجزت/);
      assert.match(await tourPage.locator('.bb-mission-debrief-score').innerText(),/3 \/ 3/);
      assert.equal(await tourPage.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'final score fits mobile width '+viewport.width);
      await tourPage.locator('[data-bb-tour-go="tracks"]').click();
      await tourPage.locator('.training-home, #selectedTrack, #content h1').first().waitFor({state:'visible'});
      assert.equal(await tourPage.evaluate(()=>localStorage.getItem('blackbox.first-visit-tour.v1')),'done');
      assert.equal(await tourPage.locator('[data-bb-first-visit]').count(),0);
      // Going Back after finishing cannot reopen the explicitly replayable welcome.
      await tourPage.goBack({waitUntil:'domcontentloaded'});
      await tourPage.locator('[data-training-home]').waitFor({state:'visible'});
      assert.equal(await tourPage.locator('[data-bb-first-visit]').count(),0,'Back must not replay a finished tour');
      await tourPage.evaluate(()=>history.forward());
      await tourPage.waitForFunction(()=>new URL(location.href).searchParams.get('view')==='tracks');
      await navigate(tourPage,'/');
      await tourPage.locator('[data-training-home]').waitFor({state:'visible'});
      assert.equal(await tourPage.locator('[data-bb-first-visit]').count(),0,'no auto replay for returning browser');
      await disclosure(tourPage,'#workspace-tools',true);
      await tourPage.locator('#bb-replay-tour').click();
      await tourPage.locator('[data-bb-first-visit]').waitFor({state:'visible'});
      await tourPage.locator('.bb-tour-progress [data-bb-tour-step="5"]').click();
      assert.match(await tourPage.locator('.bb-mission-debrief-score').innerText(),/0 \/ 3/,'replay starts clean, no persisted mission attempts');
      await tourPage.locator('.bb-tour-progress [data-bb-tour-step="0"]').click();
      assert.equal(await tourPage.locator('#bb-tour-main-title').innerText(),'مهمتك الأولى تبدأ هنا');
      await tourPage.locator('[data-bb-tour-skip]').click();
      await tourPage.locator('[data-training-home]').waitFor({state:'visible'});
      assert.equal(await tourPage.locator('.resume-button').getAttribute('data-open'), 'logs', 'skipping the replay still offers the browser-first route before any training');
      await navigate(tourPage,'/?view=welcome');
      await tourPage.locator('[data-bb-first-visit]').waitFor({state:'visible'});
      await tourPage.locator('[data-bb-tour-skip]').click();
      await navigate(tourPage,'/?view=account');
      await tourPage.locator('[data-bb-first-visit]').waitFor({state:'detached'});
      assert.equal(await tourPage.locator('body.bb-welcome-active').count(),0,'deep linked account is never intercepted');
      assert.deepEqual(tourErrors,[],'no guest browser exceptions in first visit');
      assert.deepEqual(outside,[],'no API or third party requests caused by intro');
    }finally{await tourContext.close();}
  }
  // Opt-in Spotlight preview must guide real navigation, including the phone dock.
  for (const viewport of [{width:320,height:740},{width:390,height:844},{width:1440,height:900}]) {
    const spotContext=await browser.newContext({viewport});
    const spotPage=await spotContext.newPage();
    const errors=[];
    spotPage.on('pageerror',error=>errors.push(error.message));
    try {
      await spotPage.goto(origin+'/?view=home&spotlight-preview=1',{waitUntil:'load'});
      await spotPage.locator('.bb-sp-preview:not([hidden]) .bb-sp-panel').waitFor({state:'visible'});
      assert.match(await spotPage.locator('#bb-sp-title').innerText(),/المسارات/);
      await spotPage.locator('.bb-sp-lamp').waitFor({state:'visible'});
      await spotPage.locator('.bb-sp-beam').waitFor({state:'visible'});
      const torch=await spotPage.locator('.bb-sp-lamp').evaluate(el=>({
        width:el.getBoundingClientRect().width,head:el.querySelector('.bb-sp-lamp-head')!==null,
        beam:getComputedStyle(document.querySelector('.bb-sp-beam')).clipPath
      }));
      assert.equal(torch.head,true,'real lamp head is rendered');
      assert.ok(torch.width>18,'physical lamp is visible on screen');
      assert.match(torch.beam,/polygon/,'directional light cone is visible');
      await spotPage.locator('#nav [data-view="tracks"]').click();
      await spotPage.getByText('راجع تقدّمك',{exact:true}).waitFor();
      await spotPage.locator('#nav [data-view="progress"]').click();
      await spotPage.locator('#bb-sp-title').filter({hasText:'أدوات ومساعدة'}).waitFor();
      await spotPage.locator('#workspace-tools > summary').click();
      await spotPage.getByText('عرفت طريقك داخل BLACKBOX').waitFor({state:'visible'});
      assert.equal(await spotPage.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'spotlight fits '+viewport.width+'px');
      await spotPage.locator('.bb-sp-next').click();
      assert.equal(await spotPage.locator('.bb-sp-preview:not([hidden])').count(),0,'closing does not reload workspace');
      await spotPage.locator('.bb-sp-replay').click();
      await spotPage.locator('.bb-sp-preview:not([hidden])').waitFor();
      await spotPage.locator('.bb-sp-skip').click();
      assert.equal(await spotPage.locator('.bb-sp-preview:not([hidden])').count(),0);
      assert.deepEqual(errors,[],'no spotlight JavaScript errors');
      console.log('PASS BLACKBOX spotlight '+viewport.width+'px: real navigation, finish, replay, skip');
    } finally {await spotContext.close();}
  }
  // Lab Engine works without accounts, uploads or third-party requests.
  const purpleOutput=await promisify(execFile)('python3',[resolve(root,'training-kit/purple-team/pt-002-session-lab.py')],{timeout:10000});
  for(const viewport of [{width:320,height:740},{width:1440,height:900}]){
    const ctx=await browser.newContext({viewport});
    const page=await ctx.newPage();
    const errors=[],external=[];
    page.on('pageerror',error=>errors.push(error.message));
    await ctx.route('**/*',route=>{
      if(new URL(route.request().url()).origin===origin)return route.continue();
      external.push(new URL(route.request().url()).hostname);return route.abort();
    });
    try{
      await page.goto(origin+'/training-kit/purple-team/index.html?lab=PT-002');
      await page.locator('#purple-title').filter({hasText:'احتواء جلسات الهوية'}).waitFor();
      assert.equal(await page.locator('#purple-list button').count(),2);
      assert.equal(await page.locator('#purple-script').getAttribute('download'),'pt-002-session-lab.py');
      assert.equal(new URL(await page.locator('#purple-case').getAttribute('href')).searchParams.get('case'),'INC-0417');
      const go=async n=>{await page.locator('[data-purple-step="'+n+'"]').click();assert.equal(await page.locator('[data-purple-panel]:visible').count(),1);assert.equal(await page.locator('[data-purple-panel="'+n+'"]').isVisible(),true);};
      assert.equal(await page.locator('[data-purple-panel="0"]').isVisible(),true);
      await go(5);
      assert.match(await page.locator('#purple-finish-status').innerText(),/غير مكتملة/);
      await go(0);
      await page.locator('#purple-next').click();
      assert.equal(await page.locator('[data-purple-panel="1"]').isVisible(),true);
      const localTools=page.locator('#purple-local-tools');
      assert.equal(await localTools.evaluate(el=>el.open),false,'optional local tools remain collapsed by default');
      await go(2);
      await page.locator('#purple-mode').selectOption('independent');
      assert.equal(await page.locator('#purple-execution-guide').isVisible(),false);
      await page.locator('#purple-mode').selectOption('guided');
      assert.equal(await page.locator('#purple-execution-guide').isVisible(),true);
      const browserLab=page.locator('#purple-browser-lab');
      const command=browserLab.locator('.purple-command-form input');
      const runCommand=async value=>{await command.fill(value);await browserLab.getByRole('button',{name:'تنفيذ الأمر',exact:true}).click();};
      assert.equal(await command.isDisabled(),true,'room starts stopped');
      await browserLab.getByRole('button',{name:'تشغيل بيئة التدريب',exact:true}).click();
      await runCommand('not-an-allowed-command');
      assert.match(await browserLab.locator('.purple-room-feedback').innerText(),/غير متاح/);
      await runCommand('check old-employee');
      await browserLab.getByRole('button',{name:'إبطال جلسات الموظف',exact:true}).click();
      await browserLab.getByRole('button',{name:'فحص old-employee',exact:true}).click();
      await browserLab.getByRole('button',{name:'فحص other-user',exact:true}).click();
      const simulationRows=(await browserLab.locator('pre').innerText()).split('\n').map(JSON.parse);
      assert.deepEqual(simulationRows.map(row=>row.allowed??row.revoked),[true,2,false,true]);
      assert(simulationRows.every(row=>row.source==='browser-simulation'));
      assert.equal(await browserLab.locator('.purple-room-tasks progress').evaluate(el=>el.value),4);
      await browserLab.getByRole('button',{name:'إيقاف البيئة',exact:true}).click();
      assert.equal(await command.isDisabled(),true);
      await go(3);
      const incident=page.locator('#purple-incident-view');
      await incident.locator('.purple-log-lines label').first().waitFor();
      await incident.locator('input[type=search]').fill('mfa_denied');
      assert.equal(await incident.locator('.purple-log-lines label').count(),2);
      await incident.locator('input[type=checkbox]').first().check();
      assert.match(await incident.locator('textarea').inputValue(),/pt-002-incident\.txt:7.*mfa_denied/);
      await incident.locator('input[type=search]').fill('download');
      assert.equal(await incident.locator('.purple-log-lines label').count(),1);
      assert.match(await incident.locator('textarea').inputValue(),/mfa_denied/,'selection survives search');
      await go(1);
      await localTools.locator('summary').click();
      await page.locator('#purple-source').filter({hasText:'offline session containment'}).waitFor();
      assert.equal(await page.locator('#purple-file').isVisible(),true);
      await page.locator('#purple-file').setInputFiles({name:'result.jsonl',mimeType:'text/plain',buffer:Buffer.from(purpleOutput.stdout)});
      await page.locator('#purple-status[data-state="valid"]').waitFor();
      assert.match(await page.locator('#purple-status').innerText(),/ليست إثباتًا/);
      await localTools.locator('summary').click();
      assert.equal(await page.locator('#purple-status').isVisible(),true,'validation stays visible after closing optional tools');
      assert.equal(await page.locator('#purple-file').isVisible(),false);
      await go(4);
      const question=page.locator('.purple-challenge-card').first();
      assert.equal(await page.locator('.purple-challenge-card').count(),3);
      await question.locator('input').fill('9');
      await question.getByRole('button',{name:'تحقق من الإجابة'}).click();
      assert.match(await question.locator('[role=status]').innerText(),/غير صحيح/);
      await question.getByRole('button',{name:'تلميح تدريجي'}).click();
      assert.equal(await question.locator('li').count(),1);
      await question.locator('input').fill('٢');
      await question.getByRole('button',{name:'تحقق من الإجابة'}).click();
      assert.match(await page.locator('#purple-challenge-progress').innerText(),/1 \/ 3/);
      assert.equal(await question.locator('input').isDisabled(),true);
      for(const [index,answer] of [[1,'other-user'],[2,'false']]){
        const card=page.locator('.purple-challenge-card').nth(index);
        await card.locator('input').fill(answer);
        await card.getByRole('button',{name:'تحقق من الإجابة'}).click();
      }
      await go(5);
      assert.match(await page.locator('#purple-finish-status').innerText(),/اكتملت مهمة التدريب المحلية/);

      await go(2);
      assert.equal((await browserLab.locator('pre').innerText()).split('\n').length,4,'execution survives stage change');
      await go(4);
      assert.equal(await question.locator('input').isDisabled(),true,'solved challenge survives stage change');
      await go(1);
      await localTools.locator('summary').click();
      await page.locator('#purple-file').setInputFiles({name:'bad.jsonl',mimeType:'text/plain',buffer:Buffer.from('{"event":"control_test"}')});
      await page.locator('#purple-status[data-state="invalid"]').waitFor();
      await page.locator('.purple-filter-options summary').click();
      await page.locator('#purple-category').selectOption('web');
      assert.equal(await page.locator('#purple-list button').count(),1);
      await page.locator('#purple-list button').click();
      await page.locator('#purple-title').filter({hasText:'ضوابط SQL'}).waitFor();
      assert.equal(await page.locator('#purple-status').innerText(),'لم يتم فحص ملف بعد.');
      assert.match(await page.locator('#purple-challenge-progress').innerText(),/0 \/ 3/);
      assert.equal(new URL(await page.locator('#purple-case').getAttribute('href')).searchParams.get('case'),'INC-1101');
      assert.equal(await page.locator('[data-purple-panel="0"]').isVisible(),true,'lab switch resets stage');
      await go(2);
      assert.equal(await command.isDisabled(),true,'new room must be started separately');
      await browserLab.getByRole('button',{name:'تشغيل بيئة التدريب',exact:true}).click();
      await browserLab.locator('input[placeholder="Notebook"]').fill("Analyst's handbook");
      await browserLab.getByRole('button',{name:'اختبار البحث',exact:true}).click();
      await browserLab.getByRole('button',{name:'اختبار قراءة جدول العملاء',exact:true}).click();
      const sqlRows=(await browserLab.locator('pre').innerText()).split('\n').map(JSON.parse);
      assert.equal(sqlRows[0].rows,1);
      assert.equal(sqlRows[1].outcome,'denied');
      await runCommand('search Missing product');
      assert.equal(await browserLab.locator('.purple-room-tasks progress').evaluate(el=>el.value),3);
      await command.press('ArrowUp');
      assert.equal(await command.inputValue(),'search Missing product');
      await runCommand('clear');
      assert.equal(await browserLab.locator('.purple-room-tasks progress').evaluate(el=>el.value),3,'clear preserves objectives');
      assert.doesNotMatch(await browserLab.locator('pre').innerText(),/browser-simulation/);
      page.once('dialog',dialog=>dialog.accept());
      await runCommand('reset');
      assert.equal(await browserLab.locator('.purple-room-tasks progress').evaluate(el=>el.value),0,'confirmed reset clears objectives');

      await go(3);
      await incident.locator('.purple-log-lines label').first().waitFor();
      assert.equal(await incident.locator('textarea').inputValue(),'','incident selection resets on lab switch');
      await incident.locator('input[type=search]').fill('req-7284');
      assert.equal(await incident.locator('.purple-log-lines label').count(),5);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'Lab Engine fits viewport');
      assert.deepEqual(errors,[]);
      assert.deepEqual(external,[]);
      await page.locator('[data-purple-step="5"]').click();
      assert.equal(await page.locator('#purple-verified-start').isDisabled(),true);
      assert.equal(await page.locator('#purple-verified-receipt').isDisabled(),true);
      assert.match(await page.locator('#purple-verified-status').innerText(),/غير مفعّل/);
      await page.goto(origin+'/training-kit/purple-team/index.html?lab=PT-002&assessment=defensive#purple-verified');
      assert.equal(await page.locator('#purple-verified-role').inputValue(),'defensive');
      // Replace just the assessment section to remove the disabled production
      // controller; exercise the actual UI module with an injected local adapter.
      await page.evaluate(async()=>{
        const section=document.querySelector('#purple-verified');section.replaceWith(section.cloneNode(true));
        const {mountPurpleAssessment}=await import('/assets/modules/training/purple-assessment-ui.js');
        window.__purpleRequests=[];window.__invalidatePurple=null;window.__purpleFailSubmit=false;
        mountPurpleAssessment(()=> 'PT-002',{configured:true,connect:async()=>({
          close(){},watchInvalidated(fn){window.__invalidatePurple=fn;return()=>{};},
          async begin(id){window.__purpleRequests.push(id);return {sessionId:'fixture-session',expiresAtMs:Date.now()+60000,challenge:{scenario:'Synthetic scenario for browser UI test only.',tasks:['alpha','beta','gamma'].map(id=>({id,prompt:'Fixture question '+id}))}};},
          async receipt(id){window.__purpleRequests.push(id);return {assessmentId:id,bestScore:30,maxScore:30};},
          async submit(_session,responses){window.__purpleRequests.push(responses);if(window.__purpleFailSubmit)throw Error('synthetic-network-failure');return {score:20,bestScore:30};}
        })});
      });
      await page.locator('#purple-verified-start').click();
      await page.locator('#purple-verified-content form').waitFor();
      assert.equal(await page.locator('#purple-verified-role').isDisabled(),true);
      for(const input of await page.locator('#purple-verified-content input').all())await input.fill('fixture');
      await page.locator('#purple-verified-content button[type=submit]').click();
      await page.locator('#purple-verified-status').filter({hasText:'نتيجة أكدها الخادم'}).waitFor();
      assert.match(await page.locator('#purple-verified-status').innerText(),/20 \/ 30/);
      assert.equal(await page.evaluate(()=>window.__purpleRequests[0]),'PT-002-defensive');
      assert.equal(await page.evaluate(()=>window.__purpleRequests[1].length),3);
      await page.evaluate(()=>{window.__purpleFailSubmit=true;});
      await page.locator('#purple-verified-start').click();
      await page.locator('#purple-verified-content form').waitFor();
      assert.equal(await page.locator('#purple-verified-receipt').isDisabled(),true);
      for(const input of await page.locator('#purple-verified-content input').all())await input.fill('fixture');
      await page.locator('#purple-verified-content button[type=submit]').click();
      await page.locator('#purple-verified-status').filter({hasText:'تعذّر تأكيد الطلب'}).waitFor();
      await page.locator('#purple-verified-receipt').click();
      await page.locator('#purple-verified-status').filter({hasText:'أفضل نتيجة محفوظة: 30 / 30'}).waitFor();
      assert.match(await page.locator('#purple-verified-status').innerText(),/لا تؤكد نتيجة آخر محاولة/);
      await page.evaluate(()=>window.__invalidatePurple());
      assert.doesNotMatch(await page.locator('#purple-verified-status').innerText(),/30 \/ 30/);
      assert.match(await page.locator('#purple-verified-status').innerText(),/تغيّر حساب/);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      assert.deepEqual(errors,[]);
      assert.deepEqual(external,[]);
      console.log('PASS Purple Team Lab Engine '+viewport.width+'px: filtering, local evidence validation, safe links and lab switching');
    }finally{await ctx.close();}
  }
  // Real standalone pages with external fonts intentionally unavailable.
  for(const viewport of [{width:320,height:740},{width:390,height:844},{width:1440,height:1000}]){
    const ctx=await browser.newContext({viewport});const page=await ctx.newPage();const errors=[],external=[];
    page.on('pageerror',e=>errors.push(e.message));await ctx.route('**/*',route=>{if(new URL(route.request().url()).origin===origin)return route.continue();external.push(route.request().url());return route.abort();});
    try{
      await navigate(page,'/pro.html');await page.locator('.suite-lede').waitFor();
      const pro=await page.locator('.suite-lede').evaluate(el=>{
        const rgb=s=>{const match=s.match(/^rgba?\(([0-9.]+),\s*([0-9.]+),\s*([0-9.]+)(?:,\s*([0-9.]+))?\)$/);if(!match||match[4]!==undefined&&Number(match[4])!==1)throw new Error('Expected opaque computed RGB: '+s);return match.slice(1,4).map(Number);};
        const lum=c=>c.map(x=>x/255).map(x=>x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4).reduce((a,x,i)=>a+x*[0.2126,0.7152,0.0722][i],0);
        let bg=el;while(bg&&getComputedStyle(bg).backgroundColor==='rgba(0, 0, 0, 0)')bg=bg.parentElement;
        const a=lum(rgb(getComputedStyle(el).color)),b=lum(rgb(getComputedStyle(bg||document.body).backgroundColor));
        return {contrast:(Math.max(a,b)+0.05)/(Math.min(a,b)+0.05),overflow:document.documentElement.scrollWidth>innerWidth,font:getComputedStyle(el).fontFamily};
      });
      assert(pro.contrast>=4.5,'Pro Arabic copy has readable contrast '+JSON.stringify(pro));assert.equal(pro.overflow,false);
      await navigate(page,'/training-kit/browser-terminal/index.html?guided=1');
      await page.locator('#terminal-form button:enabled').waitFor();
      const terminal=await page.locator('#command').evaluate(el=>({font:getComputedStyle(el).fontFamily,placeholder:getComputedStyle(el,'::placeholder').fontFamily,direction:getComputedStyle(el).direction,align:getComputedStyle(el).textAlign,placeholderDirection:getComputedStyle(el,'::placeholder').direction,overflow:document.documentElement.scrollWidth>innerWidth}));
      assert.match(terminal.font,/IBM Plex Sans Arabic/);assert.match(terminal.placeholder,/IBM Plex Sans Arabic/);assert.equal(terminal.direction,'rtl');assert.equal(terminal.align,'right');assert.equal(terminal.placeholderDirection,'rtl');assert.equal(terminal.overflow,false);
      await page.locator('#command').fill('pwd');
      const typed=await page.locator('#command').evaluate(el=>({direction:getComputedStyle(el).direction,align:getComputedStyle(el).textAlign}));
      assert.deepEqual(typed,{direction:'ltr',align:'left'});
      await page.locator('#command').fill('');
      assert.equal(await page.locator('#command').evaluate(el=>getComputedStyle(el).direction),'rtl');
      const compact=await page.locator('#output').evaluate(el=>({height:el.getBoundingClientRect().height,scroll:getComputedStyle(el).overflowY}));
      assert.equal(compact.scroll,'auto');
      if(viewport.width<=760)assert(compact.height>=128&&compact.height<=180,'compact mobile output: '+JSON.stringify(compact));else assert.equal(compact.height,290);
      const shortcuts=await page.getByRole('group',{name:'مساعدة في كتابة الأوامر',exact:true}).evaluate(el=>({direction:getComputedStyle(el).direction,buttons:[...el.querySelectorAll('button')].map(b=>({text:b.textContent,left:b.getBoundingClientRect().left,top:b.getBoundingClientRect().top,height:b.getBoundingClientRect().height,width:b.getBoundingClientRect().width}))}));
      assert.equal(shortcuts.direction,'ltr');assert.deepEqual(shortcuts.buttons.map(b=>b.text),['help','pwd','ls','cd','cat','grep']);
      assert(shortcuts.buttons.every(b=>b.height>=44&&b.width>=44),'shortcut touch targets');
      assert(shortcuts.buttons.slice(1).every((b,i)=>b.top>shortcuts.buttons[i].top+1||b.left>shortcuts.buttons[i].left),'left-to-right within each wrapped row');
      assert.equal(await page.getByRole('group',{name:'مساعدة في كتابة الأوامر',exact:true}).locator('#reset').count(),0);
      assert.equal(await page.locator('.next-task #task-progress').count(),1);
      assert.equal(await page.locator('#task-progress').count(),1);
      assert.equal(await page.locator('#task-progress').evaluate(n=>n.value),0);
      await page.getByRole('group',{name:'مساعدة في كتابة الأوامر',exact:true}).locator('[data-command="pwd"]').click();
      assert.equal(await page.locator('#command').inputValue(),'pwd');
      await page.locator('#terminal-form button').click();
      assert.equal(await page.locator('#task-progress').evaluate(n=>n.value),1);
      assert.match(await page.locator('#progress-label').innerText(),/1 \/ 5/);
      assert.match(await page.locator('#terminal-next-task').innerText(),/اعرض/);
      for(const cmd of ['ls','cd lab','cat README.txt','grep FAILED logs/auth.log']){await page.locator('#command').fill(cmd);await page.locator('#terminal-form button').click();}
      assert.equal(await page.locator('#task-progress').evaluate(n=>n.value),5);
      assert.match(await page.locator('#output').innerText(),/login FAILED/);
      await page.locator('#reset').click();assert.equal(await page.locator('#task-progress').evaluate(n=>n.value),0);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
      assert.match(await page.locator('#progress-label').innerText(),/0 \/ 5/);
      console.log('PASS Arabic maintenance standalone '+viewport.width+'px: '+JSON.stringify({pro,terminal,compact,shortcuts}));
      // Exercise the actual default guest demonstration, not only ?guided=1.
      await navigate(page,'/training-kit/browser-terminal/index.html?demo=dec23');
      await page.locator('#terminal-form button:enabled').waitFor();
      const draft='Synthetic login evidence suggests a sequence requiring corroboration; it does not prove compromise.';
      const findings=page.locator('#findings');
      const submit=page.locator('#independent-report button[type=submit]');
      const question=page.locator('#auth-question-overview');
      const prompts=question.locator('ol li');
      assert.deepEqual(await prompts.allTextContents(),['كم محاولة دخول فشلت؟','متى نجح الدخول؟','هل يكفي السجل لإثبات اختراق الحساب؟ ولماذا؟']);
      assert.match(await page.locator('#investigation-start').innerText(),/المطلوب منك:.*بالترتيب/);
      assert.match(await page.locator('#lab-description').innerText(),/فريق SOC.*مهمتك/);
      const terminalBrief=page.locator('#auth-terminal-brief');
      const evidenceStatus=page.locator('#auth-evidence-status');
      assert(await terminalBrief.isVisible());
      assert.match(await terminalBrief.innerText(),/auth\.log/);
      assert.match(await terminalBrief.innerText(),/ls.*تنفيذ/);
      assert.equal(await terminalBrief.evaluate(el=>el.getBoundingClientRect().bottom<=document.querySelector('#output').getBoundingClientRect().top),true);
      assert.equal(await page.locator('#auth-method').evaluate(el=>el.open),false);
      await page.locator('#auth-method summary').click();
      assert.match(await terminalBrief.innerText(),/help.*[\s\S]*cat/);
      assert.doesNotMatch(await terminalBrief.innerText(),/09:03|192\.0\.2\.10/);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      await page.locator('#auth-method summary').click();
      assert.equal(await evidenceStatus.getAttribute('data-ready'),'false');
      assert.equal(await page.locator('#answer-link').getAttribute('href'),'#fact-count');
      assert.deepEqual(await page.locator('#independent-report .question-number').allTextContents(),['1','2','3']);
      assert.match(await page.locator('label[for="fact-count"]').innerText(),/كم محاولة دخول فشلت؟/);
      assert.match(await page.locator('label[for="fact-time"]').innerText(),/متى نجح الدخول؟/);
      assert.match(await page.locator('#analysis-prompt').innerText(),/هل يكفي السجل لإثبات اختراق الحساب؟ ولماذا؟/);
      assert.deepEqual(await page.locator('#independent-report input, #findings').evaluateAll(nodes=>nodes.map(n=>n.id)),['fact-count','fact-time','findings']);
      assert.doesNotMatch(await question.innerText(),/09:03|192\.0\.2\.10/);
      assert.equal(await question.evaluate(el=>{
        const rect=el.getBoundingClientRect();
        return rect.height>0 && rect.bottom<=innerHeight && rect.bottom<=document.querySelector('#output').getBoundingClientRect().top;
      }),true,'show the investigation question before the shell without scrolling');
      assert.equal(await page.locator('#findings').getAttribute('aria-describedby'),'analysis-prompt');
      const primary=page.locator('#demo-continue');
      const fallback=page.locator('#existing-investigation-link');
      assert.equal(await page.locator('#guided-tasks').isVisible(),false);
      assert.equal(await primary.isVisible(),false);
      assert.equal(await fallback.isVisible(),false);
      await findings.fill(draft);
      await submit.click();
      assert.match(await page.locator('#report-status').innerText(),/افحص الأدلة/);
      assert.equal(await primary.isVisible(),false);
      for(const cmd of ['ls','cd lab','ls','head -n 1 logs/auth.log']){await page.locator('#command').fill(cmd);await page.locator('#terminal-form button').click();}
      assert.equal(await evidenceStatus.getAttribute('data-ready'),'false','a partial log is not a completed inspection');
      await page.locator('#command').fill('cat logs/auth.log');await page.locator('#terminal-form button').click();
      assert.equal(await evidenceStatus.getAttribute('data-ready'),'true');
      assert.match(await evidenceStatus.innerText(),/تم فحص سجل المصادقة كاملًا/);
      await page.locator('#answer-link').click();
      assert.equal(await page.evaluate(()=>document.activeElement.id),'fact-count','the answer link focuses the first question');
      await findings.fill('short');await submit.click();
      assert.equal(await primary.isVisible(),false);
      assert.equal(await fallback.isVisible(),false);
      await findings.fill(draft);await submit.click();
      assert.match(await page.locator('#report-status').innerText(),/أجب عن عدد/);
      assert.equal(await page.locator('#fact-review').isVisible(),false);
      await page.locator('#fact-count').fill('٢');
      await page.locator('#fact-time').fill(viewport.width===320?'09:04':'٠٩:٠٣');
      await submit.click();
      assert.match(await page.locator('#fact-review').innerText(),/عدد المحاولات الفاشلة: مطابق للسجل/);
      assert.match(await page.locator('#fact-review').innerText(),viewport.width===320?/وقت الدخول الناجح: راجع السجل/:/وقت الدخول الناجح: مطابق للسجل/);
      assert.match(await page.locator('#report-status').innerText(),/تم استلام التقرير/);
      assert.equal(await primary.isVisible(),true);
      assert.equal(await fallback.isVisible(),true);
      assert.equal(await primary.locator('a').getAttribute('href'),'https://www.cybertracelab.dev/demo/dec23/index.html');
      assert.equal(await fallback.locator('a').getAttribute('href'),'https://www.cybertracelab.dev/demo/dec23/fallback.html');
      assert.match(await fallback.locator('a').innerText(),/INC-0417.*Terminal/);
      // Wrapped inline text can leave the center of a link outside its hit area.
      for (const container of [primary, fallback]) {
        const link = container.locator('a');
        await link.evaluate(el => el.scrollIntoView({block:'center',behavior:'instant'}));
        assert.equal(await link.evaluate(el => {
          const r = el.getBoundingClientRect();
          return r.height >= 44 && el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
        }), true, 'guest handoff link center must be clickable at '+viewport.width+'px');
      }
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      page.once('dialog',dialog=>dialog.dismiss());
      await page.locator('#reset').click();
      assert.equal(await findings.inputValue(),draft);
      assert.equal(await fallback.isVisible(),true);
      page.once('dialog',dialog=>dialog.accept());
      await page.locator('#reset').click();
      assert.equal(await findings.inputValue(),'');
      assert.equal(await page.locator('#fact-count').inputValue(),'');
      assert.equal(await page.locator('#fact-time').inputValue(),'');
      assert.equal(await page.locator('#fact-review').isVisible(),false);
      assert.equal(await evidenceStatus.getAttribute('data-ready'),'false');
      assert.equal(await page.locator('#auth-method').evaluate(el=>el.open),false);
      assert.equal(await primary.isVisible(),false);
      assert.equal(await fallback.isVisible(),false);
      assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
      assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
      console.log('PASS default independent guest demo '+viewport.width+'px: report gate, primary and fallback, reset, no storage or network');
      // All independently assigned scenarios, including exam rehearsal, need a question before the shell.
      for(const [scenario,expected] of [['auth',/تسلسل محاولات الدخول/],['network',/أي? ?اتصال|ما الاتصال/],['linux',/صلاحيات الملفات/],['web',/صلاحية الوصول/]]){
        for(const exam of [false,true]){
          if(scenario==='auth'&&!exam)continue;
          await navigate(page,'/training-kit/browser-terminal/index.html?scenario='+scenario+(exam?'&exam=1':''));
          await page.locator('#terminal-form button:enabled').waitFor();
          const q=page.locator('#auth-question-overview');
          assert.match(await q.innerText(),expected);assert.match(await q.innerText(),/؟/);
          assert.match(await page.locator('#lab-description').innerText(),/أنت محلّل/);
          assert.equal(await q.locator('li').count(),3);
          assert.deepEqual(await q.locator('li').allTextContents(),await page.locator('#report-prompts li').allTextContents());
          assert.match(await page.locator('#investigation-start').innerText(),/تقريرك التحليلي/);
          assert.equal(await q.evaluate(el=>el.getBoundingClientRect().bottom<=document.querySelector('#output').getBoundingClientRect().top),true);
          assert.equal(await findings.getAttribute('aria-describedby'),'report-prompts analysis-prompt');
          assert.equal(await page.locator('#guided-tasks').isVisible(),false);
          assert.equal(await page.locator('#fact-fields').isVisible(),false);
          assert.equal(await page.locator('#auth-question-overview').isVisible(),true);
          assert.equal(await page.locator('#answer-link').getAttribute('href'),'#findings');
          assert.equal(await page.locator('#analysis-prompt').isVisible(),true);
          assert.equal(await page.locator('#auth-terminal-brief').isVisible(),true);
          assert.equal(await page.locator('#auth-method').isVisible(),!exam);
          assert.equal(await page.locator('#auth-evidence-status').getAttribute('data-ready'),'false');
          assert.doesNotMatch(await page.locator('#auth-terminal-brief').innerText(),/09:03|192\.0\.2\.15|R102|0666/);
          const files={auth:['auth.log'],network:['dns.log','flow.log','change.log'],linux:['files.log','audit.log','change.log'],web:['access.log','authorization.log','application.log']}[scenario];
          const run=async cmd=>{await page.locator('#command').fill(cmd);await page.locator('#terminal-form button').click();};
          await run('cd lab');
          await run('cat logs/'+files[0]);
          if(files.length>1)assert.equal(await page.locator('#auth-evidence-status').getAttribute('data-ready'),'false');
          for(const file of files.slice(1))await run('cat logs/'+file);
          assert.equal(await page.locator('#auth-evidence-status').getAttribute('data-ready'),'true');
          assert.equal(await primary.isVisible(),false);
          assert.equal(await page.locator('#institutional-panel').isVisible(),false);
          assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
          assert.doesNotMatch(await q.innerText(),/09:03|192\.0\.2\.15|R102|0666/);
          if(exam)assert.match(await page.locator('#investigation-start').innerText(),/دون درجة معتمدة/);
        }
      }
      assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
      console.log('PASS specific independent/exam questions, all scenarios '+viewport.width+'px');
    }finally{await ctx.close();}
  }
  for(const viewport of [{width:320,height:740},{width:390,height:844},{width:1440,height:1000}]){
    const ctx=await browser.newContext({viewport});const page=await ctx.newPage();const errors=[],external=[];
    page.on('pageerror',e=>errors.push(e.message));await ctx.route('**/*',route=>{if(new URL(route.request().url()).origin===origin)return route.continue();external.push(route.request().url());return route.abort();});
    try{
      await navigate(page,'/training-kit/joint-mission/index.html');
      await page.getByRole('button',{name:'أوافق على النطاق وأبدأ'}).click();
      const runMissionCommand=async cmd=>{await page.locator('#command').fill(cmd);await page.getByRole('button',{name:'تنفيذ',exact:true}).click();};
      if(viewport.width===320){
        await page.getByText('أمر مناسب لمجلدك الحالي',{exact:true}).click();
        await runMissionCommand('cd /');
        for(const cmd of ['pwd','ls ~','cd ~/lab','cat ~/lab/README.txt','grep FAILED ~/lab/logs/auth.log']){
          assert.equal(await page.locator('#jm-terminal-next-hint').innerText(),cmd);
          await runMissionCommand(cmd);
          if(cmd==='pwd'){await runMissionCommand('clear');assert.equal(await page.locator('#output').innerText(),'—');}
          if(!cmd.startsWith('grep'))await runMissionCommand('cd /');
        }
        assert.match(await page.locator('#jm-terminal-next-task').innerText(),/اكتملت المهام الأساسية/);
      }else{
        for(const cmd of ['pwd','ls','cd lab','cat README.txt','grep FAILED logs/auth.log'])await runMissionCommand(cmd);
      }
      await page.getByRole('button',{name:'تابع المرحلة التالية'}).click();
      for(const cmd of ['check old-employee','revoke employee','check old-employee','check other-user']){await page.locator('#command').fill(cmd);await page.getByRole('button',{name:'تنفيذ',exact:true}).click();}
      await page.getByRole('button',{name:'تابع المرحلة التالية'}).click();
      if(viewport.width===320){
        for(const id of ['E01','E02','E03','E04','E05','E06','E07'])await page.locator('input[value='+id+']').check();
        for(const id of ['E01','E02','E03','E04','E05','E06','E07'])await page.getByRole('button',{name:'أضف '+id,exact:true}).click();
        await page.locator('#conclusion').selectOption('suspected');
      }else{
        await page.getByText('استيراد إجابات الأدلة من CyberTrace',{exact:true}).click();
        const ids=['E01','E02','E03','E04','E05','E06','E07'];
        const packet={version:'JM-001.answers.v1',selection:ids,timeline:ids,conclusion:'suspected'};
        await page.locator('#evidence-packet').fill(JSON.stringify({...packet,score:100}));
        await page.getByRole('button',{name:'تحميل الإجابات للمراجعة'}).click();
        assert.match(await page.locator('#feedback').innerText(),/غير صالحة/);
        assert.equal(await page.locator('#progress').evaluate(n=>n.value),3);
        await page.locator('#evidence-packet').fill(JSON.stringify(packet));
        await page.getByRole('button',{name:'تحميل الإجابات للمراجعة'}).click();
        assert.equal(await page.locator('#evidence-packet').inputValue(),'');
        assert.equal(await page.locator('#progress').evaluate(n=>n.value),3);
      }
      await page.getByRole('button',{name:'راجع الأدلة والتحليل'}).click();
      await page.getByRole('button',{name:'انتقل إلى التقرير'}).click();
      for(const k of ['scope','evidence','analysis','response'])await page.locator('#report-'+k).fill('Synthetic training report section for browser verification.');
      for(const c of await page.locator('#stage-body input[type=checkbox]').all())await c.check();
      await page.getByRole('button',{name:'مراجعة التقرير النهائي'}).click();assert.match(await page.locator('#marks').innerText(),/100 \/ 100/);
      assert.equal(await page.locator('#progress').evaluate(n=>n.value),6);
      assert.equal(await page.locator('#final-report p').count(),4);
      assert.match(await page.locator('#final-report').innerText(),/Synthetic training report section/);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
      await page.getByRole('button',{name:'إعادة المهمة ومسح المحاولة'}).click();assert.equal(await page.locator('#progress').evaluate(n=>n.value),0);
      assert.equal(await page.locator('#final-report').count(),0);
      assert.deepEqual(errors,[]);assert.deepEqual(external,[]);console.log('PASS JM-001 operations room '+viewport.width+'px: engines, evidence, report, reset, no storage or network');
    }finally{await ctx.close();}
  }
  report.interactiveOnboardingVerified=true;
  console.log('PASS BLACKBOX first-visit mission simulation: VM network, allowlisted terminal, synthetic Nmap report, evidence, fresh replay, mobile 320/390/1440');
  const lifecycle = await promisify(execFile)(process.execPath, [resolve(root, 'scripts/test-training-plan-lifecycle.mjs')], {
    env: { ...process.env, BLACKBOX_TEST_URL: origin + '/?view=plan' }, timeout: 60000,
  });
  process.stdout.write(lifecycle.stdout);
  report.controlledAccountLifecycle = true;
  const sessionPages = await promisify(execFile)(process.execPath, [resolve(root, 'scripts/test-session-pages-browser.mjs')], {
    env: { ...process.env, BLACKBOX_TEST_URL: origin + '/' }, timeout: 120000,
  });
  process.stdout.write(sessionPages.stdout);
  report.readonlySessionPages = true;
  assert(localRequests.every(request => ['GET', 'HEAD'].includes(request.method)));
  console.log('PASS local-only fixture: accounts/grading disabled, analytics stubbed, no external requests or cloud writes');
} catch (error) {
  await mkdir(artifactDirectory, { recursive: true });
  try { if (activePage && !activePage.isClosed()) await activePage.screenshot({ path: resolve(artifactDirectory, 'failure.png'), fullPage: true }); } catch {}
  await writeFile(resolve(artifactDirectory, 'failure.json'), JSON.stringify({ ...report, failure: error.message }, null, 2));
  throw error;
} finally {
  clearTimeout(deadline);
  await browser.close();
  await new Promise(yes => server.close(yes));
}
