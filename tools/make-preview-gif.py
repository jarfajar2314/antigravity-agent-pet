# What: renders docs/preview.gif, an animated tour of the cat's scenes.
# When: 2026-11-28. Project/host: antigravity-agent-pet, any machine with node, Python and Pillow.
# Input: sidecars/pet/pet.js. It runs the panel's own drawing code, so no browser or screen capture.
import json
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
SCENES = ["dots", "scratch", "coffee", "walk", "yarn", "edit", "command", "search", "read", "done"]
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
process.stdout.write(JSON.stringify({ frames, label: elements.label.textContent }));
"""


def capture(scene):
    pet = (ROOT / "sidecars" / "pet" / "pet.js").as_uri()
    command = ["node", "--input-type=module", "-e", CAPTURE_JS, "--", pet, scene, str(FRAMES_PER_SCENE)]
    return json.loads(subprocess.run(command, check=True, capture_output=True, text=True, encoding="utf-8").stdout)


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


def main():
    label_font = font(20)
    frames = []
    for scene in SCENES:
        data = capture(scene)
        frames += [render(rects, data["label"], label_font) for rects in data["frames"]]
    target = ROOT / "docs" / "preview.gif"
    frames[0].save(target, save_all=True, append_images=frames[1:], duration=100, loop=0, optimize=True)
    print(f"{target.name}: {len(frames)} rendered frames, {target.stat().st_size} bytes")


if __name__ == "__main__":
    main()
