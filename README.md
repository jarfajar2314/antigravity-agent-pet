# Agent Pet for Antigravity

An orange pixel cat that keeps you company in the Antigravity side pane while the agent works.
It has a little office: the cat walks to the spot that matches what the agent just did, and
subagents join as more cats.

![The room: cats walk in through the door, work at the desk, bookshelf, easel and mail slot, then leave](docs/room.gif)

> **Unofficial plugin**, not affiliated with or endorsed by Google. The sidecar web UI fields it
> relies on were not found in Google's public sidecar docs, so an app update can break it.

## Screenshots

### Room

Taken in Antigravity while testing v0.3.0 before its release. In the released version the main
agent's gold marker also has a dark edge.

![Agent Pet in the side pane: four subagents work in the room, listed below it with their latest tools](docs/screenshot-room-subagents.png)

![Agent Pet in the side pane: the cat stands by the globe after a search_web call](docs/screenshot-room.png)

### Classic

Taken in Antigravity with v0.1.0. The single cat shown here is now the **Classic** view.

![Agent Pet in the side pane: the cat reads a book while the feed lists read_file calls](docs/screenshot-reading.png)

![Agent Pet in the side pane: the cat types on a keyboard after a run_command call](docs/screenshot-command.png)

## Animations

The Classic view, rendered in demo mode. The cats in the room use the same animations.

![An animated tour of the cat: thinking, writing, searching, reading, painting, sending and more](docs/preview.gif)

![Twelve scenes: coffee, scratching, yarn, writing, command, search, reading, web, painting, sending a message, a failed tool and done](docs/animations.png)

## Subagent list

Rendered in demo mode with sample data.

![The panel with the room above a list of running and finished subagents, one small cat each](docs/subagents.png)

## Room

The room is the default view. Pick **Room** or **Classic** at the bottom of the panel.

| The agent | Where the cat goes |
|---|---|
| edits a file, runs a command | the computer desk |
| reads, searches | the bookshelf |
| browses the web | the globe |
| generates an image | the easel, where the picture fills in |
| sends a message | the mail slot |
| thinks for a long while | the rug, or a short walk |
| is idle | the cushion |

- Right after the model is called, and while it waits or a tool fails, the cat reacts where it stands.
- The cat with the gold marker is the main agent. Up to four running subagents get their own cats;
  the rest are counted above the door. A subagent walks in, and when it finishes it celebrates (or
  shows its error) and walks out.
- A cat is seen at work for at least a few seconds before it moves on, so the room can lag behind
  the feed. Only the latest request is kept, so some visits are skipped. The list and the feed are
  the exact record.
- The wall clock shows your local time.

## Features

- Reacts to the agent: thinking, waiting on a background task, done, error, napping.
- Changes behaviour during a long think: scratching, coffee, walking, playing with yarn.
- Has an animation per kind of tool: editing, commands, search, reading, web, image generation,
  sending a message.
- Gets startled for a moment when a tool fails.
- Shows a live feed of tool names, a timer and a tool count.
- Shows a short detail per tool, such as the file name and lines or a command summary (default on).
- Lists the conversation's subagents under the picture, each with its own small cat, grouped into
  running and finished. A subagent's own subagents get their own rows, marked with who spawned
  them. For an image generator the small cat paints until it finishes.
- English or Indonesian (`EN | ID`, default English).
- Optional chime when the agent is done (default off). Click the cat to make it celebrate.

## Compatibility

Checked on Windows 11 with Node.js 24 and Antigravity (the desktop agent app): installed on
2.35.2, still working after the update to 2.36.0. macOS, Linux, Antigravity IDE and the CLI are
untested. `node` must be on `PATH`.

## How it works

`hooks.json` → `hooks/record.mjs` → state file → `sidecars/pet/main.mjs` → side pane

The panel draws on a plain 2D canvas: `sidecars/pet/pet.js` draws the cat and `room.js` the room.

The subagent list also reads one internal Antigravity file per subagent:
`~/.gemini/antigravity/brain/<conversation>/.system_generated/subagents/<id>.json`. The format
is not documented, so an app update can break the list; the rest of the panel keeps working.

## What it runs and stores

**Read the code before installing.** Hooks run `node` commands on your machine during agent runs.

- Hooks used: `PreInvocation`, `PostToolUse` and `Stop`. `PreToolUse` is deliberately not used,
  because it must return a permission decision.
- Stored per conversation: status, timestamps, tool names, a success flag, a tool count and,
  while **Show activity details** is on (the default), one short detail for these tools:

  | Tool | Detail |
  |---|---|
  | `read_file` | file name and line range |
  | `edit_file`, `write_file` | file name |
  | `run_command` | the short summary sent with the call, not the command line |
  | `search_web` | search query |
  | `webview_browser` | stated intention |
  | `invoke_subagent` | subagent role |
  | `generate_image` | image name |

  A detail is cut to 80 characters (plus the line range). The hook receives prompts and tool
  arguments; folders, file content, command lines, prompts, messages and scripts are not saved.
- **A detail can still contain sensitive text**, for example in a file name, a query or a
  summary. Turn the option off to stop saving details: the panel stops showing saved ones, and a
  conversation's saved details are removed from its file at its next event. Files of other
  conversations keep theirs.
- Location: `~/.gemini/antigravity/plugin_data/agent-pet/state/`. State files are not cleaned up
  automatically. The panel settings are saved there in `settings.cfg`.
- For the subagent list the sidecar only reads: each subagent's role (served only while activity
  details are on, and not saved by the plugin) and the start of its conversation id.
