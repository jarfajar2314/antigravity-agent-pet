// What: checks settings defaults, persistence and validation, and that both languages are complete.
// When: 2026-11-28. Project/host: antigravity-agent-pet. Input: temp directory only; no server.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { readSettings, writeSettings } from '../shared/settings.mjs';
import { latestId } from '../shared/state.mjs';
import '../sidecars/pet/pet.js';

function tempDir(t) {
  const dir = mkdtempSync(join(tmpdir(), 'agent-pet-'));
  process.env.AGENT_PET_DIR = dir;
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('defaults to English with sound off and details on', (t) => {
  tempDir(t);
  assert.deepEqual(readSettings(), { lang: 'en', sound: false, details: true });
});

test('saves one setting without losing the other', (t) => {
  tempDir(t);
  writeSettings({ lang: 'id' });
  writeSettings({ sound: true });
  assert.deepEqual(readSettings(), { lang: 'id', sound: true, details: true });
  writeSettings({ details: false });
  assert.deepEqual(readSettings(), { lang: 'id', sound: true, details: false });
});

test('ignores unknown keys, bad values and a broken file', (t) => {
  const dir = tempDir(t);
  const defaults = { lang: 'en', sound: false, details: true };
  writeSettings({ lang: 'fr', sound: 'yes', details: 'no', extra: 'x' });
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'settings.cfg'), 'utf8')), defaults);
  assert.equal(latestId(), '');
  writeFileSync(join(dir, 'settings.cfg'), 'not json');
  assert.deepEqual(readSettings(), defaults);
});

test('both languages cover the same texts', () => {
  const { en, id } = globalThis.petLogic.TEXT;
  assert.deepEqual(Object.keys(id).sort(), Object.keys(en).sort());
  for (const group of ['labels', 'quips', 'groups', 'ended']) {
    assert.deepEqual(Object.keys(id[group]).sort(), Object.keys(en[group]).sort(), group);
  }
});
