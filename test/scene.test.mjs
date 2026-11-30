// What: checks which animation the panel picks for each state.
// When: 2026-11-28. Project/host: antigravity-agent-pet. Input: sample states; no DOM, no server.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../sidecars/pet/pet.js';

const { TEXT, toolKind, pickScene, pickQuip } = globalThis.petLogic;

test('maps tool names to animations', () => {
  const cases = {
    write_file: 'edit', edit_file: 'edit', run_command: 'command', grep_search: 'search',
    view_file: 'read', list_dir: 'read', search_web: 'web', read_url_content: 'web', mystery: 'command',
    generate_image: 'paint', send_message: 'send', view_image: 'read',
  };
  for (const [tool, kind] of Object.entries(cases)) assert.equal(toolKind(tool), kind, tool);
});

test('every tool animation has a label and quips in both languages', () => {
  for (const lang of ['en', 'id']) {
    for (const kind of ['web', 'paint', 'send', 'edit', 'command', 'search', 'read', 'oops']) {
      assert.ok(TEXT[lang].labels[kind], `${lang} label ${kind}`);
      assert.ok(TEXT[lang].quips[kind]?.length, `${lang} quips ${kind}`);
    }
  }
});

test('holds the last tool animation, then returns to thinking', () => {
  const state = { updatedAt: 10_000, recent: [{ tool: 'edit_file', ok: true, at: 10_000 }] };
  assert.equal(pickScene(state, 'thinking', 13_999), 'edit');
  assert.equal(pickScene(state, 'thinking', 14_000), 'dots');
  assert.equal(pickScene(state, 'working', 90_000), 'edit');
});

test('is startled briefly by a failed tool, even when a later one succeeds', () => {
  const state = {
    updatedAt: 10_500,
    recent: [{ tool: 'read_file', ok: true, at: 10_500 }, { tool: 'run_command', ok: false, at: 10_000 }],
  };
  assert.equal(pickScene(state, 'thinking', 11_999), 'oops');
  assert.equal(pickScene(state, 'working', 11_999), 'oops');
  assert.equal(pickScene(state, 'thinking', 12_000), 'read');
  assert.equal(pickScene(state, 'done', 11_000), 'done');
});

test('changes behaviour during a long think and loops', () => {
  const state = { updatedAt: 0, recent: [] };
  const at = (seconds) => pickScene(state, 'thinking', seconds * 1000);
  assert.deepEqual([1, 13, 25, 37, 49, 61].map(at), ['dots', 'scratch', 'coffee', 'walk', 'yarn', 'scratch']);
});

test('end states override the tool animation', () => {
  const state = { updatedAt: 1000, recent: [{ tool: 'run_command', ok: true, at: 1000 }] };
  for (const status of ['done', 'error', 'waiting', 'idle']) assert.equal(pickScene(state, status, 1001), status);
});

test('only busy scenes have quips', () => {
  assert.ok(pickQuip('coffee', 0));
  assert.equal(pickQuip('done', 0), '');
});
