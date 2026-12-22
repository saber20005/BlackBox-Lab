import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');

test('desktop workspace navigation docks inline at >=1024px without covering content', () => {
  const css = read('../assets/styles/app-navigation.css');
  assert.match(css, /@media\(min-width:1024px\)/);
  assert.match(css, /\.sidebar #nav \{position:static;/);
});

test('mobile welcome tour keeps step numbers visible for unselected pills', () => {
  const css = read('../assets/styles/first-visit.css');
  assert.match(css, /\.bb-tour-progress button small b\{display:block/);
});

test('labs page avoids duplicate auto-opening modal after main tour and provides SEO tags', () => {
  const js = read('../lab-intro.js');
  const labs = read('../labs.html');
  assert.match(js, /blackbox\.first-visit-tour\.v1/);
  assert.match(labs, /<meta name="robots" content="index,follow">/);
  assert.match(labs, /<link rel="canonical" href="https:\/\/blackboxlab\.dev\/labs\.html">/);
  assert.match(labs, /property="og:image"/);
});

test('pro and evidence-labs pages provide canonical, og:image, and LTR eyebrow isolation', () => {
  const pro = read('../pro.html');
  const evidence = read('../evidence-labs.html');
  assert.match(pro, /<p class="suite-eyebrow" dir="ltr">ONE JOURNEY\. TWO LABS\.<\/p>/);
  assert.match(pro, /property="og:image"/);
  assert.match(evidence, /<link rel="canonical" href="https:\/\/blackboxlab\.dev\/evidence-labs\.html">/);
  assert.match(evidence, /property="og:image"/);
});
