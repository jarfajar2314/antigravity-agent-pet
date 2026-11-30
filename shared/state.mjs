// What: state file location, reader and event reducer shared by the hook and the sidecar.
// When: 2026-11-28. Project/host: antigravity-agent-pet, local workstation.
// Input: Antigravity hook payloads; JSON state files under the plugin data directory.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { toolDetail } from './detail.mjs';

// Hooks and sidecars get different data dir variables, so both use one fixed path.
export const stateDir = () =>
  process.env.AGENT_PET_DIR || join(homedir(), '.gemini', 'antigravity', 'plugin_data', 'agent-pet', 'state');

const RECENT_LIMIT = 12;

export const safeId = (id) => (/^[A-Za-z0-9_-]{1,128}$/.test(id || '') ? id : '');

export const emptyState = () => ({ status: 'idle', startedAt: 0, updatedAt: 0, toolCount: 0, recent: [] });

export function readState(id) {
  try {
    return JSON.parse(readFileSync(join(stateDir(), `${id}.json`), 'utf8'));
  } catch {
    return null;
  }
}

export function latestId() {
  try {
    const dir = stateDir();
    const files = readdirSync(dir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => ({ id: f.slice(0, -5), at: statSync(join(dir, f)).mtimeMs }))
      .sort((a, b) => b.at - a.at);
    return files[0]?.id || '';
  } catch {
    return '';
  }
}

function stopStatus(payload) {
  if (payload.terminationReason === 'USER_CANCELED') return 'idle';
  if (payload.terminationReason === 'ERROR' || payload.error) return 'error';
  return payload.fullyIdle === false ? 'waiting' : 'done';
}

export const withoutDetails = (state) => ({ ...state, recent: state.recent.map(({ detail, ...item }) => item) });

// Keeps tool names, flags and timestamps. With `details`, also the allowlisted detail from detail.mjs.
// Prompts and raw tool arguments are never kept.
export function reduce(previous, event, payload, now, { details = false } = {}) {
  let state = { ...emptyState(), ...previous, updatedAt: now };
  // Turning details off also removes the ones already saved for this conversation.
  if (!details) state = withoutDetails(state);
  const turnEnded = ['idle', 'done', 'error'].includes(state.status);

  if (event === 'Stop') {
    state.status = stopStatus(payload);
    return state;
  }
  if (turnEnded) {
    Object.assign(state, { startedAt: now, toolCount: 0, recent: [] });
  }
  if (event === 'PreInvocation') {
    state.status = 'thinking';
  } else if (event === 'PostToolUse') {
    state.status = 'working';
    state.toolCount += 1;
    const tool = String(payload.toolCall?.name || 'tool').slice(0, 64);
    const item = { tool, ok: !payload.error, at: now };
    const detail = details ? toolDetail(payload.toolCall?.name, payload.toolCall?.args) : '';
    if (detail) item.detail = detail;
    state.recent = [item, ...state.recent].slice(0, RECENT_LIMIT);
  }
  return state;
}
