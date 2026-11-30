// What: runs the panel in the room view against a stub DOM, and checks what the room draws.
// When: 2026-11-30. Project/host: antigravity-agent-pet. Input: demo data; no browser, no server.
import assert from 'node:assert/strict';
import { test } from 'node:test';

// The stub canvas only knows filled rectangles: any other drawing call would throw.
const rects = [];
let redraws = 0;
const context = {
  fillStyle: '',
  clearRect() {
    rects.length = 0;
    redraws++;
  },
  fillRect(x, y, w, h) { rects.push({ x, y, w, h, color: this.fillStyle }); },
};
// The subagent rows get a canvas of their own, so they do not mix with what the room draws.
const rowContext = { fillStyle: '', clearRect() {}, fillRect() {} };
const element = (canvas = rowContext) => ({
  addEventListener() {}, setAttribute(name, value) { this[name] = value; }, replaceChildren() {}, append() {},
  insertBefore() {}, remove() {}, classList: { toggle() {} }, children: [], dataset: {}, textContent: '',
  getContext: () => canvas,
});
const elements = {};
globalThis.document = {
  documentElement: {}, hidden: false, addEventListener() {}, querySelectorAll: () => [],
  createElement: () => element(), getElementById: (id) => (elements[id] ||= element(id === 'stage' ? context : rowContext)),
};
globalThis.window = {};
globalThis.location = { search: '?demo=working&subagents&time=03:00', protocol: 'file:' };
const timers = [];
const realInterval = globalThis.setInterval;
const realTimeout = globalThis.setTimeout;
globalThis.setInterval = (fn, ms) => timers.push({ fn, ms });
globalThis.setTimeout = () => {};
await import('../sidecars/pet/room.js');
await import('../sidecars/pet/pet.js');
await new Promise((resolve) => setImmediate(resolve));
globalThis.setInterval = realInterval;
globalThis.setTimeout = realTimeout;

const room = globalThis.petRoom;

test('the panel opens in the room view and draws it with rectangles inside the canvas', () => {
  assert.equal(elements.stage.width, room.W);
  assert.equal(elements.stage.height, room.H);
  assert.equal(elements.stage['data-view'], 'room');
  assert.deepEqual(timers.map((timer) => timer.ms), [50, 100], 'the sprite timer must stay last');
  for (const timer of timers) timer.fn();
  assert.ok(rects.length > 500);
  for (const { x, y, w, h, color } of rects) {
    assert.ok(typeof color === 'string' && color, 'every rectangle has a colour');
    assert.ok([x, y, w, h].every(Number.isInteger), `${x},${y},${w},${h}`);
    assert.ok(x >= 0 && y >= 0 && x + w <= room.W && y + h <= room.H, `outside the room: ${x},${y},${w},${h}`);
  }
});

test('a still room is drawn again only when something in it changes', () => {
  const [move, sprite] = timers;
  const realNow = Date.now;
  const frozen = realNow();
  Date.now = () => frozen;
  // Let the cats arrive: a long gap between steps moves them straight to their places.
  for (let i = 0; i < 3; i++) move.fn();
  sprite.fn();
  let before = redraws;
  for (let i = 0; i < 20; i++) move.fn();
  assert.equal(redraws, before, 'the movement timer draws nothing while no cat walks');
  before = redraws;
  for (let i = 0; i < 40; i++) sprite.fn();
  Date.now = realNow;
  assert.ok(redraws > before, 'the animation still runs');
  assert.ok(redraws - before <= 40);
});

test('the room can leave out the walls and floor for a caller that keeps a copy', () => {
  const count = (background) => {
    const office = room.createRoom();
    office.sync([{ key: room.MAIN, scene: 'dots', running: true }], 0, { reset: true });
    let drawn = 0;
    room.render(() => drawn++, office, {
      tick: 0, now: 0, time: new Date(), art: { cat() {}, held() {} }, background,
    });
    return drawn;
  };
  let backdrop = 0;
  room.drawBackground(() => backdrop++);
  assert.ok(backdrop > 500);
  assert.equal(count(true) - count(false), backdrop);
});

const agent = (key, scene) => ({ key, scene, running: true });

// Draws one frame of an office and returns what was asked of the pen and the cat art.
function frame(agents, time = new Date(2026, 10, 30, 3, 0)) {
  const office = room.createRoom();
  office.sync(agents, 0, { reset: true });
  const drawn = [];
  const cats = [];
  const held = [];
  room.render((...rect) => drawn.push(rect.join(',')), office, {
    tick: 3, now: 0, time,
    art: { cat: (scene, tick, place) => cats.push({ scene, ...place }), held: (scene) => held.push(scene) },
  });
  return { drawn: drawn.join(';'), cats, held };
}

test('the desk worker keeps its keyboard on the desk, and other desk workers do not', () => {
  const { cats, held } = frame([agent(room.MAIN, 'command'), agent('a', 'edit')]);
  assert.equal(cats.length, 2);
  assert.deepEqual(held, ['command']);
});

test('the clock follows the time, and waiting subagents are counted above the door', () => {
  const alone = frame([agent(room.MAIN, 'dots')]).drawn;
  assert.notEqual(frame([agent(room.MAIN, 'dots')], new Date(2026, 10, 30, 15, 30)).drawn, alone);
  const crowd = frame([agent(room.MAIN, 'dots'), ...[1, 2, 3, 4, 5, 6].map((n) => agent(`s${n}`, 'read'))]);
  assert.equal(crowd.cats.length, room.MAX_SUBS + 1);
  assert.ok(!alone.includes('186,54,11,9,#16161a'));
  assert.ok(crowd.drawn.includes('186,54,11,9,#16161a'));
});
