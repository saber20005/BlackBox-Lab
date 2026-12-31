import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createFirebaseBackend } from '../firebase-client.js';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
test('the synchronous startup layout only predicts unambiguous home routes', () => {
  const source = read('assets/modules/preferences/startup-layout.js');
  for (const [search, expected] of [
    ['', 'home'], ['?utm_source=demo', 'home'], ['?view=home', 'home'],
    ['?track=logs&stage=0', 'pending'], ['?view=tracks', 'pending'],
    ['?view=home&view=tracks', 'pending'], ['?view=home&track=logs', 'pending'],
    ['?intro=1', 'pending'], ['?stage=0', 'pending'], ['?view=unknown', 'pending'],
  ]) {
    const dataset = {};
    runInNewContext(source, { URLSearchParams, window: { location: { search } }, document: { documentElement: { dataset } } });
    assert.equal(dataset.bbView, expected, search);
  }
});
test('public home has an early hero and route bootstrap without inline scripts or late font swap', () => {
  const html = read('index.html');
  assert.match(html, /data-bb-workspace-shell data-bb-view="home"/);
  assert.ok(html.indexOf('src="./assets/modules/preferences/startup-layout.js"') < html.indexOf('href="./assets/styles/styles.css"'));
  assert.match(html, /id="bb-fonts"[^>]+display=optional/);
  assert.match(html, /id="content"[^>]*>\s*<div class="training-home bb-startup-home">[\s\S]*?data-bb-startup-hero[\s\S]*?class="bb-workbench-description"/);
  const css = read('assets/styles/dashboard-refresh.css');
  assert.match(css, /min-block-size: calc\(100svh - 5rem\)/);
  assert.doesNotMatch(css, /scrollbar-gutter: stable/, "do not offset the fixed bottom navigation");
  assert.match(css, /html:not\(\[data-bb-view=home\]\) #content > \.bb-startup-home/);
});
const config = { enabled: true, firebase: { apiKey: 'demo', projectId: 'demo', authDomain: 'example.invalid' }, providers: { email: true, google: true } };
function authFixture(existing = false) {
  const namedApp = { name: 'blackbox-accounts' }, auth = {}, calls = [];
  const local = {}, indexed = {}, session = {}, resolver = {};
  const appSDK = {
    getApps: () => existing ? [namedApp] : [],
    initializeApp: (options, name) => { calls.push(['app', options, name]); return namedApp; },
  };
  const authSDK = {
    indexedDBLocalPersistence: indexed, browserLocalPersistence: local, browserSessionPersistence: session,
    browserPopupRedirectResolver: resolver,
    initializeAuth: (app, deps) => { calls.push(['init', app, deps]); return auth; },
    getAuth: app => { calls.push(['reuse', app]); return auth; },
    setPersistence: async (instance, value) => { calls.push(['persistence', instance, value]); },
    onAuthStateChanged: (instance, callback) => { calls.push(['observe', instance]); callback(null); return () => {}; },
    signInWithEmailAndPassword: (instance, email, password) => { calls.push(['email', instance, email, password]); },
    GoogleAuthProvider: class GoogleAuthProvider {},
    signInWithPopup: (instance, provider, suppliedResolver) => { calls.push(['popup', instance, provider, suppliedResolver]); return 'popup'; },
  };
  return { calls, auth, namedApp, local, indexed, session, resolver, authSDK, loaders: { loadAppSDK: async () => { calls.push(['load', 'app']); return appSDK; }, loadAuthSDK: async () => { calls.push(['load', 'auth']); return authSDK; } } };
}
test('initial Auth restores the same persistence without eager popup resolver, Google explicitly supplies it', async () => {
  const f = authFixture();
  const backend = await createFirebaseBackend(config, f.loaders);
  assert.deepEqual(f.calls.filter(c => c[0] === 'load').map(c => c[1]), ['app', 'auth']);
  assert.deepEqual(f.calls.find(c => c[0] === 'init'), ['init', f.namedApp, { persistence: [f.indexed, f.local, f.session] }]);
  assert.deepEqual(f.calls.find(c => c[0] === 'persistence'), ['persistence', f.auth, f.local]);
  assert.equal(f.calls.some(c => c[0] === 'popup'), false);
  let restored = false;
  backend.onUserChanged(user => { restored = user === null; });
  assert.equal(restored, true);
  backend.signInEmail('demo@example.invalid', 'fixture-password');
  assert.equal(f.calls.some(c => c[0] === 'email' && c[1] === f.auth), true);
  assert.equal(backend.signInGoogle(), 'popup');
  const popup = f.calls.find(c => c[0] === 'popup');
  assert.equal(popup[1], f.auth);
  assert.ok(popup[2] instanceof f.authSDK.GoogleAuthProvider);
  assert.equal(popup[3], f.resolver);
});
test('existing named Auth is reused and persistence remains local', async () => {
  const f = authFixture(true);
  await createFirebaseBackend(config, f.loaders);
  assert.deepEqual(f.calls.find(c => c[0] === 'reuse'), ['reuse', f.namedApp]);
  assert.equal(f.calls.some(c => c[0] === 'init' || c[0] === 'app'), false);
  assert.deepEqual(f.calls.find(c => c[0] === 'persistence'), ['persistence', f.auth, f.local]);
});
