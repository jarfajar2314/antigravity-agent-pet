// What: checks the room logic: scene behaviour, work spots, paths, timing and the cat roster.
// When: 2026-11-30. Project/host: antigravity-agent-pet. Input: sample entries; no DOM, no server.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../sidecars/pet/pet.js';
import '../sidecars/pet/room.js';

const room = globalThis.petRoom;
const { MAIN, DOOR, STATIONS, OBSTACLES, MAX_SUBS, MIN_STAY, FAREWELL, crowds } = room;

const agent = (key, scene, running = true, spawnedAt = 0) => ({ key, scene, running, spawnedAt });
const main = (scene) => agent(MAIN, scene);

// Runs the room in small steps and returns the new time.
function run(office, from, ms, each) {
  let now = from;
  for (; now < from + ms; now += 50) {
    office.step(now, 50);
    each?.(now);
  }
  return now;
}

// A seeded generator, so a failing run can be repeated.
function seeded(seed) {
  let value = seed;
  return () => (value = (value * 48271) % 2147483647) / 2147483647;
}

const at = (cat) => [cat.x, cat.y];

test('every panel scene has a behaviour', () => {
  for (const scene of Object.keys(globalThis.petLogic.TEXT.en.labels)) {
    const behaviour = room.BEHAVIOURS[scene];
    assert.ok(behaviour === 'stay' || behaviour === 'wander' || STATIONS[behaviour], scene);
  }
});

test('paths between stations go around the furniture', () => {
  const names = Object.keys(STATIONS);
  const places = [...names.map((name) => STATIONS[name].at), DOOR];
  const inside = (x, y) => Object.values(OBSTACLES)
    .some(([ox, oy, hw, hh]) => Math.abs(x - ox) / hw + Math.abs(y - oy) / hh < 0.8);
  for (const from of places) {
    for (const to of places) {
      if (from === to) continue;
      const path = room.findPath(from, to);
      assert.ok(path, `no path ${from} -> ${to}`);
      assert.deepEqual(path.at(-1), to);
      let [x, y] = from;
      for (const [tx, ty] of path) {
        const steps = Math.ceil(Math.hypot(tx - x, ty - y));
        for (let i = 1; i <= steps; i++) {
          const px = x + ((tx - x) * i) / steps;
          const py = y + ((ty - y) * i) / steps;
          const nearEnd = [from, to].some(([ex, ey]) => Math.hypot(px - ex, py - ey) < 12);
          assert.ok(nearEnd || !inside(px, py), `${from} -> ${to} crosses furniture at ${px},${py}`);
        }
        [x, y] = [tx, ty];
      }
    }
  }
});

test('resting cats never cover each other, however work and subagents change', () => {
  const scenes = Object.keys(room.BEHAVIOURS).filter((scene) => scene !== 'idle' && scene !== 'done');
  for (const seed of [1, 7, 42]) {
    const random = seeded(seed);
    const pick = (list) => list[Math.floor(random() * list.length)];
    const office = room.createRoom({ random });
    let agents = [main('dots')];
    let spawned = 0;
    let rests = 0;
    run(office, 0, 8 * 60 * 1000, (now) => {
      if (now % 2000 === 0) {
        if (random() < 0.3) agents.push(agent(`s${++spawned}`, 'read', true, now));
        agents = agents.map((entry) => (random() < 0.3 ? { ...entry, scene: pick(scenes) } : entry));
        agents = agents.map((entry) => (entry.key !== MAIN && random() < 0.1
          ? { ...entry, running: false, scene: pick(['done', 'error', 'idle']) } : entry));
        office.sync(agents, now);
      }
      const resting = [...office.cats.values()].filter((cat) => !cat.walking && !cat.exiting);
      rests += resting.length;
      resting.forEach((a, i) => resting.slice(i + 1).forEach((b) => {
        assert.ok(!crowds(at(a), at(b)), `seed ${seed} at ${now}: ${a.key} ${at(a)} covers ${b.key} ${at(b)}`);
      }));
      assert.ok(office.cats.size <= MAX_SUBS + 1);
    });
    assert.ok(spawned > MAX_SUBS && rests > 0);
  }
});

test('a short tool visit survives the switch back to thinking', () => {
  const office = room.createRoom();
  office.sync([main('dots')], 0, { reset: true });
  office.sync([main('read')], 100);
  let now = run(office, 100, 200);
  const cat = office.cats.get(MAIN);
  assert.equal(office.sceneOf(cat, now), 'stroll');
  // The panel drops the tool scene before the cat gets there.
  office.sync([main('dots')], now);
  while (cat.walking) now = run(office, now, 50);
  assert.deepEqual(at(cat), STATIONS.shelf.at);
  assert.equal(office.sceneOf(cat, now), 'read');
  assert.equal(office.sceneOf(cat, cat.arrivedAt + MIN_STAY), 'dots');
});

test('while a cat is busy only the latest request is kept', () => {
  const office = room.createRoom();
  office.sync([main('dots')], 0, { reset: true });
  office.sync([main('read')], 0);
  const cat = office.cats.get(MAIN);
  office.sync([main('web')], 100);
  office.sync([main('send')], 200);
  let now = 0;
  while (cat.walking) now = run(office, now, 50);
  assert.equal(cat.station, 'shelf');
  const arrived = cat.arrivedAt;
  now = run(office, now, MIN_STAY - 100);
  assert.equal(cat.station, 'shelf', 'left before the minimum stay');
  run(office, now, 300);
  assert.equal(cat.station, 'mail');
  assert.ok(cat.walking && now >= arrived);
});