- The sidecar listens on `127.0.0.1`. Its read requests need no token, so other programs on the
  same machine can read the activity and details listed above. Saving settings goes through a
  `POST` request, which the sidecar SDK checks against its UI token.
- The plugin's own code sends nothing to the internet. It uses the sidecar SDK that ships with
  Antigravity, which also registers its own endpoints for messaging conversations.

## Install

The commands are for PowerShell. Run them only on a first install.

1. Back up the Antigravity config:

```powershell
Copy-Item "$env:USERPROFILE\.gemini\config\config.json" "$env:USERPROFILE\.gemini\config\config.json.bak-agent-pet"
```

2. Clone this repository into a folder named `agent-pet` inside the plugins folder. Plugins are
   enabled by default, so the hooks become active.

```powershell
git clone https://github.com/jarfajar2314/antigravity-agent-pet.git "$env:USERPROFILE\.gemini\config\plugins\agent-pet"
```

3. Check whether the sidecar started. On 2.35.2 a running Antigravity detected the new plugin,
   added an `agent-pet/pet` entry to `config.json` and started the sidecar by itself.

```powershell
Get-Content "$env:USERPROFILE\.gemini\antigravity\sidecar_data\agent-pet\pet\logs\sidecar.log" -Tail 5
```

4. Only if it did not start: Google's docs say sidecars are disabled by default. In
   `~/.gemini/config/config.json`, set `"enabled": true` on the `agent-pet/pet` entry in the
   `sidecars` map. Add the entry only if it is missing, never a second one, and keep other keys.
   Save as UTF-8 **without BOM**, then restart Antigravity.

```json
"sidecars": {
  "agent-pet/pet": { "enabled": true }
}
```

## Use

1. In a conversation, open the side pane and pick **Plugins** → **Agent Pet**.
2. Send a prompt that reads a file. The tool should show up in the feed after it finishes.

A restored sound setting needs one click in the panel before the chime can play.

## Troubleshooting

- **Agent Pet is not listed, or the panel is blank:** check the sidecar log (install step 3).
- **The panel stays idle:** check that the hooks write state files.

```powershell
Get-ChildItem "$env:USERPROFILE\.gemini\antigravity\plugin_data\agent-pet\state"
```

## Update

Pull the new version, then quit Antigravity completely and start it again. Reopening the panel
alone did not load a new version in our check.

Coming from v0.2.0: the panel now opens in the room. Pick **Classic** to get the single cat back.

Coming from v0.1.0: activity details are new and **on by default**. Read
[What it runs and stores](#what-it-runs-and-stores), and turn the option off in the panel if you
do not want them.

```powershell
git -C "$env:USERPROFILE\.gemini\config\plugins\agent-pet" pull
```

## Uninstall

1. Quit Antigravity.
2. Remove the `agent-pet/pet` entry from `config.json`. Restore the backup only if the file is
   broken and nothing else changed since the install.
3. Remove the plugin and its saved data:

```powershell
Remove-Item -Recurse -Force "$env:USERPROFILE\.gemini\config\plugins\agent-pet"
```

```powershell
Remove-Item -Recurse -Force "$env:USERPROFILE\.gemini\antigravity\plugin_data\agent-pet"
```

## Limits

- A tool appears only after it finishes, so tool animations show what **just** happened.
- In the room, resting cats keep apart, but walking cats can pass over each other. Cats only have a
  front view, also while walking.
- At the usual panel width the room's pixels are not all the same size, and the cats are smaller
  than in the Classic view.
- CPU, one 60 s sample each on one Windows 11 machine with the agent idle, as a share of one core
  across all Antigravity processes: 2.6% with the panel closed, 12.1% with the Classic view and 13.9%
  with the room. It was not measured while cats were walking or with subagents.
- The cat cannot show that the agent is waiting for your approval: no hook for that was found.
- A busy state with no update for 10 minutes shows as idle, even during one very long step.
- Tool animations are matched by patterns in the tool name; unknown tools use the command
  animation. Seen in real runs: `write_file`, `edit_file`, `run_command`, `read_file`,
  `search_marketplace`, `webview_browser`, `invoke_subagent`, `generate_image` and
  `send_message`.
- The subagent list shows subagents active in the current turn: at most 12 rows, down to three
  levels. If the conversation finishes and a later message wakes it, subagents that finished
  well before that can drop off the list.
- Every subagent gets its own state file, so the state folder grows faster when they are used.

## Development

No Antigravity needed. Open `sidecars/pet/index.html` in a browser for demo mode.

| Query | Effect |
|---|---|
| `?demo=<status>` | Pin a status: `idle`, `thinking`, `working`, `waiting`, `done`, `error` |
| `?scene=<scene>` | Pin an animation: `dots`, `scratch`, `coffee`, `walk`, `yarn`, `edit`, `command`, `search`, `read`, `web`, `paint`, `send`, `oops` |
| `?demo=working&subagents` | Preview the subagent list |
| `&lang=id` | Preview Indonesian |
| `&view=room` or `&view=classic` | Pin the view; `?scene=` alone shows the Classic cat |
| `&time=HH:MM` | Set the room's wall clock |

Run the tests from the repository folder:

```powershell
node --test test/detail.test.mjs test/panel.test.mjs test/record.test.mjs test/room.test.mjs test/scene.test.mjs test/settings.test.mjs test/subagents.test.mjs
```

After changing the drawing code, regenerate the animated previews (needs Python with Pillow):

```powershell
python tools/make-preview-gif.py
```

## License

[MIT](LICENSE)
