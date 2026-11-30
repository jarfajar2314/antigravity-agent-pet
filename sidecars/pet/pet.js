// What: draws the orange pixel cat (classic view or in the room) and the activity feed.
// When: 2026-11-28. Project/host: antigravity-agent-pet, Antigravity side pane.
// Input: GET /api/state; demo data when opened as a file or with ?demo (?demo=<status> pins a status,
// ?scene=<scene> pins an animation, ?view=room|classic and ?time=HH:MM pin the view and the clock).
(() => {
  const HOLD_MS = 4000;
  const STARTLE_MS = 2000;
  const PHASE_MS = 12000;
  const QUIP_MS = 8000;
  const THINKING_PHASES = ['scratch', 'coffee', 'walk', 'yarn'];

  // First match wins: "search_web" is web, not search.
  const TOOL_KINDS = [
    ['web', /web|url|browser|fetch/],
    // Exact tool names, so "view_image" or "create_image_folder" keep their own kind.
    ['paint', /generate_image/],
    ['send', /send_message/],
    ['edit', /write|edit|replace|create|patch/],
    ['command', /command|shell|terminal|exec/],
    ['search', /search|grep|find|glob/],
    ['read', /read|view|list|open/],
  ];
  const toolKind = (name) => TOOL_KINDS.find(([, re]) => re.test(name))?.[0] || 'command';

  // Tool labels are in the past tense: a tool is only reported after it finishes.
  // Quips are decoration only: they must not claim to know what the agent is doing now.
  const TEXT = {
    en: {
      labels: {
        idle: 'Napping…', waiting: 'Waiting for a background task…', done: 'Done!', error: 'Oops, an error',
        dots: 'Thinking…', scratch: 'Thinking…', coffee: 'Thinking…', walk: 'Thinking…', yarn: 'Thinking…',
        edit: 'Just now: wrote a file', command: 'Just now: ran a tool', search: 'Just now: searched',
        read: 'Just now: read something', web: 'Just now: browsed the web',
        paint: 'Just now: made an image', send: 'Just now: sent a message', oops: 'Just now: a tool failed',
      },
      quips: {
        scratch: ['Hmm… meow.', 'Hold on, scratching my head.', 'Deep thoughts here.'],
        coffee: ['Coffee break, meow.', 'Easy, it is still hot.', 'Sip…'],
        walk: ['Taking a short walk.', 'Stretching my legs.', 'Looking for ideas.'],
        yarn: ['Yarn time while we wait.', 'The yarn is escaping!', 'Do not tell anyone.'],
        edit: ['Scribbling done.', 'One file, pawed.'],
        command: ['Tap tap tap.', 'Warm keyboard.'],
        search: ['Sniff sniff…', 'Where is that fish?'],
        read: ['Glasses on.', 'So many letters.'],
        web: ['Visited the internet.', 'It is a big world.'],
        paint: ['A masterpiece, meow.', 'Paint on my paws.'],
        send: ['Off it goes!', 'Paper plane away.'],
        oops: ['Yikes!', 'That made me jump.'],
      },
      failed: 'Uh oh, that tool failed.',
      offline: 'Panel lost the sidecar',
      sound: 'Sound when done',
      details: 'Show activity details',
      views: { room: 'Room', classic: 'Classic' },
      subagents: 'Subagents',
      groups: { running: 'Running', finished: 'Finished' },
      starting: 'Starting…',
      painting: 'Painting an image…',
      ended: { done: 'done', error: 'error', idle: 'stopped' },
      subagent: (n) => `Subagent ${n}`,
      tools: (n) => `${n} ${n === 1 ? 'tool' : 'tools'}`,
    },
    id: {
      labels: {
        idle: 'Tidur dulu…', waiting: 'Nunggu background task…', done: 'Selesai!', error: 'Waduh, error',
        dots: 'Lagi mikir…', scratch: 'Lagi mikir…', coffee: 'Lagi mikir…', walk: 'Lagi mikir…', yarn: 'Lagi mikir…',
        edit: 'Barusan: nulis file', command: 'Barusan: jalanin tool', search: 'Barusan: nyari-nyari',
        read: 'Barusan: baca-baca', web: 'Barusan: buka web',
        paint: 'Barusan: bikin gambar', send: 'Barusan: kirim pesan', oops: 'Barusan: ada tool gagal',
      },
      quips: {
        scratch: ['Hmm… meong.', 'Bentar, garuk kepala dulu.', 'Mikirnya serius nih.'],
        coffee: ['Ngopi dulu, meong.', 'Santai, kopinya masih panas.', 'Sruput…'],
        walk: ['Jalan-jalan bentar.', 'Pegel duduk terus.', 'Muter dulu cari ilham.'],
        yarn: ['Main benang sambil nunggu.', 'Benangnya kabur!', 'Jangan bilang siapa-siapa.'],
        edit: ['Coret-coret selesai.', 'Satu file kena cakar.'],
        command: ['Tak tik tak tik.', 'Keyboard-nya hangat.'],
        search: ['Ngendus-ngendus…', 'Ikannya di mana ya?'],
        read: ['Kacamata dipakai dulu.', 'Banyak juga hurufnya.'],
        web: ['Mampir ke internet.', 'Dunia luas ya.'],
        paint: ['Mahakarya, meong.', 'Cakar belepotan cat.'],
        send: ['Terbang sana!', 'Pesawat kertas meluncur.'],
        oops: ['Waduh, kaget!', 'Meong?! Apa itu?'],
      },
      failed: 'Eh, tool tadi gagal.',
      offline: 'Panel terputus dari sidecar',
      sound: 'Bunyi saat selesai',
      details: 'Tampilkan detail aktivitas',
      views: { room: 'Ruangan', classic: 'Klasik' },
      subagents: 'Subagent',
      groups: { running: 'Jalan', finished: 'Selesai' },
      starting: 'Baru mulai…',
      painting: 'Lagi bikin gambar…',
      ended: { done: 'selesai', error: 'error', idle: 'berhenti' },
      subagent: (n) => `Subagent ${n}`,
      tools: (n) => `${n} tools`,
    },
  };

  function pickScene(state, status, now) {
    if (status !== 'thinking' && status !== 'working') return status;
    // Checks every recent entry, so a quick success right after a failure does not hide it.
    if (state.recent.some((item) => !item.ok && now - item.at < STARTLE_MS)) return 'oops';
    const last = state.recent[0];
    // Keep the tool animation visible even when the model is called again right away.
    if (last && (status === 'working' || now - last.at < HOLD_MS)) return toolKind(last.tool);
    const elapsed = now - state.updatedAt;
    if (elapsed < PHASE_MS) return 'dots';
    return THINKING_PHASES[(Math.floor(elapsed / PHASE_MS) - 1) % THINKING_PHASES.length];
  }

  // An image generator paints for as long as it runs: its tool is reported only at the end.
  const rowScene = (item, now) => (item.painting ? 'paint' : pickScene(item, item.status, now));

  function pickQuip(scene, now, lang = 'en') {
    const list = TEXT[lang].quips[scene];
    return list ? list[Math.floor(now / QUIP_MS) % list.length] : '';
  }

  globalThis.petLogic = { TEXT, toolKind, pickScene, pickQuip, rowScene };
  if (typeof document === 'undefined') return;

  const params = new URLSearchParams(location.search);
  const demo = params.has('demo') || params.has('scene') || location.protocol === 'file:';
  const pinnedScene = demo && Object.hasOwn(TEXT.en.labels, params.get('scene') || '') ? params.get('scene') : '';
  // A pinned animation is shown on the classic cat unless the room is asked for.
  const pinnedView = demo ? params.get('view') || (pinnedScene ? 'classic' : '') : '';
  // ?time=HH:MM sets the wall clock in demo mode.
  const pinnedTime = demo && /^\d{1,2}:\d{2}$/.test(params.get('time') || '') ? params.get('time').split(':') : null;
  const conversationId = window.sidecar?.conversationId || params.get('conversationId') || '';
  const STALE_MS = 10 * 60 * 1000;
  const $ = (id) => document.getElementById(id);
  const stage = $('stage').getContext('2d');
  // The canvas being painted: the main stage, or a subagent's small one.
  let ctx = stage;

  // 16x12 orange cat. o = outline, f = fur, s = stripe, w = cream, p = pink.
  const CAT = [
    '..o..........o..',
    '.opo........opo.',
    '.opfoooooooofpo.',
    '.offfsfssfsfffo.',
    'offffsfssfsffffo',
    'offffffffffffffo',
    'ossffffffffffsso',
    'offfffwwwwfffffo',
    '.offfwwwwwwfffo.',
    '..oooooooooooo..',
    '...owwo..owwo...',
    '...oooo..oooo...',
  ];
  const COLORS = { o: '#4a2a14', f: '#f59a3c', s: '#c9661c', w: '#ffe6c2', p: '#ff8fa3' };
  const INK = '#2a1c16';
  const BLUE = '#8ab4f8';
  const GOLD = '#f2cc60';
  const GREY = '#9aa4b8';
  const WHITE = '#e8ecf4';

  // Where the 64x48 cat art goes on a bigger canvas; null draws it at its own coordinates.
  let origin = null;

  const px = (x, y, w, h, color) => {
    ctx.fillStyle = color;
    if (!origin) ctx.fillRect(x, y, w, h);
    else ctx.fillRect(origin.left + (origin.mirror ? 64 - x - w : x), origin.top + y, w, h);
  };

  function glyph(rows, x, y, color) {
    rows.forEach((row, dy) => [...row].forEach((c, dx) => c === '#' && px(x + dx, y + dy, 1, 1, color)));
  }

  const paw = (x, y) => {
    px(x, y, 6, 4, COLORS.f);
    px(x + 1, y + 2, 4, 2, COLORS.w);
  };

  function tail(x, y, sway) {
    px(x + 29, y + 20, 7, 3, COLORS.f);
    px(x + 34, y + 14, 3, 8, COLORS.f);
    px(x + 34 + sway, y + 9, 3, 6, COLORS.f);
    px(x + 34, y + 16, 3, 2, COLORS.s);
    px(x + 34 + sway, y + 11, 3, 2, COLORS.s);
    px(x + 34 + sway, y + 7, 3, 2, COLORS.w);
  }

  function whiskers(x, y) {
    for (const [wx, wy] of [[-3, 14], [-2, 17], [28, 14], [27, 17]]) px(x + wx, y + wy, 7, 1, '#cbbfb2');
  }

  function eyes(style, x, y, tick) {
    for (const ex of [x + 8, x + 22]) {
      if (style === 'closed') px(ex - 1, y + 11, 4, 1, INK);
      else if (style === 'happy') glyph(['.##.', '#..#'], ex - 1, y + 10, INK);
      else if (style === 'dead') glyph(['#.#', '.#.', '#.#'], ex - 1, y + 9, INK);
      else if (style === 'wide') {
        px(ex - 1, y + 9, 4, 5, WHITE);
        px(ex, y + 11, 2, 2, INK);
      }
      else if (tick % 40 === 0) px(ex, y + 11, 2, 1, INK);
      else if (style === 'up') px(ex + (tick % 24 < 12 ? 0 : 1), y + 9, 2, 3, INK);
      else if (style === 'down') px(ex, y + 11, 2, 2, INK);
      else px(ex, y + 10, 2, 3, INK);
    }
  }

  const EYE_STYLE = {
    idle: 'closed', done: 'happy', error: 'dead', dots: 'up', scratch: 'up',
    edit: 'down', command: 'down', read: 'down', yarn: 'down', paint: 'down', send: 'happy', oops: 'wide',
  };

  // Props drawn in front of the cat, one painter per scene.
  const PROPS = {
    idle(x, y, tick) {
      const rise = Math.floor(tick / 3) % 8;
      glyph(['####', '..#.', '.#..', '####'], 49 + (rise >> 1), 15 - rise, BLUE);
    },
    dots(x, y, tick) {
      for (let d = 0; d <= Math.floor(tick / 4) % 3; d++) px(47 + d * 5, 12 - d * 3, 3, 3, BLUE);
    },
    scratch(x, y, tick) {
      paw(x - 1, y + 2 + (tick % 4 < 2 ? 0 : 2));
      glyph(['###', '..#', '.#.', '...', '.#.'], 51, 6 + (tick % 12 < 6 ? 0 : 1), GOLD);
    },
    coffee(x, y, tick) {
      const sip = tick % 30 > 21;
      const mx = sip ? x + 12 : 5;
      const my = sip ? y + 17 : 33;
      px(mx, my, 8, 8, WHITE);
      px(mx - 2, my + 2, 2, 4, WHITE);
      px(mx + 1, my + 1, 6, 2, '#6b4226');
      if (!sip) {
        const drift = tick % 8 < 4 ? 0 : 1;
        glyph(['#.', '.#', '#.', '.#'], 6 + drift, 27, GREY);
        glyph(['.#', '#.', '.#', '#.'], 10 - drift, 26, GREY);
      }
      paw(mx + 6, my + 4);
    },
    walk(x, y, tick) {
      for (let k = 0; k < 6; k++) px(4 + k * 11 + (tick % 4), 43, 4, 1, GREY);
    },
    yarn(x, y, tick) {
      const bx = 3 + Math.abs((tick % 24) - 12);
      px(bx + 1, 34, 5, 7, '#e5646e');
      px(bx, 35, 7, 5, '#e5646e');
      glyph(['#..', '.#.', '..#'], bx + 2, 36, '#ffb0b6');
      px(bx + 6, 40, 20 - bx, 1, '#e5646e');
      paw(20, 36 - (tick % 12 < 6 ? 0 : 2));
    },
    edit(x, y, tick) {
      const stroke = tick % 16;
      px(18, 36, 28, 10, WHITE);
      for (let k = 0; k < 3; k++) px(21, 38 + k * 3, k === 2 ? stroke : 18, 1, GREY);
      const tip = 22 + stroke;
      px(tip, 42, 2, 2, INK);
      for (let k = 1; k < 5; k++) px(tip + k * 2, 42 - k * 2, 3, 3, GOLD);
      px(tip + 10, 32, 3, 3, COLORS.p);
      paw(tip + 2, 37);
    },
    command(x, y, tick) {
      px(14, 38, 36, 6, '#4b5263');
      for (let k = 0; k < 8; k++) px(16 + k * 4, 40, 3, 2, (tick + k * 3) % 7 < 2 ? '#7ee787' : GREY);
      const left = tick % 4 < 2 ? 0 : 2;
      paw(20, 35 + left);
      paw(38, 37 - left);
    },
    search(x, y, tick) {
      const gx = x + 17 + (tick % 20 < 10 ? 0 : 3);
      const gy = y + 7;
      glyph(['..#####..', '.#.....#.', '#.......#', '#.......#', '#.......#', '#.......#',
        '#.......#', '.#.....#.', '..#####..'], gx, gy, BLUE);
      for (let k = 0; k < 5; k++) px(gx + 7 + k, gy + 7 + k, 2, 2, '#8a5a2b');
      paw(gx + 10, gy + 11);
    },
    read(x, y, tick) {
      for (const gx of [x + 6, x + 20]) glyph(['######', '#....#', '#....#', '#....#', '######'], gx, y + 9, INK);
      px(x + 12, y + 11, 8, 1, INK);
      px(16, 36, 32, 10, '#5b7fd1');
      px(18, 36, 13, 8, WHITE);
      px(33, 36, 13, 8, WHITE);
      for (let k = 0; k < 3; k++) {
        px(20, 38 + k * 2, 9, 1, GREY);
        px(35, 38 + k * 2, (tick % 20 < k * 5 ? 4 : 9), 1, GREY);
      }
      paw(12, 40);
      paw(46, 40);
    },
    paint(x, y, tick) {
      const step = tick % 40;
      // Easel with a picture that fills in: sky, sun, then hill.
      px(3, 38, 2, 9, '#8a5a2b');
      px(12, 38, 2, 9, '#8a5a2b');
      px(1, 22, 15, 17, '#8a5a2b');
      px(2, 23, 13, 15, WHITE);
      px(3, 24, Math.min(11, step + 1), 8, BLUE);
      if (step > 13) px(10, 25, 3, 3, GOLD);
      if (step > 20) {
        const hill = Math.min(11, step - 20);
        px(3, 32, hill, 5, '#68b874');
        px(4, 30, Math.min(5, hill), 2, '#68b874');
      }
      const dab = tick % 4 < 2 ? 0 : 1;
      // A darker shade keeps the loaded bristles visible on the same paint color.
      const bristle = step > 20 ? '#2f6b3d' : step > 13 ? '#c4901f' : '#3f6fc9';
      for (let k = 0; k < 5; k++) px(14 + k * 2, 32 + k + dab, 2, 2, '#8a5a2b');
      px(12, 30 + dab, 3, 3, GREY);
      glyph(['##.', '###', '.##'], 9, 28 + dab, bristle);
      paw(19, 35 + dab);
    },
    send(x, y, tick) {
      const step = tick % 20;
      const plane = ['........#', '.....####', '..######.', '########.', '...###...', '...##....'];
      // Held in the paw, then thrown up and to the right.
      const flight = Math.max(0, step - 5);
      const px0 = 40 + flight;
      const py0 = 33 - flight * 2;
      glyph(plane, px0, py0, WHITE);
      glyph(['.....', '....#', '...#.', '..#..'], px0 + 1, py0 + 1, GREY);
      // Speed lines trail to the left, only once the plane is clear of the cat's head.
      if (py0 + 6 < y) for (const [dx, dy] of [[-5, 4], [-8, 6]]) px(px0 + dx, py0 + dy, 4, 1, BLUE);
      paw(38, step < 6 ? 37 : 39);
    },
    oops(x, y, tick) {
      const shake = tick % 4 < 2 ? 0 : 1;
      // Exclamation mark, a sweat drop, and startle lines on both sides.
      glyph(['##', '##', '##', '##', '..', '##'], 52 + shake, 6, '#ff6b6b');
      glyph(['.#.', '.#.', '###', '###', '.#.'], x - 4, y + 3 + (tick % 8 >> 1), BLUE);
      for (const [lx, ly] of [[-6, 22], [-5, 27], [39, 3]]) px(x + lx - shake, y + ly, 4, 1, GOLD);
    },
    web(x, y, tick) {
      glyph(['...#####...', '.##..#..##.', '.#..#.#..#.', '#...#.#...#', '###########', '#...#.#...#',
        '.#..#.#..#.', '.##..#..##.', '...#####...'], 3, 8 + (tick % 12 < 6 ? 0 : 1), BLUE);
    },
    waiting(x, y, tick) {
      glyph(['#####', '.###.', '..#..', '.###.', '#####'], 52, 6 + (tick % 12 < 6 ? 0 : 1), GOLD);
    },
    done(x, y, tick) {
      [[6, 10], [54, 12], [8, 30], [57, 38], [30, 4]].forEach(([sx, sy], i) => {
        if ((tick + i * 2) % 8 < 4) glyph(['.#.', '###', '.#.'], sx, sy, GOLD);
      });
    },
    error() {
      glyph(['##', '##', '##', '..', '##'], 52, 8, '#ff6b6b');
    },
  };

  // In the room the furniture stands in for the biggest props.
  const ROOM_PROPS = {
    ...PROPS,
    paint(x, y, tick) {
      const dab = tick % 4 < 2 ? 0 : 1;
      for (let k = 0; k < 5; k++) px(x + 22 + k * 2, y + 21 - k + dab, 2, 2, '#8a5a2b');
      px(x + 32, y + 15 + dab, 3, 3, '#3f6fc9');
      paw(x + 20, y + 19 + dab);
    },
    web: undefined,
    walk: undefined,
  };

  // The two front paws are in the last two rows of CAT, in these columns.
  const PAW_COLUMNS = { left: [3, 6], right: [9, 12] };

  function draw(scene, tick, target = stage) {
    ctx = target;
    origin = null;
    ctx.clearRect(0, 0, 64, 48);
    paintCat(scene, tick);
  }

  // `lift` raises one front paw, for walking.
  function paintCat(scene, tick, { props = PROPS, lift = '' } = {}) {
    const jump = scene === 'done' ? [0, 2, 4, 2][Math.floor(tick / 2) % 4]
      : scene === 'oops' && tick % 8 < 4 ? 2 : 0;
    const bob = (scene === 'idle' && tick % 20 < 10) || (scene === 'walk' && tick % 4 < 2) ? 1 : 0;
    // Triangle wave, -10..10, so the cat paces left and right.
    const pace = scene === 'walk' ? Math.abs((tick % 80) - 40) / 2 - 10 : 0;
    const x = 16 + Math.round(pace);
    const y = 16 - jump + bob;
    const still = scene === 'idle' || scene === 'error';
    tail(x, y, still ? 0 : [0, 1, 2, 1][Math.floor(tick / 3) % 4]);
    const [from, to] = PAW_COLUMNS[lift] || [1, 0];
    CAT.forEach((row, dy) => [...row].forEach((c, dx) => {
      const raised = dy >= 10 && dx >= from && dx <= to ? 2 : 0;
      if (COLORS[c]) px(x + dx * 2, y + dy * 2 - raised, 2, 2, COLORS[c]);
    }));
    whiskers(x, y);
    eyes(EYE_STYLE[scene] || 'open', x, y, tick);
    px(x + 15, y + 14, 2, 1, COLORS.p);
    if (scene === 'done') px(x + 14, y + 16, 4, 2, INK);
    else if (scene === 'oops') px(x + 15, y + 16, 2, 3, INK);
    else px(x + 15, y + 16, 2, 1, INK);
    props[scene]?.(x, y, tick);
  }

  // One frame of the room is collected first, so a frame that did not change is not drawn again.
  let roomFrame = [];
  const roomRecorder = {
    fillStyle: '',
    fillRect(x, y, w, h) { roomFrame.push([x, y, w, h, this.fillStyle]); },
  };

  // A cat in the room: (cx, feet) is the bottom centre of the cat.
  function inRoom(place, paint) {
    ctx = roomRecorder;
    origin = { left: place.cx - 32, top: place.feet - 40, mirror: Boolean(place.mirror) };
    paint();
    origin = null;
  }

  const roomArt = {
    cat: (scene, tick, place) => inRoom(place, () => paintCat(scene, tick, { props: ROOM_PROPS, lift: place.lift })),
    held: (scene, tick, place) => inRoom(place, () => ROOM_PROPS[scene](16, 16, tick)),
  };

  const roomPen = (x, y, w, h, color) => roomFrame.push([x, y, w, h, color]);

  // The walls and floor never change, so they are drawn once and then copied. Without drawImage
  // (the preview tool's stub canvas) they are part of every frame.
  let backdrop = null;
  function roomBackdrop() {
    if (backdrop || !stage.drawImage) return backdrop;
    const canvas = document.createElement('canvas');
    canvas.width = globalThis.petRoom.W;
    canvas.height = globalThis.petRoom.H;
    const layer = canvas.getContext('2d');
    globalThis.petRoom.drawBackground((x, y, w, h, color) => {
      layer.fillStyle = color;
      layer.fillRect(x, y, w, h);
    });
    backdrop = canvas;
    return backdrop;
  }
  // What is on the room canvas now; empty when it has to be drawn again.
  let shownFrame = '';

  const clock = (ms) => {
    const s = Math.max(0, Math.floor(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };

  let audio;
  // Browsers only allow audio after a user gesture. A restored checkbox has had none yet,
  // so any click in the panel unlocks the sound.
  function unlockAudio() {
    if (!$('sound').checked) return;
    audio ||= new AudioContext();
    audio.resume();
  }
  document.addEventListener('pointerdown', unlockAudio);

  const settings = { lang: 'en', sound: false, details: true, view: 'room' };
  const changed = new Set();

  const office = globalThis.petRoom?.createRoom();
  // Without room.js the panel falls back to the classic cat.
  const currentView = () => (office && (pinnedView || settings.view) === 'room' ? 'room' : 'classic');
  let shownView = '';
  // Cats are placed without walking the first time there is real data.
  let roomReady = false;
  let loaded = false;
  let steppedAt = Date.now();

  function applyView() {
    const view = currentView();
    if (view === shownView) return;
    shownView = view;
    roomReady = false;
    // Resizing the canvas below also empties it.
    shownFrame = '';
    const canvas = $('stage');
    canvas.width = view === 'room' ? globalThis.petRoom.W : 64;
    canvas.height = view === 'room' ? globalThis.petRoom.H : 48;
    canvas.setAttribute('data-view', view);
  }

  function syncRoom(now) {
    if (shownView !== 'room' || !loaded) return;
    const subagents = (state.subagents || []).map((item) => ({
      key: item.key, running: item.running, spawnedAt: item.spawnedAt,
      scene: item.running ? rowScene(item, now) : item.status,
    }));
    const main = { key: globalThis.petRoom.MAIN, scene, running: true };
    office.sync([main, ...subagents], Date.now(), { reset: !roomReady });
    roomReady = true;
  }

  function applySettings() {
    if (demo && params.get('lang') === 'id') settings.lang = 'id';
    document.documentElement.lang = settings.lang;
    $('sound').checked = settings.sound;
    $('sound-text').textContent = TEXT[settings.lang].sound;
    $('details').checked = settings.details;
    $('details-text').textContent = TEXT[settings.lang].details;
    for (const button of document.querySelectorAll('[data-lang]')) {
      button.setAttribute('aria-pressed', String(button.dataset.lang === settings.lang));
    }
    for (const button of document.querySelectorAll('[data-view-choice]')) {
      button.textContent = TEXT[settings.lang].views[button.dataset.viewChoice];
      button.setAttribute('aria-pressed', String(button.dataset.viewChoice === currentView()));
    }
    applyView();
  }

  async function saveSetting(patch) {
    Object.assign(settings, patch);
    Object.keys(patch).forEach((key) => changed.add(key));
    applySettings();
    render();
    if (demo) return;
    try {
      const send = window.sidecar?.fetch || fetch;
      const res = await send('/api/settings', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error(res.status);
    } catch (err) {
      // The choice still applies until the panel is reloaded.
      console.warn('agent-pet: setting not saved', err);
    }
  }

  async function loadSettings() {
    if (demo) return;
    try {
      const res = await fetch('/api/settings', { cache: 'no-store' });
      if (!res.ok) return;
      const saved = await res.json();
      // A click made while loading wins over the saved value.
      for (const key of Object.keys(settings)) if (!changed.has(key) && key in saved) settings[key] = saved[key];
      applySettings();
      render();
    } catch {
      // Keep the defaults.
    }
  }

  $('sound').addEventListener('change', (e) => {
    unlockAudio();
    saveSetting({ sound: e.target.checked });
  });
  $('details').addEventListener('change', (e) => saveSetting({ details: e.target.checked }));
  for (const button of document.querySelectorAll('[data-lang]')) {
    button.addEventListener('click', () => saveSetting({ lang: button.dataset.lang }));
  }
  for (const button of document.querySelectorAll('[data-view-choice]')) {
    button.addEventListener('click', () => saveSetting({ view: button.dataset.viewChoice }));
  }

  function chime() {
    if (!$('sound').checked || !audio) return;
    [660, 880, 1320].forEach((freq, i) => {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      const at = audio.currentTime + i * 0.12;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.08, at);
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.2);
      osc.connect(gain).connect(audio.destination);
      osc.start(at);
      osc.stop(at + 0.22);
    });
  }

  let state = { status: 'idle', startedAt: 0, updatedAt: 0, toolCount: 0, recent: [] };
  let skew = 0;
  let shown = '';
  let scene = 'idle';
  let offline = false;

  function render() {
    const now = Date.now() + skew;
    const busy = ['thinking', 'working', 'waiting'].includes(state.status);
    // No Stop event for a long time: the app was probably closed mid-turn.
    const status = busy && now - state.updatedAt > STALE_MS ? 'idle' : state.status;
    const end = busy && status !== 'idle' ? now : state.updatedAt;
    scene = pinnedScene || pickScene(state, status, now);
    const text = TEXT[settings.lang];
    const failed = state.recent[0]?.ok === false && Object.hasOwn(text.quips, scene) && !THINKING_PHASES.includes(scene);
    $('label').textContent = offline ? text.offline : text.labels[scene] || status;
    $('quip').textContent = offline ? '' : failed ? text.failed : pickQuip(scene, now, settings.lang);
    $('elapsed').textContent = state.startedAt ? clock(end - state.startedAt) : '0:00';
    $('count').textContent = text.tools(state.toolCount);
    $('feed').replaceChildren(...state.recent.map((item) => {
      const li = document.createElement('li');
      const mark = document.createElement('span');
      const name = document.createElement('code');
      const at = document.createElement('time');
      mark.textContent = item.ok ? '✓' : '✗';
      name.textContent = item.tool;
      at.textContent = new Date(item.at).toLocaleTimeString([], { hour12: false });
      const detail = document.createElement('span');
      detail.className = 'detail';
      // textContent only: the detail comes from tool arguments.
      detail.textContent = (settings.details && item.detail) || '';
      detail.title = detail.textContent;
      li.append(mark, name, detail, at);
      return li;
    }));
    renderSubagents(state.subagents || [], now, text);
    syncRoom(now);
    if (status === 'done' && shown && shown !== 'done') chime();
    shown = status;
  }

  // Rows are kept between renders: recreating them every second would make the small cats flicker.
  const rows = new Map();

  function createRow() {
    const li = document.createElement('li');
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 48;
    const body = document.createElement('div');
    const name = document.createElement('strong');
    const info = document.createElement('small');
    body.append(name, info);
    const count = document.createElement('small');
    const mark = document.createElement('span');
    li.append(canvas, body, count, mark);
    return { li, name, info, count, mark, ctx: canvas.getContext('2d'), scene: '', running: false };
  }

  function renderSubagents(items, now, text) {
    $('subagents').hidden = items.length === 0;
    $('subagents-title').textContent = `${text.subagents} ${items.length}`;
    for (const [key, row] of rows) {
      if (items.some((item) => item.key === key)) continue;
      row.li.remove();
      rows.delete(key);
    }
    const used = { running: 0, finished: 0 };
    const names = new Map(items.map((item, i) => [item.key, item.name || text.subagent(i + 1)]));
    items.forEach((item) => {
      let row = rows.get(item.key);
      if (!row) rows.set(item.key, (row = createRow()));
      const group = item.running ? 'running' : 'finished';
      const list = $(`${group}-list`);
      const place = used[group]++;
      if (list.children[place] !== row.li) list.insertBefore(row.li, list.children[place] || null);

      const last = item.recent[0];
      row.name.textContent = names.get(item.key);
      row.name.title = row.name.textContent;
      let doing;
      if (!item.running) {
        doing = `${text.ended[item.status] || item.status} · ${clock(item.updatedAt - item.startedAt)}`;
      } else if (item.painting) {
        doing = text.painting;
      } else if (item.status === 'waiting') {
        doing = text.labels.waiting;
      } else {
        const detail = (settings.details && last?.detail) || '';
        doing = last ? [last.tool, detail].filter(Boolean).join(' · ') : text.starting;
      }
      // The arrow names the subagent that spawned this one.
      const spawner = names.get(item.parentKey);
      row.info.textContent = spawner ? `↳ ${spawner} · ${doing}` : doing;
      row.info.title = row.info.textContent;
      row.li.classList.toggle('nested', Boolean(item.parentKey));
      row.count.textContent = text.tools(item.toolCount);
      row.mark.textContent = item.running ? '●' : { done: '✓', error: '✗' }[item.status] || '–';

      const next = item.running ? rowScene(item, now) : item.status;
      // A finished cat holds still: it is painted once, when its scene changes.
      if (!item.running && next !== row.scene) draw(next, 0, row.ctx);
      row.scene = next;
      row.running = item.running;
    });
    for (const group of ['running', 'finished']) {
      $(group).hidden = used[group] === 0;
      $(`${group}-title`).textContent = `${text.groups[group]} · ${used[group]}`;
    }
  }

  function demoState() {
    const order = ['thinking', 'working', 'waiting', 'done', 'error', 'idle'];
    const now = Date.now();
    const status = order.includes(params.get('demo'))
      ? params.get('demo')
      : order[Math.floor(now / 6000) % order.length];
    const tools = ['write_file', 'run_command', 'grep_search', 'view_file'];
    const first = Math.floor(now / 24000) % tools.length;
    const samples = {
      write_file: 'settings.mjs', run_command: 'Run the unit tests for the panel and the hook scripts',
      view_file: 'App.tsx #L1-640',
    };
    const recent = tools.map((_, i) => {
      const tool = tools[(first + i) % tools.length];
      return { tool, detail: samples[tool], ok: true, at: now - 20000 - i * 7000 };
    });
    // Pretend the last event is older each second, so the long-thinking phases show up.
    const updatedAt = status === 'thinking' ? now - (now % 60000) : now;
    // Opt-in with ?subagents, so the preview renderer only ever sees the main canvas.
    const sub = (key, name, running, subStatus, tool, detail) => ({
      key, name, running, status: subStatus, startedAt: now - 71000, updatedAt: now - (running ? 1000 : 4000),
      toolCount: tool ? 2 : 0, recent: tool ? [{ tool, detail, ok: true, at: now - 1000 }] : [],
    });
    const subagents = params.has('subagents') ? [
      sub('a', 'Slow Painter', true, 'waiting', 'invoke_subagent', 'Orange Pixel Cat Generator'),
      { ...sub('h', 'Orange Pixel Cat Generator', true, 'thinking'), parentKey: 'a', painting: true },
      sub('b', 'Documentation reviewer for the whole repository', true, 'working', 'read_file', 'App.tsx #L1-640'),
      sub('c', '', true, 'thinking'),
      sub('d', 'Hello World Writer 1', false, 'done', 'send_message'),
    ] : [];
    return { status, startedAt: now - 83000, updatedAt, toolCount: 4, recent, subagents, now };
  }

  async function poll() {
    try {
      if (demo) {
        state = demoState();
      } else {
        const res = await fetch(`/api/state?conversationId=${encodeURIComponent(conversationId)}`, { cache: 'no-store' });
        if (!res.ok) throw new Error(res.status);
        state = await res.json();
      }
      skew = state.now - Date.now();
      offline = false;
      loaded = true;
    } catch {
      offline = true;
    }
    render();
    setTimeout(poll, 1000);
  }

  // Poking the pet makes it celebrate for a moment.
  let pokedUntil = 0;
  $('stage').addEventListener('click', () => { pokedUntil = Date.now() + 1500; });

  let tick = 0;

  function drawRoom(now) {
    const time = new Date();
    if (pinnedTime) time.setHours(Number(pinnedTime[0]), Number(pinnedTime[1]));
    const mainScene = now < pokedUntil ? 'done' : '';
    const behind = roomBackdrop();
    roomFrame = [];
    globalThis.petRoom.render(roomPen, office, { tick, now, time, art: roomArt, mainScene, background: !behind });
    const next = roomFrame.join(';');
    if (next === shownFrame) return;
    shownFrame = next;
    stage.clearRect(0, 0, globalThis.petRoom.W, globalThis.petRoom.H);
    if (behind) stage.drawImage(behind, 0, 0);
    for (const [x, y, w, h, color] of roomFrame) {
      stage.fillStyle = color;
      stage.fillRect(x, y, w, h);
    }
  }

  const roomVisible = () => shownView === 'room' && !document.hidden;

  // Walking is smoother than the 100 ms sprite frames, so cats move at twice that rate. The room
  // is only drawn at that rate while a cat is walking.
  if (office) {
    setInterval(() => {
      if (!roomVisible()) return;
      const now = Date.now();
      const dt = now - steppedAt;
      steppedAt = now;
      office.step(now, dt);
      if ([...office.cats.values()].some((cat) => cat.walking)) drawRoom(now);
    }, 50);
  }
  // Keep this timer last: tools/make-preview-gif.py drives it frame by frame.
  setInterval(() => {
    tick++;
    if (shownView !== 'room') draw(Date.now() < pokedUntil ? 'done' : scene, tick);
    else if (roomVisible()) drawRoom(Date.now());
    for (const row of rows.values()) if (row.running) draw(row.scene, tick, row.ctx);
  }, 100);
  applySettings();
  loadSettings();
  poll();
})();
