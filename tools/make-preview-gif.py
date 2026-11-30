# What: renders docs/room.gif (a scripted visit to the room), docs/preview.gif (animated tour of the classic
# cat's scenes) and docs/animations.png (a grid of them).
# When: 2026-11-28, grid and room added 2026-11-30. Project/host: antigravity-agent-pet, any machine with node,
# Python and Pillow.
# Input: sidecars/pet/pet.js and room.js. It runs the panel's own drawing code, so no browser or screen capture.
import json
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
SCENES = ["dots", "scratch", "coffee", "walk", "yarn", "edit", "command", "search", "read", "web",
          "paint", "send", "oops", "done"]
# Grid cells as (scene, frame shown), picked so each prop is clearly visible.
GRID = [("coffee", 3), ("scratch", 3), ("yarn", 3), ("edit", 12), ("command", 3), ("search", 3),
        ("read", 3), ("web", 3), ("paint", 23), ("send", 16), ("oops", 3), ("done", 3)]
GRID_COLUMNS = 4
FRAMES_PER_SCENE = 24  # the panel draws every 100 ms, so 2.4 s per scene
SCALE = 6
SIZE = (64 * SCALE, 48 * SCALE + 64)
BACKGROUND = (22, 22, 26)
STAGE = (35, 35, 39)

# Stubs just enough of the DOM for pet.js, then records every fillRect per frame.
CAPTURE_JS = r"""
const [, petPath, scene, count] = process.argv;
let rects = [], tickFrame;
const element = () => ({ addEventListener() {}, setAttribute() {}, replaceChildren() {}, append() {},
  textContent: '', dataset: {}, getContext: () => ({
    set fillStyle(v) { this.color = v; },
    clearRect() { rects = []; },
    fillRect(x, y, w, h) { rects.push([x, y, w, h, this.color]); },
  }) });
const elements = {};
globalThis.document = { documentElement: {}, addEventListener() {}, querySelectorAll: () => [],
  createElement: element, getElementById: (id) => (elements[id] ||= element()) };
globalThis.window = {};
globalThis.location = { search: `?scene=${scene}`, protocol: 'file:' };
globalThis.setInterval = (fn) => { tickFrame = fn; };
globalThis.setTimeout = () => {};
await import(petPath);
await new Promise((resolve) => setImmediate(resolve));
const frames = [];
for (let i = 0; i < Number(count); i++) { tickFrame(); frames.push(rects); }
process.stdout.write(JSON.stringify({ frames, label: elements.label.textContent,
  quip: elements.quip.textContent }));
"""

# The same idea for the room: a fixed clock, a seeded random and a script of what the agents do.
ROOM_JS = r"""
const [, petPath, roomPath] = process.argv;
let rects = [];
const element = () => ({ addEventListener() {}, setAttribute() {}, replaceChildren() {}, append() {},
  insertBefore() {}, remove() {}, classList: { toggle() {} }, children: [], textContent: '', dataset: {},
  getContext: () => ({
    set fillStyle(v) { this.color = v; },
    clearRect() { rects = []; },
    fillRect(x, y, w, h) { rects.push([x, y, w, h, this.color]); },
  }) });
const elements = {};
globalThis.document = { documentElement: {}, hidden: false, addEventListener() {}, querySelectorAll: () => [],
  createElement: element, getElementById: (id) => (elements[id] ||= element()) };
globalThis.window = {};
globalThis.location = { search: '?demo=working&time=10:10', protocol: 'file:' };
let clock = Date.UTC(2026, 0, 1);
Date.now = () => clock;
let seed = 7;
Math.random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const timers = [];
globalThis.setInterval = (fn) => timers.push(fn);
globalThis.setTimeout = () => {};
await import(roomPath);
let office;
const create = globalThis.petRoom.createRoom;
globalThis.petRoom.createRoom = (...args) => (office = create(...args));
await import(petPath);
await new Promise((resolve) => setImmediate(resolve));
const [moveRoom, nextSprite] = timers;

const now = {};
// [second, agent, scene]. "done" ends a subagent; the main agent stays.
const script = [
  [0, 'main', 'dots'], [1, 'main', 'command'], [1.5, 'a', 'read'], [3, 'b', 'paint'], [8, 'c', 'send'],
  [9, 'main', 'web'], [13, 'd', 'scratch'], [14, 'a', 'edit'], [16, 'b', 'done'], [17, 'main', 'read'],
  [21, 'c', 'done'], [23, 'main', 'command'], [24, 'a', 'done'], [25, 'd', 'done'], [28, 'main', 'done'],
];
const SECONDS = 34;
const frames = [];
let next = 0;
let first = true;
// The panel moves the room every 50 ms; every second step becomes a 100 ms GIF frame.
for (let step = 0; step < SECONDS * 20; step++) {
  let changed = false;
  while (next < script.length && script[next][0] * 20 <= step) {
    const [, key, scene] = script[next++];
    now[key] = scene;
    changed = true;
  }
  if (changed) {
    office.sync(Object.entries(now).map(([key, scene], i) => ({
      key, scene, spawnedAt: i, running: key === 'main' || scene !== 'done',
    })), clock, { reset: first });
    first = false;
  }
  clock += 50;
  if (step % 2 === 0) nextSprite();
  moveRoom();
  if (step % 2 === 1) frames.push(rects.slice());
}
process.stdout.write(JSON.stringify(frames));
"""

