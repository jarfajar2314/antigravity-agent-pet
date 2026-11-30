// What: logic of the isometric room: work stations, work spots, walking paths and the cat roster.
// When: 2026-11-30. Project/host: antigravity-agent-pet, Antigravity side pane.
// Input: one { key, scene, running, spawnedAt } entry per agent. No DOM and no drawing.
(() => {
  const W = 224;
  const H = 196;
  const SPEED = 38; // room pixels per second
  const MIN_STAY = 4000; // a cat is seen working this long before it moves on
  const FAREWELL = 2200;
  // A longer gap between steps means the panel was hidden: cats arrive instead of replaying the walk.
  const LONG_GAP = 1000;
  const MAX_SUBS = 4;
  const MAIN = 'main';
  const DOOR = [196, 116];

  // `at` is the best place for a cat's feet at each station.
  const STATIONS = {
    desk: { at: [66, 140] },
    shelf: { at: [52, 113] },
    globe: { at: [146, 144] },
    easel: { at: [154, 112] },
    mail: { at: [108, 91] },
    rug: { at: [112, 128] },
    bed: { at: [112, 168] },
  };

  // What a cat does for each scene: go to a station, wander, or stay and show it where it is.
  const BEHAVIOURS = {
    edit: 'desk', command: 'desk', read: 'shelf', search: 'shelf', web: 'globe', paint: 'easel',
    send: 'mail', scratch: 'rug', coffee: 'rug', yarn: 'rug', idle: 'bed', walk: 'wander',
    dots: 'stay', waiting: 'stay', oops: 'stay', error: 'stay', done: 'stay',
  };
  // Shown as soon as the cat stands still, even if it has just started a task.
  const URGENT = ['oops', 'error', 'done'];
  // These end the turn, so a visit that was still waiting is dropped.
  const ENDS_TURN = ['idle', 'done', 'error'];

  // Furniture that blocks walking: [x, y, half width, half height] of a floor diamond.
  const OBSTACLES = {
    // Starts just in front of the desk worker's place, so leaving the desk does not cut through it.
    desk: [66, 149, 18, 6],
    monitor: [34, 136, 11, 6],
    globe: [180, 141, 14, 7],
    easel: [182, 108, 10, 6],
    plant: [209, 123, 9, 6],
  };

  // 1 is the edge of the floor diamond.
  const floorDistance = (x, y) => Math.abs(x - 112) / 112 + Math.abs(y - 124) / 56;
  const blocked = (x, y) => floorDistance(x, y) > 0.94
    || Object.values(OBSTACLES).some(([ox, oy, hw, hh]) => Math.abs(x - ox) / (hw + 3) + Math.abs(y - oy) / (hh + 2) <= 1);
  // Two resting cats closer than this would cover each other.
  const crowds = ([ax, ay], [bx, by]) => Math.abs(ax - bx) < 42 && Math.abs(ay - by) < 22;

  const CELL = 4;
  const COLUMNS = W / CELL;
  const ROWS = H / CELL;
  const SPOTS = [];
  for (let y = 84; y <= 176; y += CELL) {
    for (let x = 20; x <= 204; x += CELL) {
      if (floorDistance(x, y) <= 0.88 && !blocked(x, y) && !crowds([x, y], DOOR)) SPOTS.push([x, y]);
    }
  }

  const isFree = (spot, taken) => !taken.some((other) => crowds(spot, other));

  // The closest free place to the station.
  function findSpot(station, taken) {
    const { at } = STATIONS[station];
    // Rows are closer together than columns on this floor, so height counts double.
    const far = ([x, y]) => (x - at[0]) ** 2 + (2 * (y - at[1])) ** 2;
    return [at, ...[...SPOTS].sort((a, b) => far(a) - far(b))].find((spot) => isFree(spot, taken)) || at;
  }

  function clearLine([ax, ay], [bx, by]) {
    const steps = Math.ceil(Math.hypot(bx - ax, by - ay) / 2);
    for (let i = 1; i < steps; i++) {
      if (blocked(ax + ((bx - ax) * i) / steps, ay + ((by - ay) * i) / steps)) return false;
    }
    return true;
  }

  // Skips every waypoint that can be passed in a straight line.
  function straighten(from, points) {
    const path = [];
    let here = from;
    for (let i = 0; i < points.length;) {
      let next = points.length - 1;
      while (next > i && !clearLine(here, points[next])) next--;
      here = points[next];
      path.push(here);
      i = next + 1;
    }
    return path;
  }

  // A* on a coarse grid. Cells next to the start and the goal are always allowed, because a station's
  // own place can be right against its furniture. Returns null when there is no way through.
  function findPath(from, to) {
    if (clearLine(from, to)) return [to];
    const snap = ([x, y]) => [Math.round(x / CELL), Math.round(y / CELL)];
    const [sx, sy] = snap(from);
    const [gx, gy] = snap(to);
    const key = (x, y) => y * COLUMNS + x;
    // Snapping to the grid can move an end by one cell; an end inside furniture needs one more.
    const reach = (point) => (blocked(...point) ? 2 : 1);
    const fromReach = reach(from);
    const toReach = reach(to);
    const beside = (x, y, cx, cy, cells) => Math.max(Math.abs(x - cx), Math.abs(y - cy)) <= cells;
    const open = [{ x: sx, y: sy, cost: 0, score: 0, prev: null }];
    const best = new Map([[key(sx, sy), 0]]);
    while (open.length) {
      let first = 0;
      for (let i = 1; i < open.length; i++) if (open[i].score < open[first].score) first = i;
      const [node] = open.splice(first, 1);
      if (node.x === gx && node.y === gy) {
        const points = [to];
        for (let n = node.prev; n && n.prev; n = n.prev) points.unshift([n.x * CELL, n.y * CELL]);
        return straighten(from, points);
      }
      for (const dx of [-1, 0, 1]) {
        for (const dy of [-1, 0, 1]) {
          const x = node.x + dx;
          const y = node.y + dy;
          if ((!dx && !dy) || x < 0 || y < 0 || x >= COLUMNS || y >= ROWS) continue;
          if (!beside(x, y, sx, sy, fromReach) && !beside(x, y, gx, gy, toReach)
            && blocked(x * CELL, y * CELL)) continue;
          const cost = node.cost + Math.hypot(dx, dy);
          if (cost >= (best.get(key(x, y)) ?? Infinity)) continue;
          best.set(key(x, y), cost);
          open.push({ x, y, cost, score: cost + Math.hypot(gx - x, gy - y), prev: node });
        }
      }
    }
    return null;
  }

  // Keeps the cats of one room. `sync` takes the latest data, `step` moves time forward.
  function createRoom({ random = Math.random } = {}) {
    const cats = new Map();
    let waiting = 0;

    // Places other cats are using or heading to. A cat on its way out no longer holds one.
    const taken = (self) => [...cats.values()]
      .filter((cat) => cat !== self && cat.station && !cat.exiting)
      .map((cat) => cat.target);

    function spotFor(cat, station) {
      if (station !== 'wander') return findSpot(station, taken(cat));
      const others = taken(cat);
      const open = SPOTS.filter((spot) => isFree(spot, others));
      return open.length ? open[Math.floor(random() * open.length)] : cat.target;
    }

    function moveTo(cat, point) {
      cat.target = point;
      // Straight there if no way is found, so a cat can never get stuck.
      cat.path = findPath([cat.x, cat.y], point) || [point];
      cat.walking = true;
    }

    function head(cat, { station, scene }) {
      cat.station = station;
      cat.work = scene;
      cat.next = null;
      moveTo(cat, spotFor(cat, station));
    }

    const busy = (cat, now) => cat.walking || now - cat.arrivedAt < MIN_STAY;

    // A free cat goes at once. While it is busy, only the latest request is kept.
    function request(cat, scene, now) {
      cat.live = scene;
      if (ENDS_TURN.includes(scene)) cat.next = null;
      const station = BEHAVIOURS[scene];
      if (!station || station === 'stay') return;
      if (station === cat.station) {
        cat.work = scene;
        cat.next = null;
        return;
      }
      if (cat.leaving || busy(cat, now)) cat.next = { station, scene };
      else head(cat, { station, scene });
    }

    // Where a cat with no place yet should head. A scene without a station waits on the rug.
    function firstStop(scene) {
      const station = BEHAVIOURS[scene];
      return !station || station === 'stay' ? { station: 'rug', scene: '' } : { station, scene };
    }

    function enter(key, scene, now, direct) {
      const cat = {
        key, x: DOOR[0], y: DOOR[1], target: DOOR, path: [], walking: false, flip: false,
        station: '', work: '', live: scene, next: null, arrivedAt: now - MIN_STAY, leaving: null, exiting: false,
      };
      cats.set(key, cat);
      const wanted = firstStop(scene);
      if (!direct) {
        head(cat, wanted);
        return;
      }
      cat.station = wanted.station;
      cat.work = wanted.scene;
      cat.target = spotFor(cat, wanted.station);
      [cat.x, cat.y] = cat.target;
    }

    // `final` is the status a subagent ended with; without one it leaves with no farewell.
    function leave(cat, final) {
      cat.next = null;
      if (cat.leaving) return;
      cat.leaving = { farewell: ['done', 'error'].includes(final) ? final : '', until: 0 };
    }

    function comeBack(cat, scene) {
      cat.leaving = null;
      if (!cat.exiting) return;
      cat.exiting = false;
      // Turn around at once: stopping here could leave it on top of another cat.
      cat.station = '';
      head(cat, firstStop(scene));
    }

    // `reset` places the cats where they belong without walking, for a first load or a view switch.
    function sync(entries, now, { reset = false } = {}) {
      if (reset) cats.clear();
      const byKey = new Map(entries.map((entry) => [entry.key, entry]));
      for (const cat of cats.values()) {
        if (cat.key === MAIN) continue;
        const entry = byKey.get(cat.key);
        if (!entry?.running) leave(cat, entry?.scene);
        else {
          comeBack(cat, entry.scene);
          request(cat, entry.scene, now);
        }
      }

      const main = byKey.get(MAIN);
      if (main) {
        if (cats.has(MAIN)) request(cats.get(MAIN), main.scene, now);
        else enter(MAIN, main.scene, now, true);
      }

      // Oldest first, so a subagent that has waited longest gets the next free place.
      const outside = entries
        .filter((entry) => entry.key !== MAIN && entry.running && !cats.has(entry.key))
        .sort((a, b) => (a.spawnedAt || 0) - (b.spawnedAt || 0));
      const free = Math.max(0, MAX_SUBS - [...cats.keys()].filter((key) => key !== MAIN).length);
      for (const entry of outside.slice(0, free)) enter(entry.key, entry.scene, now, reset);
      waiting = Math.max(0, outside.length - free);
    }

    function arrive(cat, now) {
      cat.walking = false;
      cat.flip = false;
      cat.arrivedAt = now;
    }

    function walk(cat, distance) {
      let left = distance;
      while (cat.path.length) {
        const [tx, ty] = cat.path[0];
        const dx = tx - cat.x;
        const dy = ty - cat.y;
        const length = Math.hypot(dx, dy);
        // The tail trails behind: it is on the right in the original art.
        if (Math.abs(dx) > 2) cat.flip = dx > 0;
        if (length > left) {
          cat.x += (dx / length) * left;
          cat.y += (dy / length) * left;
          return;
        }
        left -= length;
        [cat.x, cat.y] = cat.path.shift();
      }
    }

    function step(now, dt) {
      const skip = dt > LONG_GAP;
      const distance = skip ? Infinity : (SPEED * dt) / 1000;
      for (const cat of [...cats.values()]) {
        if (cat.walking) {
          walk(cat, distance);
          if (!cat.path.length) arrive(cat, now);
        }
        if (cat.walking) continue;
        if (cat.exiting) {
          cats.delete(cat.key);
        } else if (cat.leaving) {
          // A farewell starts once the cat stands still, so it never overlaps another cat mid-walk.
          cat.leaving.until ||= now + (cat.leaving.farewell && !skip ? FAREWELL : 0);
          if (now < cat.leaving.until) continue;
          cat.exiting = true;
          cat.station = '';
          moveTo(cat, DOOR);
        } else if (!busy(cat, now)) {
          if (cat.next) {
            head(cat, cat.next);
          } else if (cat.station === 'desk' && cat.target !== STATIONS.desk.at
            && isFree(STATIONS.desk.at, taken(cat))) {
            // Only the desk's own place has the desk under the keyboard.
            moveTo(cat, STATIONS.desk.at);
          }
        }
      }
    }

    // The animation a cat should show now.
    function sceneOf(cat, now) {
      if (cat.walking) return 'stroll';
      if (cat.leaving) return cat.leaving.farewell || cat.live;
      if (URGENT.includes(cat.live)) return cat.live;
      // Finish being seen at work, even if the agent has already moved on.
      if (cat.work && cat.work !== 'walk' && busy(cat, now)) return cat.work;
      const station = BEHAVIOURS[cat.live];
      if (station === 'wander') return 'dots';
      return cat.live;
    }

    return { cats, sync, step, sceneOf, waiting: () => waiting };
  }

  globalThis.petRoom = {
    W, H, DOOR, MAIN, MAX_SUBS, MIN_STAY, FAREWELL, SPEED, STATIONS, BEHAVIOURS, OBSTACLES,
    blocked, crowds, findSpot, findPath, createRoom,
  };
})();
