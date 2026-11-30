// What: lists the subagents of a conversation, joined with the pet state of each one.
// When: 2026-11-30. Project/host: antigravity-agent-pet, local workstation.
// Input: <brain>/<parentId>/.system_generated/subagents/<childId>.json, an internal and
// undocumented Antigravity format, plus the pet state files. Read only; any problem gives no list.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { cleanText } from './detail.mjs';
import { emptyState, readState, safeId, withoutDetails } from './state.mjs';

const LIMIT = 12;
// Same limit the panel uses for a conversation that stopped reporting.
const STALE_MS = 10 * 60 * 1000;
// A child that reported this shortly before the parent's new turn is still shown.
const GRACE_MS = 15 * 1000;
const BUSY = ['thinking', 'working', 'waiting'];
// A subagent can spawn its own; they are listed down to this depth.
const MAX_DEPTH = 3;
// Antigravity generates images in a subagent of this type, which reports the tool only at the end.
const IMAGE_TYPE = 'image-generator';

const brainDir = () => process.env.AGENT_PET_BRAIN_DIR || join(homedir(), '.gemini', 'antigravity', 'brain');

// The link file is written when the subagent is spawned. Its `state` field stays "alive"
// after the subagent finishes, so it is not used.
function readLinks(parentId) {
  const dir = join(brainDir(), parentId, '.system_generated', 'subagents');
  return readdirSync(dir).flatMap((name) => {
    const id = name.endsWith('.json') ? safeId(name.slice(0, -5)) : '';
    if (!id) return [];
    try {
      const path = join(dir, name);
      const link = JSON.parse(readFileSync(path, 'utf8'));
      const { role, typeName } = link?.subagentDescriptor || {};
      return [{ id, spawnedAt: Math.round(statSync(path).mtimeMs), role, image: typeName === IMAGE_TYPE }];
    } catch {
      return [];
    }
  });
}

function describe(link, { details, now }) {
  const saved = readState(link.id);
  const child = { ...emptyState(), ...saved };
  const lastSeen = saved ? child.updatedAt : link.spawnedAt;
  // No state yet means it was just spawned and has not reported.
  const busy = !saved || BUSY.includes(child.status);
  const running = busy && now - lastSeen <= STALE_MS;
  const state = details ? child : withoutDetails(child);
  return {
    key: link.id.slice(0, 8),
    // The role is text written by the agent, so it follows the details option.
    name: details ? cleanText(link.role) : '',
    spawnedAt: link.spawnedAt,
    running,
    status: busy && !running ? 'idle' : saved ? child.status : 'thinking',
    startedAt: child.startedAt || link.spawnedAt,
    updatedAt: lastSeen,
    toolCount: child.toolCount,
    recent: state.recent.slice(0, 3),
    painting: running && link.image,
  };
}

// `parent` is the parent's pet state. Only subagents active since its current turn began are
// listed, because the folder keeps every subagent the conversation ever had. A subagent's own
// subagents (such as an image generator) are rows too: they follow it and carry its key.
export function listSubagents(parentId, parent, options) {
  const id = safeId(parentId);
  if (!id || !parent?.startedAt) return [];
  const since = parent.startedAt - GRACE_MS;

  const collect = (ownerId, parentKey, depth) => {
    let links;
    try {
      links = readLinks(ownerId);
    } catch {
      return [];
    }
    return links
      .sort((a, b) => a.spawnedAt - b.spawnedAt)
      .flatMap((link) => {
        const item = { ...describe(link, options), parentKey };
        const below = depth < MAX_DEPTH ? collect(link.id, item.key, depth + 1) : [];
        // Keep an older row when something below it is still listed.
        return item.updatedAt >= since || below.length ? [item, ...below] : [];
      });
  };

  return collect(id, '', 1).slice(-LIMIT);
}