ROOM_SIZE = (224, 196)
ROOM_SCALE = 3


def run_node(code, *args):
    command = ["node", "--input-type=module", "-e", code, "--", *args]
    return json.loads(subprocess.run(command, check=True, capture_output=True, text=True, encoding="utf-8").stdout)


def render_room(rects):
    image = Image.new("RGBA", ROOM_SIZE, STAGE + (255,))
    draw = ImageDraw.Draw(image)
    for x, y, w, h, color in rects:
        if w < 1 or h < 1:  # a canvas draws nothing for these
            continue
        box = [x, y, x + w - 1, y + h - 1]
        if color.startswith("rgba"):
            # Shadows are see-through, so they are blended on their own layer.
            red, green, blue, alpha = color[5:-1].split(",")
            layer = Image.new("RGBA", ROOM_SIZE, (0, 0, 0, 0))
            ImageDraw.Draw(layer).rectangle(box, fill=(int(red), int(green), int(blue), round(float(alpha) * 255)))
            image.alpha_composite(layer)
            draw = ImageDraw.Draw(image)
        else:
            draw.rectangle(box, fill=color)
    size = (ROOM_SIZE[0] * ROOM_SCALE, ROOM_SIZE[1] * ROOM_SCALE)
    return image.convert("RGB").resize(size, Image.NEAREST)


def save_room():
    sidecar = ROOT / "sidecars" / "pet"
    captured = run_node(ROOM_JS, (sidecar / "pet.js").as_uri(), (sidecar / "room.js").as_uri())
    frames = [render_room(rects) for rects in captured]
    target = ROOT / "docs" / "room.gif"
    frames[0].save(target, save_all=True, append_images=frames[1:], duration=100, loop=0, optimize=True)
    print(f"{target.name}: {len(frames)} rendered frames, {target.stat().st_size} bytes")


def capture(scene):
    pet = (ROOT / "sidecars" / "pet" / "pet.js").as_uri()
    return run_node(CAPTURE_JS, pet, scene, str(FRAMES_PER_SCENE))


def font(size):
    for name in ("segoeuib.ttf", "DejaVuSans-Bold.ttf", "Arial Bold.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default(size)


def render(rects, label, label_font):
    image = Image.new("RGB", SIZE, BACKGROUND)
    draw = ImageDraw.Draw(image)
    draw.rectangle([0, 0, SIZE[0] - 1, 48 * SCALE - 1], fill=STAGE)
    for x, y, w, h, color in rects:
        left, top = round(x * SCALE), round(y * SCALE)
        right, bottom = min(round((x + w) * SCALE), SIZE[0]), min(round((y + h) * SCALE), 48 * SCALE)
        if right > left and bottom > top:
            draw.rectangle([left, top, right - 1, bottom - 1], fill=color)
    draw.text((SIZE[0] / 2, 48 * SCALE + 32), label, font=label_font, fill=(232, 232, 236), anchor="mm")
    return image


def save_grid(captured, label_font, quip_font):
    gap, caption = 24, 34
    width, height = SIZE[0], SIZE[1] + caption
    rows = -(-len(GRID) // GRID_COLUMNS)
    sheet = Image.new("RGB", (GRID_COLUMNS * (width + gap) + gap, rows * (height + gap) + gap), BACKGROUND)
    for i, (scene, frame) in enumerate(GRID):
        data = captured[scene]
        cell = render(data["frames"][frame], data["label"], label_font)
        x, y = gap + (i % GRID_COLUMNS) * (width + gap), gap + (i // GRID_COLUMNS) * (height + gap)
        sheet.paste(cell, (x, y))
        ImageDraw.Draw(sheet).text((x + width / 2, y + SIZE[1] + 4), data["quip"], font=quip_font,
                                   fill=(170, 170, 178), anchor="mm")
    target = ROOT / "docs" / "animations.png"
    sheet.save(target, optimize=True)
    print(f"{target.name}: {len(GRID)} scenes, {target.stat().st_size} bytes")


def main():
    save_room()
    label_font = font(20)
    captured = {scene: capture(scene) for scene in SCENES}
    frames = []
    for scene in SCENES:
        data = captured[scene]
        frames += [render(rects, data["label"], label_font) for rects in data["frames"]]
    target = ROOT / "docs" / "preview.gif"
    frames[0].save(target, save_all=True, append_images=frames[1:], duration=100, loop=0, optimize=True)
    print(f"{target.name}: {len(frames)} rendered frames, {target.stat().st_size} bytes")
    save_grid(captured, label_font, font(15))


if __name__ == "__main__":
    main()
