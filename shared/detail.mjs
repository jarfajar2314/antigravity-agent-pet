// What: picks the short, display-safe detail of a tool call for the activity feed.
// When: 2026-11-30. Project/host: antigravity-agent-pet, local workstation.
// Input: toolCall.name and toolCall.args from the PostToolUse hook payload.

const MAX_LENGTH = 80;

// Control and bidi characters could break or disguise a feed line.
const UNSAFE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g;

export function cleanText(value) {
  if (typeof value !== 'string') return '';
  const text = value.replace(UNSAFE, ' ').replace(/\s+/g, ' ').trim();
  const chars = [...text];
  return chars.length > MAX_LENGTH ? `${chars.slice(0, MAX_LENGTH - 1).join('')}…` : text;
}

// Only the last path segment is kept, never the folders.
const fileName = (path) => (typeof path === 'string' ? path.split(/[\\/]/).filter(Boolean).pop() || '' : '');

function lineRange({ StartLine: start, EndLine: end }) {
  if (Number.isInteger(start) && Number.isInteger(end)) return ` #L${start}-${end}`;
  if (Number.isInteger(start)) return ` #L${start}`;
  return Number.isInteger(end) ? ` #L1-${end}` : '';
}

const named = (args) => cleanText(fileName(args.Path));

// An allowlist: every other tool and field (command lines, file content, prompts, messages) is ignored.
const PICK = {
  read_file: (args) => named(args) && `${named(args)}${lineRange(args)}`,
  edit_file: named,
  write_file: named,
  run_command: (args) => cleanText(args.toolSummary),
  search_web: (args) => cleanText(args.query),
  webview_browser: (args) => cleanText(args.intention),
  invoke_subagent: (args) => cleanText(args.Role),
  generate_image: (args) => cleanText(args.ImageName),
};

export function toolDetail(name, args) {
  if (!Object.hasOwn(PICK, name) || !args || typeof args !== 'object') return '';
  return PICK[name](args);
}
