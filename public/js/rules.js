/* ===== rules.js — 規則核心（瀏覽器與伺服器共用同一份，不碰畫面、音效、網路） =====
 *
 * 概念是一張無限大的畫布：沒有邊界、沒有格子，走過就留下連續的筆觸，時間到比各隊顏料的面積比例。最多 4 隊、16 人，各隊人數可以不同。
 * 座標是連續的浮點數（1 單位約等於一隻小怪獸的寬度），可以是負數。
 *
 * 每一筆都是圓形「蓋印」，依序記在 strokes（座標量化到 1/32）；伺服器只送新的蓋印，
 * 各端照順序重放就得到完全相同的畫布。面積用隱藏的細網點（每單位 4×4）量測，玩家看不到。
 * 障礙物是由種子算出來的圓形黏土塊；被潑到只會暫停一下，沒有淘汰。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Rules = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const VERSION = 1;
  const DT = 1 / 30;
  const COUNTDOWN = 3;
  const SPEED = 4.6;            /* 單位／秒 */
  const DASH_SPEED = 7.4;
  const RADIUS = 0.36;          /* 碰撞半徑 */
  const PAINT_R = 0.62;         /* 走路的筆刷半徑 */
  const STAMP_GAP = 0.28;       /* 每走這麼遠蓋一次印，肉眼看起來是連續筆觸 */
  const DASH_PAINT_R = 1.35;
  const BOMB_R = 2.7;
  const FREEZE_R = 4.2;
  const STUN = 1.2;             /* 被油漆炸彈潑到 */
  const FREEZE = 1.8;
  const IMMUNE = 1.6;           /* 恢復後的保護時間，避免被連續控場 */
  const DASH_TIME = 3;
  const GIANT_TIME = 5, GIANT_PAINT_R = PAINT_R * 2;   /* 巨大化：速度不變，筆刷半徑加倍 */
  const BUBBLE = 1.8;           /* 踩到泡泡陷阱被包住的時間 */
  const BUBBLE_DRIFT = 1.1;     /* 被包住時往原方向慢慢飄 */
  const TRAP_R = 0.85;          /* 踩到的距離 */
  const TRAP_PAINT_R = 1.5;     /* 破掉時噴出的顏料 */
  const TRAP_MAX = 3;           /* 每人同時最多幾顆，再放就收掉最舊的 */
  const SHOT_SPEED = 13, SHOT_RANGE = 7.5; /* 換色彈：往面對的方向拋，會飛越障礙物 */
  const SHOT_R = 2.6;                      /* 落點圈：只把裡面的敵色換成自己的，空白處不變 */
  const RAID_N = 6, RAID_NEAR = 2.2, RAID_FAR = 8;     /* 空襲：在自己四周這個距離內隨機砸 */
  const RAID_WARN = 1.1, RAID_STEP = 0.16;             /* 先亮警示圈，再依序落下 */
  const RAID_R = 1.9, RAID_STUN = 1.2;
  const BALL_SPEED = 9, BALL_TIME = 3;     /* 彈跳球：碰到障礙物或對手會反彈 */
  const BALL_R = 0.35, BALL_PAINT_R = 0.55, BALL_POP_R = 1.2;   /* 碰撞、沿路塗色、結束時炸開的半徑 */
  const ITEM_EVERY = 5;         /* 每人每幾秒有一個道具；全場間隔要除以人數，人多才不會搶不到 */
  const ITEM_NEAR = 0.5;        /* 掉在某位玩家附近（畫面內）的機率，其餘掉在兩隊之間 */
  const ITEM_FAR = 26;          /* 離所有人都這麼遠的道具會消失，免得遠方堆滿撿不到的道具 */
  const CHUNK = 8, Q = 4, CQ = CHUNK * Q;   /* 區塊邊長、每單位網點數、區塊網點數 */
  const FIX = 32;               /* 蓋印座標的量化倍率 */
  const ITEMS = ['bomb', 'dash', 'freeze', 'trap', 'giant', 'shot', 'raid', 'ball'];
  const WEIGHT = { raid: 0.5 }, COMMON = 3;             /* 出現機率：空襲只有其他道具的六分之一 */
  const TIME_LIMITS = [60, 120, 180];
  const MAPS = ['meadow', 'pebbles', 'ridges', 'candy', 'night'];   /* 花園、海灘、雪地、糖果、星空；外觀在 scene.js */
  const TEAMS = 4, MAX_PLAYERS = 16;
  const EMPTY = 4;              /* 畫布取樣值：0–3 = 隊伍，4 = 空白 */
  /* 蓋印代碼：第 1、3 個位元是隊伍，第 2 個位元是「換色」；兩隊時和舊版的 0–3 完全相同 */
  const codeOf = (team, swap) => (team & 1) | (swap ? 2 : 0) | (team & 2) << 1;
  const codeTeam = c => (c & 1) | (c >> 1 & 2), codeSwap = c => (c & 2) > 0;

  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- 無限地形 ----------
   * 世界切成 8×8 的區塊，每塊放幾個圓形黏土塊 [x, y, r]，離區塊邊緣至少 0.6，
   * 相鄰區塊之間一定留有走道，所以處處連通。
   * 區塊 (cx,cy) 與 (-1-cx,-1-cy) 互為 180 度對稱，兩隊面對的地形完全相同。
   */
  const SHAPES = {
    meadow: [[], [], [[3.2, 3.6, 0.9]], [[2.3, 2.2, 0.6], [5.6, 5.4, 0.8]], [[4.4, 3, 0.7], [4.9, 3.9, 0.55]], [[5.5, 2.4, 1.05]]],
    pebbles: [[[2, 2.1, 0.55], [5.8, 2.4, 0.7], [3.9, 5.7, 0.6]], [[2.2, 4, 0.65], [5.4, 5.8, 0.5], [5.2, 2, 0.6]], [[4, 4, 0.95]], [[1.7, 1.8, 0.5], [4, 3.8, 0.6], [6.2, 6, 0.55]], [[2.4, 5.8, 0.75], [5.6, 3, 0.6]]],
    candy: [[], [[2.2, 2.4, 0.7], [5.7, 5.5, 0.7]], [[4, 4, 1.05]], [[2, 5.6, 0.6], [4.1, 3.9, 0.75], [6, 2.1, 0.6]], [[5.4, 2.6, 0.85]]],
    night: [[[2.4, 3, 0.65], [3.3, 3.8, 0.6], [4.2, 4.5, 0.6]], [[5.4, 2.4, 0.95]], [], [[2.2, 5.4, 0.8], [5.8, 3, 0.6]], [[2.6, 2.4, 0.55], [5.4, 2.6, 0.55], [4, 5.5, 0.7]]],
    ridges: [
      [[1.6, 4.6, 0.5], [2, 3.8, 0.55], [2.7, 3.2, 0.6], [3.6, 2.9, 0.6], [4.5, 3, 0.55]],
      [[2, 5.6, 0.55], [2.8, 5, 0.6], [3.7, 4.6, 0.6], [4.6, 4.1, 0.6], [5.4, 3.4, 0.55]],
      [[3.4, 1.8, 0.6], [3.7, 2.7, 0.65], [3.6, 3.7, 0.65], [3.2, 4.6, 0.55]], [[5.2, 4.4, 0.9]], []
    ]
  };
  function hash(seed, x, y) {
    let h = (seed ^ Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1)) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return (h ^ (h >>> 16)) >>> 0;
  }
  /* 可為負的整數座標壓成一個鍵 */
  const OFF = 32768, SPAN = 65536;
  const keyOf = (x, y) => (y + OFF) * SPAN + x + OFF;
  const xOf = k => k % SPAN - OFF;
  const yOf = k => Math.floor(k / SPAN) - OFF;

  /** 某區塊的障礙物（世界座標的圓），算過就快取在狀態上 */
  function rocksIn(s, cx, cy) {
    const key = keyOf(cx, cy);
    let list = s.rocks.get(key);
    if (list) return list;
    const mir = cy < 0, ux = mir ? -1 - cx : cx, uy = mir ? -1 - cy : cy;
    const h = hash(s.seed, ux, uy), shapes = SHAPES[s.map];
    list = shapes[h % shapes.length].map((c, i) => {
      let x = c[0], y = c[1];
      if (h & 0x10000) x = CHUNK - x;
      if (h & 0x20000) { const t = x; x = y; y = t; }
      x += ux * CHUNK; y += uy * CHUNK;
      if (mir) { x = -x; y = -y; }
      return { x, y, r: c[2], id: (h >>> 3) + i };
    }).filter(c => (s.clear ? Math.hypot(c.x, c.y) > s.clear || Math.hypot(c.x, c.y) < 2.5 : !(Math.abs(c.y) < 11 && Math.abs(c.x) > 2.5 && Math.abs(c.x) < 10.5)));   /* 出生區保持空曠 */
    s.rocks.set(key, list);
    return list;
  }
  function eachRock(s, x, y, r, fn) {
    for (let cy = Math.floor((y - r) / CHUNK); cy <= Math.floor((y + r) / CHUNK); cy++)
      for (let cx = Math.floor((x - r) / CHUNK); cx <= Math.floor((x + r) / CHUNK); cx++)
        for (const c of rocksIn(s, cx, cy)) fn(c);
  }
  /** 半徑 r 的圓放在 (x,y) 會不會壓到障礙物 */
  function blocked(s, x, y, r) {
    r = r == null ? RADIUS : r;
    const q = r + 1.2, cx1 = Math.floor((x + q) / CHUNK), cy1 = Math.floor((y + q) / CHUNK);
    for (let cy = Math.floor((y - q) / CHUNK); cy <= cy1; cy++) for (let cx = Math.floor((x - q) / CHUNK); cx <= cx1; cx++) {
      const l = rocksIn(s, cx, cy);
      for (let i = 0; i < l.length; i++) { const dx = l[i].x - x, dy = l[i].y - y, m = l[i].r + r - 1e-3; if (dx * dx + dy * dy < m * m) return true; }
    }
    return false;
  }

  /* ---------- 畫布 ---------- */
  const newCanvas = () => ({ chunks: new Map(), area: [0, 0, 0, 0], strokes: [] });
  /** 在畫布蓋一個圓（輸入是量化後的整數），回傳新增的網點數；code 見 codeOf，「換色」只改已經有顏料的地方；兩端用同一支函式，結果一定相同 */
  function stamp(cv, code, ix, iy, ir) {
    const swap = codeSwap(code), team = codeTeam(code);
    const x = ix / FIX * Q, y = iy / FIX * Q, r = ir / FIX * Q, r2 = r * r;
    let n = 0;
    for (let gy = Math.ceil(y - r - 0.5); gy + 0.5 <= y + r; gy++) {
      const dy = gy + 0.5 - y, half = Math.sqrt(Math.max(0, r2 - dy * dy)), cy = Math.floor(gy / CQ);
      let last = null, chunk = null;
      for (let gx = Math.ceil(x - half - 0.5); gx + 0.5 <= x + half; gx++) {
        const cx = Math.floor(gx / CQ);
        if (cx !== last) {
          const k = keyOf(cx, cy); last = cx; chunk = cv.chunks.get(k);
          if (!chunk) { chunk = new Uint8Array(CQ * CQ).fill(EMPTY); cv.chunks.set(k, chunk); }
        }
        const i = (gy - cy * CQ) * CQ + gx - cx * CQ, old = chunk[i];
        if (old === team || (swap && old === EMPTY)) continue;
        if (old !== EMPTY) cv.area[old]--;
        cv.area[team]++; chunk[i] = team; n++;
      }
    }
    return n;
  }
  function teamAt(s, x, y) {
    const gx = Math.floor(x * Q), gy = Math.floor(y * Q), cx = Math.floor(gx / CQ), cy = Math.floor(gy / CQ);
    const c = s.canvas.chunks.get(keyOf(cx, cy));
    return c ? c[(gy - cy * CQ) * CQ + gx - cx * CQ] : EMPTY;
  }
  /** 各隊顏料的比例（0～1），都還沒塗時平分 */
  function share(area) { const t = area.reduce((a, b) => a + b, 0); return area.map(a => (t ? a / t : 1 / area.length)); }

  /** 出生位置：各隊平均分在圓周上面向中心，每排最多 4 人、人多往後排。只看隊伍名單，所以兩端算出來一定相同 */
  function layout(list) {
    const teams = Array.from(new Set(list.map(p => p.team))).sort((a, b) => a - b), used = {};
    const spots = list.map(p => {
      const k = used[p.team] = (used[p.team] || 0) + 1, i = k - 1, row = Math.floor(i / 4), size = list.filter(o => o.team === p.team).length;
      const a = Math.PI + teams.indexOf(p.team) * Math.PI * 2 / teams.length, dx = Math.cos(a), dy = Math.sin(a);
      const far = (teams.length > 2 ? 9 : 6.5) + row * 2.6, side = (i % 4 - (Math.min(4, size - row * 4) - 1) / 2) * 3;
      return { x: r2(dx * far + dy * side) || 0, y: r2(dy * far - dx * side) || 0, fx: r2(-dx) || 0, fy: r2(-dy) || 0 };
    });
    /* 兩隊、每隊 4 人以內沿用原本的出生區；其他情況清出一個放得下所有人的圓 */
    const big = teams.length > 2 || teams.some(t => used[t] > 4);
    return { teams, spots, clear: big ? Math.max(...spots.map(q => Math.hypot(q.x, q.y))) + 2 : 0 };
  }

  /** opt: { seed, players:[{slot,name,look,kind,level,team}], map, timeLimit, items } */
  function createGame(opt) {
    const rand = rng(opt.seed);
    const map = MAPS.indexOf(opt.map) >= 0 ? opt.map : MAPS[Math.floor(rand() * MAPS.length)];
    const lay = layout(opt.players);
    const players = opt.players.map((p, i) => {
      const sp = lay.spots[i];
      return {
        slot: i, name: p.name, look: p.look, kind: p.kind, level: p.level || null, team: p.team,
        x: sp.x, y: sp.y, vx: 0, vy: 0, fx: sp.fx, fy: sp.fy,
        item: null, stun: 0, frozen: 0, immune: 0, dash: 0, bubble: 0, giant: 0, painted: 0, hits: 0, gone: false, sx: sp.x, sy: sp.y
      };
    });
    const s = {
      version: VERSION, seed: opt.seed, map, teams: lay.teams, clear: lay.clear, rocks: new Map(), canvas: newCanvas(), players, items: [], traps: [], shots: [], raids: [], balls: [], itemSeq: 1,
      itemsOn: opt.items !== false, itemT: 2, rand,
      timeLimit: TIME_LIMITS.indexOf(opt.timeLimit) >= 0 ? opt.timeLimit : 120,
      timeLeft: 0, phase: 'countdown', count: COUNTDOWN, events: [], result: null
    };
    s.timeLeft = s.timeLimit;
    for (const p of players) paint(s, p, p.x, p.y, 1.1, false);
    return s;
  }

  function paint(s, p, x, y, r, score, swap) {
    const a = Math.round(x * FIX), b = Math.round(y * FIX), c = Math.round(r * FIX);
    const code = codeOf(p.team, swap), n = stamp(s.canvas, code, a, b, c);
    if (n) s.canvas.strokes.push(code, a, b, c);      /* 沒有改變畫布的蓋印不必記錄 */
    if (score) p.painted += n;
    return n;
  }
  function splash(s, p) {
    paint(s, p, p.x, p.y, BOMB_R * 0.84, true);
    const spin = s.rand() * 6.28;
    for (let i = 0; i < 9; i++) {
      const a = spin + i * 6.283 / 9, d = BOMB_R * (0.78 + s.rand() * 0.3);
      paint(s, p, p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, 0.35 + s.rand() * 0.45, true);
    }
  }

  /** 被潑到、冰住或包住，暫時不能操作 */
  const held = p => p.stun > 0 || p.frozen > 0 || p.bubble > 0;

  function hit(s, by, target, kind, time) {
    if (target.gone || target.immune > 0 || held(target)) return false;
    if (kind === 'freeze') target.frozen = time; else if (kind === 'trap') target.bubble = time; else target.stun = time;
    target.dash = 0; target.giant = 0; target.vx = 0; target.vy = 0;
    by.hits++;
    s.events.push({ t: 'hit', k: kind, p: target.slot, by: by.slot });
    return true;
  }

  function useItem(s, p) {
    const k = p.item;
    if (!k) return;
    p.item = null;
    s.events.push({ t: 'use', k, p: p.slot, x: p.x, y: p.y, dx: p.fx, dy: p.fy });
    if (k === 'dash') { p.dash = DASH_TIME; return; }
    if (k === 'shot') { s.shots.push({ id: s.itemSeq++, by: p.slot, team: p.team, x: p.x, y: p.y, dx: p.fx, dy: p.fy, d: 0 }); return; }
    if (k === 'raid') {
      const at = [];      /* 四面八方隨機落點，盡量不重疊 */
      for (let i = 0; i < RAID_N; i++) {
        let q = null;
        for (let k = 0; k < 20; k++) { const a = s.rand() * Math.PI * 2, d = Math.sqrt(RAID_NEAR * RAID_NEAR + s.rand() * (RAID_FAR * RAID_FAR - RAID_NEAR * RAID_NEAR)); q = { x: r2(p.x + Math.cos(a) * d), y: r2(p.y + Math.sin(a) * d) }; if (at.every(o => Math.hypot(o.x - q.x, o.y - q.y) > RAID_R * 1.7)) break; }
        at.push(q); s.raids.push({ id: s.itemSeq++, by: p.slot, team: p.team, x: q.x, y: q.y, t: RAID_WARN + i * RAID_STEP });
      }
      return;
    }
    if (k === 'ball') { s.balls.push({ id: s.itemSeq++, by: p.slot, team: p.team, x: p.x, y: p.y, dx: p.fx, dy: p.fy, t: BALL_TIME }); return; }
    if (k === 'giant') { p.giant = GIANT_TIME; return; }
    if (k === 'trap') {
      const own = s.traps.filter(t => t.by === p.slot);
      if (own.length >= TRAP_MAX) s.traps.splice(s.traps.indexOf(own[0]), 1);
      s.traps.push({ id: s.itemSeq++, by: p.slot, team: p.team, x: r2(p.x), y: r2(p.y) });
      return;
    }
    const r = k === 'bomb' ? BOMB_R : FREEZE_R;
    if (k === 'bomb') splash(s, p);
    for (const o of s.players) {
      if (o.team === p.team) continue;
      if (Math.hypot(o.x - p.x, o.y - p.y) <= r) hit(s, p, o, k, k === 'bomb' ? STUN : FREEZE);
    }
  }

  /** 換色彈：飛到最遠或碰到對手就落地，把圈內的敵色換成自己的；不會讓人停住 */
  function flyShots(s, dt) {
    s.shots = s.shots.filter(b => {
      const go = Math.min(SHOT_SPEED * dt, SHOT_RANGE - b.d);
      b.x += b.dx * go; b.y += b.dy * go; b.d += go;
      if (b.d < SHOT_RANGE - 1e-6 && !s.players.some(o => o.team !== b.team && !o.gone && Math.hypot(o.x - b.x, o.y - b.y) < 0.7)) return true;
      paint(s, s.players[b.by], b.x, b.y, SHOT_R, true, true);
      s.events.push({ t: 'burst', by: b.by, x: b.x, y: b.y });
      return false;
    });
  }

  /** 球前進一小步，碰到圓就像鏡子一樣反彈；預覽路線也用這一支。回傳有沒有彈到 */
  function rollBall(s, b, dt, foes) {
    let hit = false;
    const off = (x, y, min) => {
      let nx = b.x - x, ny = b.y - y; const d = Math.hypot(nx, ny);
      if (d >= min) return;
      if (d < 1e-6) { nx = -b.dx; ny = -b.dy; } else { nx /= d; ny /= d; }
      b.x = x + nx * min; b.y = y + ny * min;
      const v = b.dx * nx + b.dy * ny;
      if (v < 0) { b.dx -= 2 * v * nx; b.dy -= 2 * v * ny; const m = Math.hypot(b.dx, b.dy); b.dx /= m; b.dy /= m; hit = true; }
    };
    b.x += b.dx * BALL_SPEED * dt; b.y += b.dy * BALL_SPEED * dt;
    eachRock(s, b.x, b.y, 1.6, c => off(c.x, c.y, c.r + BALL_R));
    if (foes) for (const o of s.players) if (o.team !== b.team && !o.gone) off(o.x, o.y, RADIUS + BALL_R);
    return hit;
  }
  function flyBalls(s, dt) {
    s.balls = s.balls.filter(b => {
      const by = s.players[b.by];
      if (rollBall(s, b, dt, true)) s.events.push({ t: 'bounce', x: b.x, y: b.y });
      paint(s, by, b.x, b.y, BALL_PAINT_R, true);
      if ((b.t -= dt) > 0) return true;
      paint(s, by, b.x, b.y, BALL_POP_R, true);
      s.events.push({ t: 'pop', by: b.by, x: b.x, y: b.y });
      return false;
    });
  }

  /** 空襲：倒數到了就落下，圈內塗滿、對手停住 */
  function dropRaids(s, dt) {
    s.raids = s.raids.filter(b => {
      b.t -= dt;
      if (b.t > 0) return true;
      const by = s.players[b.by];
      paint(s, by, b.x, b.y, RAID_R, true);
      s.events.push({ t: 'blast', by: b.by, x: b.x, y: b.y });
      for (const o of s.players) if (o.team !== b.team && Math.hypot(o.x - b.x, o.y - b.y) <= RAID_R) hit(s, by, o, 'raid', RAID_STUN);
      return false;
    });
  }

  /** 踩到對手的泡泡陷阱：陷阱破掉、噴出放的人的顏料，踩到的人被包住 */
  function springTrap(s, p) {
    const at = s.traps.findIndex(t => t.team !== p.team && Math.hypot(t.x - p.x, t.y - p.y) < TRAP_R);
    if (at < 0) return;
    const t = s.traps[at], by = s.players[t.by];
    if (!hit(s, by, p, 'trap', BUBBLE)) return;      /* 保護時間內踩過去不會觸發 */
    s.traps.splice(at, 1);
    paint(s, by, t.x, t.y, TRAP_PAINT_R, true);
  }

  const WEIGHTS = ITEMS.map(k => WEIGHT[k] || COMMON), TOTAL = WEIGHTS.reduce((a, b) => a + b, 0);
  function pickItem(s) { let v = s.rand() * TOTAL, i = 0; while (i < ITEMS.length - 1 && (v -= WEIGHTS[i]) >= 0) i++; return ITEMS[i]; }

  /** 道具一半掉在兩隊之間，讓無限大的世界裡還是會碰頭；一半掉在某位玩家附近，隨時有得撿 */
  function spawnItem(s) {
    const alive = s.players.filter(p => !p.gone);
    const pick = l => l[Math.floor(s.rand() * l.length)];
    for (let tries = 0; tries < 30; tries++) {
      const a = pick(alive), foes = alive.filter(p => p.team !== a.team);
      const b = foes.length ? pick(foes) : a;
      const far = Math.hypot(a.x - b.x, a.y - b.y);
      const near = s.rand() < ITEM_NEAR, mid = near ? 0 : far < 40 ? 0.5 : 14 / far;
      const ang = s.rand() * Math.PI * 2, rad = near ? 4 + s.rand() * 5 : 1 + s.rand() * 6;
      const x = r2(a.x + (b.x - a.x) * mid + Math.cos(ang) * rad), y = r2(a.y + (b.y - a.y) * mid + Math.sin(ang) * rad);
      if (blocked(s, x, y, 0.5) || s.items.some(i => Math.hypot(i.x - x, i.y - y) < 1.5)) continue;
      if (s.players.some(p => !p.gone && Math.hypot(p.x - x, p.y - y) < 2.5)) continue;
      const it = { id: s.itemSeq++, k: pickItem(s), x, y };
      s.items.push(it);
      s.events.push({ t: 'item', k: it.k, x, y });
      return;
    }
  }

  function cleanInput(v) {
    let x = v && Number.isFinite(v.x) ? v.x : 0, y = v && Number.isFinite(v.y) ? v.y : 0;
    const m = Math.hypot(x, y);
    if (m < 0.18) return { x: 0, y: 0 };
    if (m > 1) { x /= m; y /= m; }
    return { x, y };
  }

  /** inputs: { [slot]: { x, y, use } }；use 會被消耗掉 */
  function step(s, inputs, dt) {
    s.events = [];
    if (s.phase === 'over') return;
    if (s.phase === 'countdown') {
      const before = Math.ceil(s.count - 1e-9);
      s.count -= dt;
      const after = Math.max(0, Math.ceil(s.count - 1e-9));
      for (const k in inputs) if (inputs[k]) inputs[k].use = false;
      if (after !== before) s.events.push({ t: 'count', n: after });
      if (s.count <= 1e-9) { s.count = 0; s.phase = 'playing'; s.events.push({ t: 'go' }); }
      return;
    }
    for (const p of s.players) {
      if (p.gone) continue;
      const raw = inputs[p.slot];
      const inp = cleanInput(raw);
      const use = !!(raw && raw.use);
      if (raw) raw.use = false;
      if (held(p)) {
        p.stun = Math.max(0, p.stun - dt); p.frozen = Math.max(0, p.frozen - dt); p.bubble = Math.max(0, p.bubble - dt);
        if (!held(p)) p.immune = IMMUNE;
        const drift = p.bubble > 0 ? BUBBLE_DRIFT : 0;
        p.vx = p.fx * drift; p.vy = p.fy * drift;
        if (drift) { move(s, p, dt); p.sx = p.x; p.sy = p.y; }   /* 飄在空中，不會塗色 */
        continue;
      }
      p.immune = Math.max(0, p.immune - dt);
      p.dash = Math.max(0, p.dash - dt);
      p.giant = Math.max(0, p.giant - dt);
      const sp = p.dash > 0 ? DASH_SPEED : SPEED;
      p.vx = inp.x * sp; p.vy = inp.y * sp;
      if (inp.x || inp.y) { const m = Math.hypot(inp.x, inp.y); p.fx = inp.x / m; p.fy = inp.y / m; }
      move(s, p, dt);
      if (Math.hypot(p.x - p.sx, p.y - p.sy) >= STAMP_GAP) { p.sx = p.x; p.sy = p.y; paint(s, p, p.x, p.y, Math.max(PAINT_R, p.dash > 0 ? DASH_PAINT_R : 0, p.giant > 0 ? GIANT_PAINT_R : 0), true); }
      springTrap(s, p);
      if (held(p)) continue;
      if (use) useItem(s, p);
      if (!p.item) {
        const at = s.items.findIndex(i => Math.hypot(i.x - p.x, i.y - p.y) < 0.8);
        if (at >= 0) { p.item = s.items[at].k; s.events.push({ t: 'pick', k: p.item, p: p.slot }); s.items.splice(at, 1); }
      }
    }
    flyShots(s, dt);
    dropRaids(s, dt);
    flyBalls(s, dt);
    if (s.itemsOn) {
      s.itemT -= dt;
      if (s.itemT <= 0) { s.itemT = ITEM_EVERY / Math.max(2, s.players.filter(p => !p.gone).length);
        s.items = s.items.filter(i => s.players.some(p => !p.gone && Math.hypot(p.x - i.x, p.y - i.y) < ITEM_FAR));
        if (s.items.length < s.players.length * 2 + 2) spawnItem(s);
      }
    }
    const was = Math.ceil(s.timeLeft);
    s.timeLeft = Math.max(0, s.timeLeft - dt);
    if (s.timeLeft < 1e-6) s.timeLeft = 0;
    const is = Math.ceil(s.timeLeft);
    if (is !== was && is <= 10 && is > 0) s.events.push({ t: 'tick', n: is });
    if (s.timeLeft === 0 || (s.teams.length > 1 && alive(s).length < 2)) finish(s);
  }

  function move(s, p, dt) { const q = slide(s, p.x, p.y, p.vx * dt, p.vy * dt); p.x = q.x; p.y = q.y; }
  /** 移動並從圓形障礙物表面滑開；畫面端預測自己的位置也用這一支 */
  function slide(s, x, y, dx, dy) {
    const sub = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 0.2)), ox = x, oy = y;
    /* 附近沒有障礙物時直接走，多數時候都是這樣 */
    let near = false; const far = Math.hypot(dx, dy) + RADIUS + 0.05;
    eachRock(s, x, y, 1.6 + far, c => { const ax = c.x - x, ay = c.y - y, m = c.r + far; if (ax * ax + ay * ay < m * m) near = true; });
    if (!near && Number.isFinite(x + y + dx + dy)) { for (let i = 0; i < sub; i++) { x += dx / sub; y += dy / sub; } return { x, y }; }
    for (let i = 0; i < sub; i++) {
      const px = x, py = y;
      x += dx / sub; y += dy / sub;
      for (let k = 0; k < 4; k++) eachRock(s, x, y, 1.6, c => {
        let ax = x - c.x, ay = y - c.y, d = Math.hypot(ax, ay); const min = c.r + RADIUS;
        if (d >= min) return;
        /* 正面撞上時偏一點點，才滑得過去 */
        if (Math.abs(ax * dy - ay * dx) < 0.02 * Math.hypot(dx, dy)) { ax += -dy * 0.05; ay += dx * 0.05; d = Math.hypot(ax, ay); }
        if (d < 1e-6) { ax = 1; ay = 0; d = 1; }
        x = c.x + ax / d * min; y = c.y + ay / d * min;
      });
      if (blocked(s, x, y)) { x = px; y = py; }
    }
    return Number.isFinite(x + y) ? { x, y } : { x: ox, y: oy };
  }

  /** 還有人在場的隊伍 */
  const alive = s => s.teams.filter(t => s.players.some(p => p.team === t && !p.gone));

  function finish(s) {
    const a = s.canvas.area.slice();
    const left = alive(s), lone = s.teams.length > 1 && left.length < 2;
    /* 還有人在的隊伍裡面積最大的獲勝，並列就是平手 */
    const most = Math.max(...left.map(t => a[t])), tops = left.filter(t => a[t] === most), winner = tops.length === 1 ? tops[0] : -1;
    const mvp = s.players.slice().sort((p, q) => q.painted - p.painted || q.hits - p.hits || p.slot - q.slot)[0];
    s.phase = 'over';
    s.result = {
      winner, teams: s.teams, areas: a, share: share(a), reason: lone ? 'left' : 'time', mvp: mvp ? mvp.slot : -1, map: s.map, timeLimit: s.timeLimit,
      players: s.players.map(p => ({ slot: p.slot, name: p.name, look: p.look, kind: p.kind, level: p.level, team: p.team, painted: p.painted, hits: p.hits, gone: p.gone }))
    };
    s.events.push({ t: 'over' });
  }

  function removePlayer(s, slot) {
    const p = s.players[slot];
    if (p) { p.gone = true; p.vx = p.vy = 0; }
  }

  /* ---------- 傳輸 ---------- */
  function startInfo(s) {
    return {
      version: VERSION, seed: s.seed, map: s.map, timeLimit: s.timeLimit,
      players: s.players.map(p => ({ slot: p.slot, name: p.name, look: p.look, kind: p.kind, level: p.level, team: p.team }))
    };
  }
  const r2 = v => Math.round(v * 100) / 100;
  /** from：從第幾個數字開始送蓋印；0 就是整張畫布（剛加入或重連） */
  function snapshot(s, from) {
    const st = s.canvas.strokes;
    from = from || 0;
    const m = {
      ph: s.phase, c: r2(s.count), t: r2(s.timeLeft),
      p: s.players.map(p => [r2(p.x), r2(p.y), r2(p.vx), r2(p.vy), r2(p.fx), r2(p.fy), p.item, r2(p.stun), r2(p.frozen), r2(p.immune), r2(p.dash), p.painted, p.hits, p.gone ? 1 : 0, r2(p.bubble), r2(p.giant)]),
      b: s.traps.map(t => [t.id, t.by, t.team, t.x, t.y]),
      h: s.shots.map(b => [b.id, b.by, b.team, r2(b.x), r2(b.y), r2(b.dx), r2(b.dy)]),
      r: s.raids.map(b => [b.id, b.by, b.team, b.x, b.y, r2(b.t)]),
      o: s.balls.map(b => [b.id, b.by, b.team, r2(b.x), r2(b.y), r2(b.dx), r2(b.dy)]),
      i: s.items.map(i => [i.id, i.k, i.x, i.y])
    };
    if (st.length > from) { m.n = from; m.g = st.slice(from); }
    return m;
  }
  /** 把快照套到畫面用的狀態（view 由 viewFrom(startInfo) 建立） */
  function viewFrom(info) {
    const lay = layout(info.players);
    return {
      seed: info.seed, map: info.map, teams: lay.teams, clear: lay.clear, timeLimit: info.timeLimit, timeLeft: info.timeLimit, phase: 'countdown', count: COUNTDOWN,
      rocks: new Map(), canvas: newCanvas(), items: [], traps: [], shots: [], raids: [], balls: [], events: [],
      players: info.players.map(p => Object.assign({ x: 0, y: 0, vx: 0, vy: 0, fx: 1, fy: 0, item: null, stun: 0, frozen: 0, immune: 0, dash: 0, bubble: 0, giant: 0, painted: 0, hits: 0, gone: false }, p))
    };
  }
  function applySnapshot(v, m) {
    v.phase = m.ph; v.count = m.c; v.timeLeft = m.t;
    m.p.forEach((a, i) => {
      const p = v.players[i];
      if (!p) return;
      [p.x, p.y, p.vx, p.vy, p.fx, p.fy, p.item, p.stun, p.frozen, p.immune, p.dash, p.painted, p.hits] = a;
      p.gone = !!a[13]; p.bubble = a[14] || 0; p.giant = a[15] || 0;
    });
    v.items = m.i.map(a => ({ id: a[0], k: a[1], x: a[2], y: a[3] }));
    v.traps = (m.b || []).map(a => ({ id: a[0], by: a[1], team: a[2], x: a[3], y: a[4] }));
    v.shots = (m.h || []).map(a => ({ id: a[0], by: a[1], team: a[2], x: a[3], y: a[4], dx: a[5], dy: a[6] }));
    v.raids = (m.r || []).map(a => ({ id: a[0], by: a[1], team: a[2], x: a[3], y: a[4], t: a[5] }));
    v.balls = (m.o || []).map(a => ({ id: a[0], by: a[1], team: a[2], x: a[3], y: a[4], dx: a[5], dy: a[6] }));
    if (m.g) {
      const have = v.canvas.strokes;
      for (let i = Math.max(0, have.length - m.n); i + 3 < m.g.length; i += 4) {
        stamp(v.canvas, m.g[i], m.g[i + 1], m.g[i + 2], m.g[i + 3]);
        have.push(m.g[i], m.g[i + 1], m.g[i + 2], m.g[i + 3]);
      }
    }
  }

  return {
    VERSION, DT, COUNTDOWN, SPEED, DASH_SPEED, RADIUS, BOMB_R, FREEZE_R, STUN, FREEZE, BUBBLE, TRAP_R, TRAP_PAINT_R, TRAP_MAX, GIANT_TIME, SHOT_SPEED, SHOT_RANGE, SHOT_R, RAID_N, RAID_NEAR, RAID_FAR, RAID_WARN, RAID_STEP, RAID_R, BALL_SPEED, BALL_TIME, BALL_R, BALL_POP_R, rollBall, IMMUNE, ITEMS, TIME_LIMITS, MAPS, TEAMS, MAX_PLAYERS, EMPTY, CHUNK, Q, CQ, FIX,
    rng, createGame, step, held, rocksIn, blocked, slide, teamAt, share, stamp, codeOf, codeTeam, codeSwap, keyOf, xOf, yOf, removePlayer, startInfo, snapshot, viewFrom, applySnapshot
  };
});
