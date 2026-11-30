// What: checks which tool argument reaches the activity feed, and that nothing else does.
// When: 2026-11-30. Project/host: antigravity-agent-pet. Input: sample tool calls; no files.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toolDetail } from '../shared/detail.mjs';

test('shows only the file name, with a line range when given', () => {
  const Path = 'C:\\Users\\someone\\project\\src\\App.tsx';
  assert.equal(toolDetail('read_file', { Path, StartLine: 1, EndLine: 640 }), 'App.tsx #L1-640');
  assert.equal(toolDetail('read_file', { Path, StartLine: 20 }), 'App.tsx #L20');
  assert.equal(toolDetail('read_file', { Path, EndLine: 50 }), 'App.tsx #L1-50');
  assert.equal(toolDetail('read_file', { Path: '/home/someone/notes.md' }), 'notes.md');
  assert.equal(toolDetail('edit_file', { Path, Target: 'PRIVATE', Replacement: 'PRIVATE' }), 'App.tsx');
  assert.equal(toolDetail('write_file', { Path, Content: 'PRIVATE' }), 'App.tsx');
  assert.equal(toolDetail('read_file', { StartLine: 1 }), '');
});

test('uses the summary of a command, never the command line', () => {
  assert.equal(toolDetail('run_command', { CommandLine: 'PRIVATE', toolSummary: 'List files' }), 'List files');
  assert.equal(toolDetail('run_command', { CommandLine: 'PRIVATE' }), '');
});

test('picks one field for the other listed tools', () => {
  assert.equal(toolDetail('search_web', { query: 'orange cat' }), 'orange cat');
  assert.equal(toolDetail('webview_browser', { intention: 'Open docs', script: 'PRIVATE' }), 'Open docs');
  assert.equal(toolDetail('invoke_subagent', { Role: 'Writer 1', Prompt: 'PRIVATE' }), 'Writer 1');
  assert.equal(toolDetail('generate_image', { ImageName: 'cat', Prompt: 'PRIVATE' }), 'cat');
});

test('ignores unlisted tools and unexpected input', () => {
  assert.equal(toolDetail('send_message', { Message: 'PRIVATE', toolSummary: 'PRIVATE' }), '');
  assert.equal(toolDetail('constructor', { query: 'PRIVATE' }), '');
  assert.equal(toolDetail('search_web', undefined), '');
  assert.equal(toolDetail('search_web', { query: { nested: 'PRIVATE' } }), '');
});

test('keeps one short line without control characters', () => {
  assert.equal(toolDetail('search_web', { query: ' a\r\n\tb\u202ec ' }), 'a b c');
  const long = toolDetail('search_web', { query: 'x'.repeat(200) });
  assert.equal([...long].length, 80);
  assert.ok(long.endsWith('…'));
});
