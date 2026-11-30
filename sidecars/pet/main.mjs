// What: sidecar server for the Agent Pet panel. Its only write is the panel settings file.
// When: 2026-11-28. Project/host: antigravity-agent-pet, local workstation.
// Input: state files written by hooks/record.mjs. Runs inside Antigravity's sidecar SDK.
import { readFileSync } from 'node:fs';
import { SidecarApp } from 'sidecar_sdk';
import { emptyState, latestId, readState, safeId, withoutDetails } from '../../shared/state.mjs';
import { readSettings, writeSettings } from '../../shared/settings.mjs';
import { listSubagents } from '../../shared/subagents.mjs';

const app = new SidecarApp();
const asset = (name) => () => readFileSync(new URL(name, import.meta.url), 'utf8');

app.page('/', asset('./index.html'));
app.page('/room.js', asset('./room.js'));
app.page('/pet.js', asset('./pet.js'));

app.api('/api/state', ({ conversationId }) => {
  // With a conversation id, never fall back to another conversation's activity.
  const id = conversationId ? safeId(conversationId) : latestId();
  const state = { ...emptyState(), ...(id && readState(id)) };
  // Older state files may still hold details; do not serve them while the option is off.
  const { details } = readSettings();
  const now = Date.now();
  const subagents = id ? listSubagents(id, state, { details, now }) : [];
  return { ...(details ? state : withoutDetails(state)), subagents, now };
}, 'GET');

app.api('/api/settings', () => readSettings(), 'GET');
// The SDK rejects non-GET requests that lack the sidecar UI token.
app.api('/api/settings', (data) => writeSettings(data), 'POST');

app.run();
