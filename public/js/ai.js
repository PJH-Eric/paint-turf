/* ===== ai.js — 電腦對手（瀏覽器單機與伺服器共用） =====
 * 三段難度只差在反應速度、看得多遠、會不會算路與用道具的時機；規則與速度跟真人完全相同。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./rules.js'));
  else root.AI = factory(root.Rules);
})(typeof self !== 'undefined' ? self : this, function (Rules) {
  'use strict';

  const LEVELS = {
    easy:   { think: 0.9, sight: 5, noise: 6, idle: 0.35, useDelay: 2.5, smartUse: false, speed: 0.72, steal: 1 },
    normal: { think: 0.6, sight: 7, noise: 3, idle: 0.1, useDelay: 1.2, smartUse: false, speed: 0.88, steal: 1.25 },
    hard:   { think: 0.3, sight: 12, noise: 0.3, idle: 0, useDelay: 0.1, smartUse: true, speed: 1, steal: 1.7 }
  };
  const LEVEL_ORDER = ['easy', 'normal', 'hard'];
  /* 電腦在腦中用間隔 1 單位的點找路，實際移動仍是連續的 */
  const mark = (s, x, y) => Rules.teamAt(s, x + 0.5, y + 0.5);
  /* 每個區塊的障礙格只算一次：1 是牆，0 可以走 */
  const N = Rules.CHUNK, CQ = Rules.CQ, Q = Rules.Q, HALF = Q >> 1;
  function walls(s, cx, cy) {
    const m = s.solid || (s.solid = new Map()), k = Rules.keyOf(cx, cy);
    let w = m.get(k);
    if (!w) { m.set(k, w = new Uint8Array(N * N)); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (Rules.blocked(s, cx * N + x + 0.5, cy * N + y + 0.5, 0.3)) w[y * N + x] = 1; }
    return w;
  }
  const solid = (s, x, y) => { const cx = Math.floor(x / N), cy = Math.floor(y / N); return walls(s, cx, cy)[(y - cy * N) * N + x - cx * N] === 1; };
  /* 困難的電腦看得到對手的泡泡陷阱，會繞開 */
  const TRAP = Rules.TRAP_R + 0.35;
  const trapped = (s, team, x, y) => { for (let i = 0; i < s.traps.length; i++) { const t = s.traps[i]; if (t.team !== team && Math.hypot(t.x - x, t.y - y) < TRAP) return true; } return false; };

  /* t：第一次找路的時間各自錯開，人多時不會擠在同一格一起算 */
  function createBrain(level, seed) {
    return { level: LEVELS[level] ? level : 'normal', rand: Rules.rng(seed >>> 0), t: (seed >>> 0) % 9 * 0.05, path: [], held: 0, rest: 0, dir: null };
  }

  /* 找路用的暫存格子：以自己為中心，大小固定、重複使用，不必每次建立查表 */
  const REACH = Math.max(...LEVEL_ORDER.map(l => LEVELS[l].sight)) + 2, SIDE = REACH * 2 + 1, CELLS = SIDE * SIDE;
  const from = new Int16Array(CELLS), dist = new Uint8Array(CELLS), sum = new Float64Array(CELLS), cell = new Uint8Array(CELLS), loot = new Uint8Array(CELLS), risk = new Uint8Array(CELLS), queue = new Int16Array(CELLS);
  const COL = Uint8Array.from({ length: CELLS }, (_, i) => i % SIDE), ROW = Uint8Array.from({ length: CELLS }, (_, i) => Math.floor(i / SIDE));
  const STEP = [1, -1, SIDE, -SIDE], ROUND = [-SIDE - 1, -SIDE, -SIDE + 1, -1, 0, 1, SIDE - 1, SIDE, SIDE + 1], WALL = 100, UNKNOWN = 255;

  function plan(b, s, p) {
    const cfg = LEVELS[b.level], team = p.team, steal = cfg.steal, ox = Math.floor(p.x) - REACH, oy = Math.floor(p.y) - REACH, start = REACH * SIDE + REACH;
    from.fill(-2); cell.fill(UNKNOWN); loot.fill(0);
    /* 這一格是牆，還是哪一隊的顏料；看過就記住 */
    const cx0 = Math.floor(ox / N), cy0 = Math.floor(oy / N), dx0 = ox - cx0 * N, dy0 = oy - cy0 * N, wall = [], ink = [];      /* 用到的區塊只查一次 */
    const look = i => {
      let v = cell[i];
      if (v !== UNKNOWN) return v;
      const x = dx0 + COL[i], y = dy0 + ROW[i], cx = Math.floor(x / N), cy = Math.floor(y / N), k = cy * 8 + cx, lx = x - cx * N, ly = y - cy * N;
      let w = wall[k];
      if (!w) { w = wall[k] = walls(s, cx0 + cx, cy0 + cy); ink[k] = s.canvas.chunks.get(Rules.keyOf(cx0 + cx, cy0 + cy)) || null; }
      v = w[ly * N + lx] ? WALL : ink[k] ? ink[k][(ly * Q + HALF) * CQ + lx * Q + HALF] : Rules.EMPTY;
      return (cell[i] = v);
    };
    if (!p.item) for (const i of s.items) { const x = Math.floor(i.x) - ox, y = Math.floor(i.y) - oy; if (x >= 0 && y >= 0 && x < SIDE && y < SIDE) loot[y * SIDE + x] = 1; }
    const mates = s.players.filter(o => o !== p && o.team === team && !o.gone && Math.abs(o.x - p.x) < REACH + 4 && Math.abs(o.y - p.y) < REACH + 4);
    /* 對手的陷阱先標在格子上，找路時直接查 */
    risk.fill(0);
    if (cfg.smartUse) for (const t of s.traps) if (t.team !== team) {
      const tx = t.x - ox - 0.5, ty = t.y - oy - 0.5;
      for (let y = Math.max(0, Math.ceil(ty - TRAP)); y <= Math.min(SIDE - 1, ty + TRAP); y++) for (let x = Math.max(0, Math.ceil(tx - TRAP)); x <= Math.min(SIDE - 1, tx + TRAP); x++) if (Math.hypot(t.x - (ox + x + 0.5), t.y - (oy + y + 0.5)) < TRAP) risk[y * SIDE + x] = 1;
    }
    let best = -1, bestScore = -Infinity, n = 1;
    from[start] = -1; dist[start] = 0; sum[start] = 0; queue[0] = start;
    for (let h = 0; h < n; h++) {
      const c = queue[h], d = dist[c];
      if (d > 0) {
        let g = 0;      /* 走到這裡時，周圍可搶的面積 */
        for (let k = 0; k < 9; k++) { const v = look(c + ROUND[k]); if (v === WALL) continue; const w = k === 4 ? 1.6 : 0.4; if (v === Rules.EMPTY) g += w; else if (v !== team) g += w * steal; }
        let score = sum[c] / (d + 2) + g * 0.25 + b.rand() * cfg.noise * 0.25;
        if (loot[c]) score += 7 / (d + 1.5);
        /* 隊友附近的地讓給隊友 */
        for (const o of mates) { const x = o.x - ox - COL[c], y = o.y - oy - ROW[c]; if (x * x + y * y < 6.25) score -= cfg.smartUse ? 0.8 : 0.3; }
        if (score > bestScore) { bestScore = score; best = c; }
      }
      if (d >= cfg.sight) continue;
      for (let k = 0; k < 4; k++) {
        const i = c + STEP[k];
        if (from[i] !== -2) continue;
        const v = look(i);
        if (v === WALL || risk[i]) continue;
        from[i] = c; dist[i] = d + 1; sum[i] = sum[c] + (v === team ? 0 : v === Rules.EMPTY ? 1 : steal); queue[n++] = i;
      }
    }
    const path = [];
    for (let c = best; c >= 0 && c !== start; c = from[c]) path.push(Rules.keyOf(ox + COL[c], oy + ROW[c]));
    b.path = path.reverse();
  }

  function wantUse(b, s, p, dt) {
    if (!p.item) { b.held = 0; return false; }
    b.held += dt;
    const cfg = LEVELS[b.level];
    if (b.held < cfg.useDelay) return false;
    if (!cfg.smartUse) return true;
    if (p.item === 'dash' || p.item === 'giant' || p.item === 'ball') return true;
    /* 陷阱放在自己的地盤，而且附近有對手會來搶 */
    if (p.item === 'trap') return b.held > 5 || (mark(s, Math.floor(p.x), Math.floor(p.y)) === p.team && s.players.some(o => o.team !== p.team && !o.gone && Math.hypot(o.x - p.x, o.y - p.y) < 7));
    /* 空襲隨機砸在四周：附近有對手就用，等不到也不一直留著 */
    if (p.item === 'raid') return b.held > 4 || s.players.some(o => o.team !== p.team && !o.gone && Math.hypot(o.x - p.x, o.y - p.y) < Rules.RAID_FAR);
    if (p.item === 'shot') {      /* 落點圈內夠划算才發射：對手的顏料算兩分，空地算一分 */
      const X = p.x + p.fx * Rules.SHOT_RANGE, Y = p.y + p.fy * Rules.SHOT_RANGE; let g = 0;
      for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) { const v = Rules.teamAt(s, X + x, Y + y); if (v !== p.team) g += v === Rules.EMPTY ? 1 : 2; }
      return g >= 30 || (b.held > 4 && g >= 18) || b.held > 10;
    }
    const r = p.item === 'bomb' ? Rules.BOMB_R : Rules.FREEZE_R;
    const near = s.players.some(o => o.team !== p.team && !o.gone && !o.immune && !Rules.held(o) && Math.hypot(o.x - p.x, o.y - p.y) < r * 0.9);
    if (near) return true;
    if (p.item === 'bomb') {
      let g = 0;
      for (let y = Math.floor(p.y) - 2; y <= p.y + 2; y++) for (let x = Math.floor(p.x) - 2; x <= p.x + 2; x++) if (!solid(s, x, y) && mark(s, x, y) !== p.team) g++;
      if (g >= 14) return true;
    }
    return b.held > 6 || s.timeLeft < 3;
  }

  /** 兩點之間能不能直直走過去 */
  function clear(s, x0, y0, x1, y1, team) {
    /* 附近沒有障礙物也沒有陷阱時不必逐點檢查，多數時候都是這樣 */
    const L = Math.min(x0, x1), H = Math.max(x0, x1), T = Math.min(y0, y1), B = Math.max(y0, y1); let near = false, foe = false;
    if (team != null) for (let i = 0; i < s.traps.length; i++) { const t = s.traps[i]; if (t.team !== team && t.x > L - TRAP && t.x < H + TRAP && t.y > T - TRAP && t.y < B + TRAP) { near = foe = true; break; } }
    for (let cy = Math.floor((T - 2) / N); !near && cy <= Math.floor((B + 2) / N); cy++) for (let cx = Math.floor((L - 2) / N); !near && cx <= Math.floor((H + 2) / N); cx++) {
      const l = Rules.rocksIn(s, cx, cy);
      for (let i = 0; i < l.length; i++) { const q = l[i], r = q.r + 0.3; if (q.x > L - r && q.x < H + r && q.y > T - r && q.y < B + r) { near = true; break; } }
    }
    if (!near) return true;
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.4);
    for (let i = 1; i <= n; i++) if (Rules.blocked(s, x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, 0.3) || (foe && trapped(s, team, x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n))) return false;
    return true;
  }

  let busy = null, at0 = 0, quota = 0;      /* 同一步最多三隻重新找路，其他的下一步再算 */

  /** 回傳這一步的輸入 { x, y, use } */
  function think(b, s, p, dt) {
    if (s.phase !== 'playing' || p.gone || Rules.held(p)) return { x: 0, y: 0, use: false };
    const cfg = LEVELS[b.level];
    b.t -= dt;
    if (b.rest > 0) b.rest -= dt;
    if (s !== busy || s.timeLeft !== at0) { busy = s; at0 = s.timeLeft; quota = 3; }
    if (b.t <= 0 && quota > 0) {
      quota--;
      b.t = cfg.think * (0.8 + b.rand() * 0.4);
      if (b.rand() < cfg.idle) b.rest = 0.5;
      plan(b, s, p);
    }
    const use = wantUse(b, s, p, dt);
    let x = 0, y = 0;
    /* 路徑點只是參考：看得到後面的點就斜切過去，走任意角度而不是直角轉彎 */
    const at = k => [Rules.xOf(b.path[k]) + 0.5, Rules.yOf(b.path[k]) + 0.5];
    while (b.path.length) { const [cx, cy] = at(0); if (Math.hypot(cx - p.x, cy - p.y) >= (b.path.length > 1 ? 0.7 : 0.4)) break; b.path.shift(); }
    if (b.path.length) {
      let k = Math.min(3, b.path.length - 1);
      while (k > 0 && !clear(s, p.x, p.y, ...at(k), cfg.smartUse ? p.team : null)) k--;
      b.path.splice(0, k);
      const [cx, cy] = at(0), want = Math.atan2(cy - p.y, cx - p.x), d = b.dir == null ? 0 : Math.atan2(Math.sin(want - b.dir), Math.cos(want - b.dir));
      b.dir = b.dir == null || Math.abs(d) > 2.4 ? want : b.dir + Math.sign(d) * Math.min(Math.abs(d), 10 * dt);
      x = Math.cos(b.dir) * cfg.speed; y = Math.sin(b.dir) * cfg.speed;
    }
    if (!b.path.length) b.t = Math.min(b.t, 0.05);
    if (b.rest > 0) { x = 0; y = 0; }
    return { x, y, use };
  }

  return { LEVELS, LEVEL_ORDER, createBrain, think };
});
