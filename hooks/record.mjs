// What: Antigravity lifecycle hook that records agent activity for the Agent Pet panel.
// When: 2026-11-28. Project/host: antigravity-agent-pet, local workstation.
// Input: hook payload JSON on stdin, event name as argv[2]. Output: {} on stdout.
// Hooks block the agent loop, so this must stay fast and must never fail the agent.
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readSettings } from '../shared/settings.mjs';
import { readState, reduce, safeId, stateDir } from '../shared/state.mjs';

try {
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  const payload = JSON.parse(input.replace(/^﻿/, ''));
  const id = safeId(payload.conversationId);
  if (id) {
    const { details } = readSettings();
    const next = reduce(readState(id), process.argv[2], payload, Date.now(), { details });
    const dir = stateDir();
    mkdirSync(dir, { recursive: true });
    const target = join(dir, `${id}.json`);
    const temp = `${target}.${process.pid}.tmp`;
    writeFileSync(temp, JSON.stringify(next));
    try {
      renameSync(temp, target);
    } catch {
      // Windows can refuse the rename while the file is open; drop this update.
      rmSync(temp, { force: true });
    }
  }
} catch (err) {
  process.stderr.write(`agent-pet: ${err.message}\n`);
}
process.stdout.write('{}');
