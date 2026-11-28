// What: checks the hook end to end (stdin -> state file) and that no prompt or args are stored.
// When: 2026-11-28. Project/host: antigravity-agent-pet. Input: sample payloads; temp dir only.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const hook = fileURLToPath(new URL('../hooks/record.mjs', import.meta.url));

function run(dir, event, payload) {
  const input = typeof payload === 'string' ? payload : JSON.stringify(payload);
  return execFileSync(process.execPath, [hook, event], {
    input, encoding: 'utf8', env: { ...process.env, AGENT_PET_DIR: dir }, stdio: ['pipe', 'pipe', 'pipe'],
  });
}

test('records a turn without storing prompts or tool arguments', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'agent-pet-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const base = { conversationId: 'abc-123', lastUserInput: 'PRIVATE_PROMPT' };
  const read = () => JSON.parse(readFileSync(join(dir, 'abc-123.json'), 'utf8'));

  assert.equal(run(dir, 'PreInvocation', base), '{}');
  assert.equal(read().status, 'thinking');

  const toolCall = { name: 'run_command', args: { CommandLine: 'PRIVATE_ARG' } };
  assert.equal(run(dir, 'PostToolUse', { ...base, toolCall, error: 'exit status 1' }), '{}');
  assert.equal(read().status, 'working');
  assert.equal(read().toolCount, 1);
  assert.equal(read().recent[0].ok, false);

  assert.equal(run(dir, 'Stop', { ...base, terminationReason: 'NO_TOOL_CALL', fullyIdle: true }), '{}');
  assert.equal(read().status, 'done');
  assert.doesNotMatch(readFileSync(join(dir, 'abc-123.json'), 'utf8'), /PRIVATE/);

  run(dir, 'PreInvocation', base);
  assert.equal(read().toolCount, 0);
});

test('maps stop reasons', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'agent-pet-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const status = (payload) => {
    run(dir, 'Stop', { conversationId: 'c1', ...payload });
    return JSON.parse(readFileSync(join(dir, 'c1.json'), 'utf8')).status;
  };
  assert.equal(status({ terminationReason: 'ERROR' }), 'error');
  assert.equal(status({ terminationReason: 'USER_CANCELED' }), 'idle');
  assert.equal(status({ terminationReason: 'NO_TOOL_CALL', fullyIdle: false }), 'waiting');
});

test('never fails the agent on bad input or a path-like conversation id', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'agent-pet-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  assert.equal(run(dir, 'Stop', 'not json'), '{}');
  assert.equal(run(dir, 'Stop', { conversationId: '../escape' }), '{}');
  assert.deepEqual(readdirSync(dir), []);
});
