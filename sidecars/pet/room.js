// What: the isometric room: work stations, work spots, walking paths, the cat roster and the room art.
// When: 2026-11-30. Project/host: antigravity-agent-pet, Antigravity side pane.
// Input: one { key, scene, running, spawnedAt } entry per agent. No DOM: drawing goes through a
// pen(x, y, width, height, color) function, so only filled rectangles are ever used.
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
          } else if (cat.station === 'desk' && cat.target !== STATIONS.desk.at && !ENDS_TURN.includes(cat.live)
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

  // ---------- drawing ----------
  // Filled one pixel row at a time, so edges stay crisp.
  function poly(pen, points, color) {
    const ys = points.map((point) => point[1]);
    for (let y = Math.floor(Math.min(...ys)); y < Math.max(...ys); y++) {
      const xs = [];
      points.forEach(([x1, y1], i) => {
        const [x2, y2] = points[(i + 1) % points.length];
        if ((y1 <= y + 0.5 && y2 > y + 0.5) || (y2 <= y + 0.5 && y1 > y + 0.5)) {
          xs.push(x1 + ((y + 0.5 - y1) / (y2 - y1)) * (x2 - x1));
        }
      });
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const width = Math.round(xs[i + 1]) - Math.round(xs[i]);
        if (width > 0) pen(Math.round(xs[i]), y, width, 1, color);
      }
    }
  }

  function disc(pen, cx, cy, radius, color) {
    for (let dy = -radius; dy <= radius; dy++) {
      const half = Math.floor(Math.sqrt(radius * radius - dy * dy));
      pen(cx - half, cy + dy, half * 2 + 1, 1, color);
    }
  }

  // An isometric box; its top face is a diamond centred at (cx, cy).
  function block(pen, cx, cy, hw, tall, top, left, right) {
    const hh = hw / 2;
    poly(pen, [[cx - hw, cy], [cx, cy + hh], [cx, cy + hh + tall], [cx - hw, cy + tall]], left);
    poly(pen, [[cx + hw, cy], [cx, cy + hh], [cx, cy + hh + tall], [cx + hw, cy + tall]], right);
    poly(pen, [[cx - hw, cy], [cx, cy - hh], [cx + hw, cy], [cx, cy + hh]], top);
  }

  const WOOD = ['#b98558', '#8a5d3d', '#74492f'];
  const CLOCK = [142, 38];
  const TOP = 68;
  const WALL = 58;

  // Walls, floor and everything flat against them.
  function drawBackground(pen) {
    const left = [0, 124];
    const far = [112, TOP];
    const right = [224, 124];
    const near = [112, 180];
    poly(pen, [left, far, [112, TOP - WALL], [0, 124 - WALL]], '#525f75');
    poly(pen, [right, far, [112, TOP - WALL], [224, 124 - WALL]], '#5d6b82');
    poly(pen, [left, far, right, near], '#8a6a52');
    for (let line = 1; line < 9; line++) {
      const t = line / 9;
      const a = [left[0] + t * 112, left[1] - t * 56];
      const b = [near[0] + t * 112, near[1] - t * 56];
      poly(pen, [a, b, [b[0], b[1] + 1], [a[0], a[1] + 1]], '#7a5c46');
    }
    poly(pen, [left, near, [112, 188], [0, 132]], WOOD[1]);
    poly(pen, [right, near, [112, 188], [224, 132]], WOOD[2]);
    pen(112, TOP - WALL, 1, WALL, '#3b2a20');
    // A shape leaning with a wall, `lift` above the floor line under it.
    const onWall = (base, x0, x1, lift, tall, color) => poly(pen,
      [[x0, base(x0) - lift], [x1, base(x1) - lift], [x1, base(x1) - lift - tall], [x0, base(x0) - lift - tall]], color);
    const leftBase = (x) => TOP + (112 - x) / 2;
    const rightBase = (x) => TOP + (x - 112) / 2;
    // Window.
    onWall(leftBase, 62, 98, 24, 26, '#3b2a20');
    onWall(leftBase, 64, 96, 26, 22, '#8fd0f5');
    onWall(leftBase, 79, 81, 24, 26, '#3b2a20');
    // Bookshelf.
    onWall(leftBase, 16, 52, 0, 40, '#6b4a33');
    const books = ['#e5646e', '#8ab4f8', '#7ee787', '#f2cc60'];
    for (const lift of [6, 19]) {
      for (let k = 0; k < 7; k++) onWall(leftBase, 19 + k * 4.5, 22 + k * 4.5, lift, 8 + (k % 3), books[(k + lift) % 4]);
      onWall(leftBase, 16, 52, lift - 2, 2, WOOD[0]);
    }
    // Mail slot and door.
    onWall(rightBase, 116, 128, 10, 12, '#d94f5c');
    onWall(rightBase, 118, 126, 17, 2, '#3b2a20');
    onWall(rightBase, 184, 210, 0, 46, '#3b2a20');
    onWall(rightBase, 186, 208, 0, 44, '#a5714a');
    disc(pen, 189, Math.round(rightBase(189) - 20), 2, '#f2cc60');
    // Rug and cushion.
    poly(pen, [[72, 126], [112, 106], [152, 126], [112, 146]], '#a8505a');
    poly(pen, [[80, 126], [112, 110], [144, 126], [112, 142]], '#c9707a');
    poly(pen, [[88, 168], [112, 156], [136, 168], [112, 180]], '#4f69a8');
    poly(pen, [[95, 168], [112, 160], [129, 168], [112, 176]], '#7c97d8');
  }

  // The wall clock shows the local time.
  function drawClock(pen, time) {
    const [cx, cy] = CLOCK;
    disc(pen, cx, cy, 8, '#3b2a20');
    disc(pen, cx, cy, 6, '#ffffff');
    const minutes = time.getMinutes();
    const hand = (turn, length, color) => {
      for (let i = 0; i <= length; i++) {
        const angle = turn * 2 * Math.PI;
        pen(cx + Math.round(Math.sin(angle) * i), cy - Math.round(Math.cos(angle) * i), 1, 1, color);
      }
    };
    hand(minutes / 60, 5, '#6b6f7a');
    hand(((time.getHours() % 12) + minutes / 60) / 12, 3, '#2a1c16');
  }

  // Standing furniture, sorted with the cats by `depth`.
  const FURNITURE = [
    // The desk is low and in front of the cat that works at it.
    { depth: STATIONS.desk.at[1] + 1, draw: (pen) => block(pen, 66, 146, 20, 5, ...WOOD) },
    { depth: 136, draw(pen) {
      block(pen, 34, 136, 12, 7, ...WOOD);
      pen(26, 118, 17, 14, '#2a2f3a');
      pen(28, 120, 13, 10, '#4f7fbf');
      pen(33, 132, 3, 3, '#2a2f3a');
    } },
    { depth: 141, draw(pen) {
      block(pen, 180, 138, 13, 8, ...WOOD);
      pen(179, 129, 3, 9, '#f2cc60');
      disc(pen, 180, 120, 9, '#5b8fd1');
      for (const [x, y, w] of [[174, 116, 6], [176, 118, 8], [181, 123, 5], [175, 125, 3]]) pen(x, y, w, 2, '#68b874');
    } },
    // The picture on the easel fills in while a cat is painting.
    { depth: 108, draw(pen, { tick, painting }) {
      const fill = painting ? tick % 40 : 39;
      for (const x of [175, 187]) pen(x, 98, 2, 12, '#8a5a2b');
      pen(173, 82, 18, 19, '#8a5a2b');
      pen(175, 84, 14, 15, '#e8ecf4');
      pen(176, 85, Math.min(12, fill + 1), 8, '#8ab4f8');
      if (fill > 13) pen(183, 86, 3, 3, '#f2cc60');
      if (fill > 20) pen(176, 93, Math.min(12, fill - 20), 5, '#68b874');
    } },
    { depth: 124, draw(pen) {
      block(pen, 209, 121, 7, 7, '#d08052', '#b5653b', '#97522f');
      disc(pen, 205, 111, 5, '#4f9d5d');
      disc(pen, 213, 113, 5, '#4f9d5d');
      disc(pen, 209, 106, 5, '#68b874');
    } },
  ];

  // 3x5 pixel characters, row by row.
  const GLYPHS = {
    '+': '000010111010000', 0: '111101101101111', 1: '010110010010111', 2: '111001111100111',
    3: '111001111001111', 4: '101101111001001', 5: '111100111001111', 6: '111100111101111',
    7: '111001001001001', 8: '111101111101111', 9: '111101111001111',
  };

  // How many subagents are waiting outside, shown above the door.
  function drawWaiting(pen, count) {
    if (!count) return;
    const text = `+${Math.min(count, 99)}`;
    pen(186, 54, text.length * 4 + 3, 9, '#16161a');
    [...text].forEach((char, i) => [...GLYPHS[char]].forEach((bit, p) => {
      if (bit === '1') pen(188 + i * 4 + (p % 3), 56 + Math.floor(p / 3), 1, 1, '#e8ecf4');
    }));
  }

  // Marks the main agent's cat. The dark edge keeps it apart from pencils and books behind it.
  function drawMarker(pen, x, y) {
    const rows = [[-3, 7], [-3, 7], [-2, 5], [-1, 3], [0, 1]];
    // The edge is the same shape, one pixel out in each direction.
    for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      rows.forEach(([dx, width], row) => pen(x + dx + ox, y + row + oy, width, 1, '#2a1c16'));
    }
    rows.forEach(([dx, width], row) => pen(x + dx, y + row, width, 1, '#f2cc60'));
  }

  // The desk's own worker keeps the keyboard or paper on top of the desk.
  const onDesk = (cat) => !cat.walking && cat.x === STATIONS.desk.at[0] && cat.y === STATIONS.desk.at[1];

  // `art` draws the cats: cat(scene, tick, place) a whole one, held(scene, tick, place) only its prop.
  // `mainScene` overrides the main cat's animation while it stands still. With `background: false`
  // the walls and floor are left out, for a caller that keeps its own copy of them.
  function render(pen, office, { tick, now, time, art, mainScene = '', background = true }) {
    if (background) drawBackground(pen);
    drawClock(pen, time);
    const scenes = new Map([...office.cats.values()].map((cat) => {
      const override = mainScene && cat.key === MAIN && !cat.walking;
      return [cat, override ? mainScene : office.sceneOf(cat, now)];
    }));
    const painting = [...scenes.values()].includes('paint');
    const items = FURNITURE.map((item) => ({ depth: item.depth, draw: () => item.draw(pen, { tick, painting }) }));
    for (const [cat, scene] of scenes) {
      const x = Math.round(cat.x);
      const y = Math.round(cat.y);
      const step = cat.walking ? Math.floor(tick / 2) % 2 : 0;
      items.push({ depth: cat.y, draw() {
        poly(pen, [[x - 15, y], [x, y - 4], [x + 15, y], [x, y + 4]], 'rgba(0,0,0,.22)');
        const lift = cat.walking ? (step ? 'left' : 'right') : '';
        art.cat(scene, tick, { cx: x, feet: y - step, mirror: cat.flip, lift });
      } });
      if ((scene === 'edit' || scene === 'command') && onDesk(cat)) {
        items.push({ depth: FURNITURE[0].depth + 0.5, draw: () => art.held(scene, tick, { cx: x, feet: y }) });
      }
    }
    items.sort((a, b) => a.depth - b.depth).forEach((item) => item.draw());
    // Last, so a crowd never hides which cat is the main agent.
    const main = office.cats.get(MAIN);
    if (main) drawMarker(pen, Math.round(main.x), Math.round(main.y) - 34 + (tick % 10 < 5 ? 0 : 1));
    drawWaiting(pen, office.waiting());
  }

  globalThis.petRoom = {
    W, H, DOOR, MAIN, MAX_SUBS, MIN_STAY, FAREWELL, SPEED, STATIONS, BEHAVIOURS, OBSTACLES,
    blocked, crowds, findSpot, findPath, createRoom, drawBackground, render,
  };
})();
