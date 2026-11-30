// What: reads and writes the Agent Pet panel settings (language, sound, activity details, view).
// When: 2026-11-28. Project/host: antigravity-agent-pet, local workstation.
// Input: settings file in the plugin data directory; updates sent by the panel.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { stateDir } from './state.mjs';

const DEFAULTS = { lang: 'en', sound: false, details: true, view: 'room' };
const VALID = {
  lang: (value) => value === 'en' || value === 'id',
  sound: (value) => typeof value === 'boolean',
  details: (value) => typeof value === 'boolean',
  view: (value) => value === 'room' || value === 'classic',
};

// Not named *.json, so latestId() never mistakes it for a conversation.
const settingsPath = () => join(stateDir(), 'settings.cfg');

// Keeps only known keys with valid values, so a bad file or request cannot add anything.
const clean = (input) =>
  Object.fromEntries(Object.entries(VALID).filter(([key, ok]) => ok(input?.[key])).map(([key]) => [key, input[key]]));

export function readSettings() {
  try {
    return { ...DEFAULTS, ...clean(JSON.parse(readFileSync(settingsPath(), 'utf8'))) };
  } catch {
    return { ...DEFAULTS };
  }
}

export function writeSettings(patch) {
  const next = { ...readSettings(), ...clean(patch) };
  mkdirSync(stateDir(), { recursive: true });
  writeFileSync(settingsPath(), JSON.stringify(next));
  return next;
}
