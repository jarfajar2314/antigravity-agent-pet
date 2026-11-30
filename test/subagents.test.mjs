// What: checks the subagent list: link files joined with child pet states.
// When: 2026-11-30. Project/host: antigravity-agent-pet. Input: temp directories only.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { listSubagents } from '../shared/subagents.mjs';
import '../sidecars/pet/pet.js';

const { rowScene } = globalThis.petLogic;

const NOW = 1_800_000_000_000;
const parent = { startedAt: NOW - 60_000 };

function setup(t) {
  const root = mkdtempSync(join(tmpdir(), 'agent-pet-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  process.env.AGENT_PET_DIR = join(root, 'state');
  process.env.AGENT_PET_BRAIN_DIR = join(root, 'brain');
  const links = join(root, 'brain', 'parent-1', '.system_generated', 'subagents');
  mkdirSync(links, { recursive: true });
  mkdirSync(join(root, 'state'));
  return {
    links,
    link(id, role, spawnedAt, { under = 'parent-1', typeName = 'self' } = {}) {
      const dir = join(root, 'brain', under, '.system_generated', 'subagents');
      mkdirSync(dir, { recursive: true });
      const path = join(dir, `${id}.json`);
      writeFileSync(path, JSON.stringify({
        conversationId: id, subagentDescriptor: { typeName, role }, state: 'SUBAGENT_STATE_ALIVE',
      }));
      utimesSync(path, spawnedAt / 1000, spawnedAt / 1000);
    },
    state(id, status, updatedAt, recent = []) {
      writeFileSync(join(root, 'state', `${id}.json`), JSON.stringify({
        status, startedAt: updatedAt - 5000, updatedAt, toolCount: recent.length, recent,
      }));
    },
  };
}

const list = (options = {}) => listSubagents('parent-1', parent, { details: true, now: NOW, ...options });

test('joins each link with the child state, in spawn order', (t) => {
  const f = setup(t);
  f.link('child-b', 'Writer 2', NOW - 20_000);
  f.link('child-a', 'Writer 1', NOW - 30_000);
  f.state('child-a', 'done', NOW - 10_000, [{ tool: 'send_message', ok: true, at: NOW - 11_000 }]);
  f.state('child-b', 'working', NOW - 1000, [{ tool: 'read_file', detail: 'a.txt', ok: true, at: NOW - 1000 }]);

  const [first, second] = list();
  assert.deepEqual([first.name, first.running, first.status, first.toolCount], ['Writer 1', false, 'done', 1]);
  assert.deepEqual([second.name, second.running, second.status], ['Writer 2', true, 'working']);
  assert.equal(second.recent[0].detail, 'a.txt');
});

test('shows a new subagent as starting, and an old silent one as stopped', (t) => {
  const f = setup(t);
  f.link('fresh', 'Fresh', NOW - 2000);
  assert.deepEqual([list()[0].running, list()[0].status, list()[0].toolCount], [true, 'thinking', 0]);

  f.state('fresh', 'working', NOW - 11 * 60_000);
  const old = listSubagents('parent-1', { startedAt: NOW - 12 * 60_000 }, { details: true, now: NOW });
  assert.deepEqual([old[0].running, old[0].status], [false, 'idle']);
});

test('leaves out subagents from earlier turns', (t) => {
  const f = setup(t);
  f.link('earlier', 'Earlier', NOW - 600_000);
  f.state('earlier', 'done', NOW - 500_000);
  f.link('just-before', 'Just before', NOW - 80_000);
  f.state('just-before', 'done', NOW - 70_000);
  assert.deepEqual(list().map((item) => item.name), ['Just before']);
});

test('lists a nested image generator as its own painting row after its spawner', (t) => {
  const f = setup(t);
  f.link('child-a', 'Slow Painter', NOW - 30_000);
  f.link('child-z', 'Slow Writer', NOW - 25_000);
  f.state('child-a', 'waiting', NOW - 20_000, [{ tool: 'invoke_subagent', ok: true, at: NOW - 20_000 }]);
  f.link('grand-1', 'Cat Generator', NOW - 20_000, { under: 'child-a', typeName: 'image-generator' });

  const rows = list();
  assert.deepEqual(rows.map((r) => r.name), ['Slow Painter', 'Cat Generator', 'Slow Writer']);
  const [painter, generator] = rows;
  assert.equal(generator.parentKey, painter.key);
  assert.equal(painter.parentKey, '');
  assert.equal(rowScene(generator, NOW), 'paint');
  assert.equal(rowScene(painter, NOW), 'waiting');

  f.state('grand-1', 'done', NOW - 1000);
  assert.deepEqual([list()[1].running, list()[1].painting], [false, false]);
});

test('keeps nested roles private, and stops at the depth limit', (t) => {
  const f = setup(t);
  f.link('level-1', 'PRIVATE_ONE', NOW - 5000, { typeName: 'image-generator' });
  f.link('level-2', 'PRIVATE_TWO', NOW - 4000, { under: 'level-1' });
  f.link('level-3', 'PRIVATE_THREE', NOW - 3000, { under: 'level-2' });
  f.link('level-4', 'PRIVATE_FOUR', NOW - 2000, { under: 'level-3' });
  const rows = list({ details: false });
  assert.equal(rows.length, 3);
  assert.equal(rows[0].painting, true);
  assert.doesNotMatch(JSON.stringify(rows), /PRIVATE/);
});
test('hides the role and tool details when details are off', (t) => {
  const f = setup(t);
  f.link('child-a', 'PRIVATE_ROLE', NOW - 5000);
  f.state('child-a', 'working', NOW - 1000, [{ tool: 'read_file', detail: 'PRIVATE_FILE', ok: true, at: NOW }]);
  const result = list({ details: false });
  assert.equal(result.length, 1);
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE/);
});

test('gives an empty list for missing, broken or unsafe input', (t) => {
  const f = setup(t);
  writeFileSync(join(f.links, 'broken.json'), 'not json');
  writeFileSync(join(f.links, 'bad name.json'), '{}');
  assert.deepEqual(list(), []);
  assert.deepEqual(listSubagents('no-such-parent', parent, { details: true, now: NOW }), []);
  assert.deepEqual(listSubagents('../parent-1', parent, { details: true, now: NOW }), []);
  assert.deepEqual(listSubagents('parent-1', { startedAt: 0 }, { details: true, now: NOW }), []);
});