test('another scene at the same station only changes the animation', () => {
  const office = room.createRoom();
  office.sync([main('edit')], 0, { reset: true });
  const cat = office.cats.get(MAIN);
  office.sync([main('command')], 100);
  office.step(100, 50);
  assert.ok(!cat.walking);
  assert.equal(office.sceneOf(cat, 100), 'command');
});

test('a failure and the end of a turn show at once, and the end drops a waiting visit', () => {
  const office = room.createRoom();
  office.sync([main('read')], 0, { reset: true });
  office.sync([main('web')], 0);
  const cat = office.cats.get(MAIN);
  let now = 0;
  while (cat.walking) now = run(office, now, 50);
  office.sync([main('oops')], now);
  assert.equal(office.sceneOf(cat, now), 'oops');
  office.sync([main('send')], now);
  office.sync([main('done')], now);
  assert.equal(office.sceneOf(cat, now), 'done');
  run(office, now, MIN_STAY * 2);
  assert.equal(cat.station, 'globe');
});

test('the first load places cats directly and ignores finished subagents', () => {
  const office = room.createRoom();
  office.sync([main('idle'), agent('a', 'read'), agent('b', 'done', false)], 0, { reset: true });
  assert.deepEqual([...office.cats.keys()], [MAIN, 'a']);
  assert.ok([...office.cats.values()].every((cat) => !cat.walking));
  assert.deepEqual(at(office.cats.get(MAIN)), STATIONS.bed.at);
});

test('a subagent walks in, says goodbye and walks out', () => {
  const office = room.createRoom();
  office.sync([main('dots')], 0, { reset: true });
  office.sync([main('dots'), agent('a', 'read')], 0);
  const cat = office.cats.get('a');
  assert.deepEqual(at(cat), DOOR);
  assert.equal(office.sceneOf(cat, 0), 'stroll');
  let now = 0;
  while (cat.walking) now = run(office, now, 50);
  office.sync([main('dots'), agent('a', 'done', false)], now);
  now = run(office, now, FAREWELL - 100);
  assert.equal(office.sceneOf(cat, now), 'done');
  assert.ok(!cat.walking);
  run(office, now, 15_000);
  assert.ok(!office.cats.has('a'));
});

test('a subagent that disappears leaves, and one that runs again comes back', () => {
  const office = room.createRoom();
  office.sync([main('dots'), agent('a', 'read')], 0, { reset: true });
  office.sync([main('dots')], 100);
  office.step(100, 50);
  const cat = office.cats.get('a');
  assert.ok(cat.exiting && cat.walking, 'no farewell without a final status');
  office.sync([main('dots'), agent('a', 'web')], 200);
  run(office, 200, 15_000);
  assert.equal(office.cats.get('a'), cat);
  assert.equal(cat.station, 'globe');
  assert.ok(!cat.leaving && !cat.exiting);
});

test('a subagent that runs again on its way out turns around, even while only thinking', () => {
  const office = room.createRoom();
  office.sync([main('dots'), agent('a', 'read')], 0, { reset: true });
  office.sync([main('dots')], 100);
  const now = run(office, 100, 500);
  office.sync([main('dots'), agent('a', 'dots')], now);
  const cat = office.cats.get('a');
  assert.ok(cat.walking && !cat.exiting);
  assert.equal(cat.station, 'rug');
  assert.notDeepEqual(cat.target, DOOR);
});

test('only four subagents are in the room; the rest wait in spawn order', () => {
  const office = room.createRoom();
  const subs = [6, 1, 5, 2, 4, 3].map((n) => agent(`s${n}`, 'read', true, n));
  office.sync([main('dots'), ...subs], 0, { reset: true });
  assert.deepEqual([...office.cats.keys()], [MAIN, 's1', 's2', 's3', 's4']);
  assert.equal(office.waiting(), 2);
  const finished = subs.map((entry) => (entry.key === 's2' ? agent('s2', 'done', false, 2) : entry));
  office.sync([main('dots'), ...finished], 100);
  // The leaving cat keeps its place in the room until it is out of the door.
  assert.equal(office.waiting(), 2);
  const now = run(office, 100, 15_000);
  office.sync([main('dots'), ...finished], now);
  assert.ok(office.cats.has('s5') && !office.cats.has('s2'));
  assert.equal(office.waiting(), 1);
});

test('a desk worker standing elsewhere takes the desk when it is free', () => {
  const office = room.createRoom();
  office.sync([main('edit'), agent('a', 'command')], 0, { reset: true });
  const sub = office.cats.get('a');
  assert.notDeepEqual(at(sub), STATIONS.desk.at);
  office.sync([main('read'), agent('a', 'command')], 100);
  run(office, 100, 20_000);
  assert.deepEqual(at(sub), STATIONS.desk.at);
});

test('a desk worker that has finished stays put when the desk becomes free', () => {
  const office = room.createRoom();
  office.sync([main('edit'), agent('a', 'command')], 0, { reset: true });
  const sub = office.cats.get('a');
  const spot = at(sub);
  office.sync([main('read'), agent('a', 'done')], 100);
  run(office, 100, 20_000);
  assert.deepEqual(at(sub), spot);
});

test('after a long pause cats arrive at once instead of replaying the walk', () => {
  const office = room.createRoom();
  office.sync([main('dots'), agent('a', 'read')], 0, { reset: true });
  office.sync([main('web'), agent('a', 'done', false)], 100);
  office.step(60_000, 59_900);
  const cat = office.cats.get(MAIN);
  assert.deepEqual(at(cat), STATIONS.globe.at);
  office.step(120_000, 60_000);
  assert.ok(!office.cats.has('a'));
});
