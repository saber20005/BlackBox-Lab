import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('development-only files are excluded from root and PWA deployment inputs', () => {
  const rules = new Set(readFileSync(new URL('../.vercelignore', import.meta.url), 'utf8').split(/\r?\n/));
  for (const prefix of ['', 'experience/']) {
    for (const path of ['.agents/', '.specify/', '.codex/', 'specs/', 'docs/engineering/', 'AGENTS.md']) {
      assert.ok(rules.has('/' + prefix + path), 'Missing Vercel exclusion: ' + prefix + path);
    }
  }
  assert.ok(rules.has('experience/.git'));
});
