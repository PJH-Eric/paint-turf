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
  const solid = (s, x, y) => {
    const m = s.solid || (s.solid = new Map()), k = Rules.keyOf(x, y);
    let v = m.get(k);
    if (v === undefined) m.set(k, v = Rules.blocked(s, x + 0.5, y + 0.5, 0.3));
    return v;
  };
  /* 困難的電腦看得到對手的泡泡陷阱，會繞開 */
  const trapped = (s, team, x, y) => s.traps.some(t => t.team !== team && Math.hypot(t.x - x, t.y - y) < Rules.TRAP_R + 0.35);
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  function createBrain(level, seed) {
    return { level: LEVELS[level] ? level : 'normal', rand: Rules.rng(seed >>> 0), t: 0, path: [], held: 0, rest: 0, dir: null };
  }

  /** 每走到一點時，周圍可搶的面積 */
  function gain(s, team, x, y, steal) {
    let g = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (solid(s, x + dx, y + dy)) continue;
      const v = mark(s, x + dx, y + dy);
      const w = dx || dy ? 0.4 : 1.6;
      if (v === 1 - team) g += w * steal; else if (v === Rules.EMPTY) g += w;
    }
    return g;
  }

  function plan(b, s, p) {
    const cfg = LEVELS[b.level];
    const sx = Math.floor(p.x), sy = Math.floor(p.y), start = Rules.keyOf(sx, sy);
    const from = new Map([[start, -1]]), dist = new Map([[start, 0]]), sum = new Map([[start, 0]]);
    const q = [start];
    let best = -1, bestScore = -Infinity;
    for (let h = 0; h < q.length; h++) {
      const c = q[h], d = dist.get(c), cx = Rules.xOf(c), cy = Rules.yOf(c);
      if (d > 0) {
        let score = sum.get(c) / (d + 2) + gain(s, p.team, cx, cy, cfg.steal) * 0.25 + b.rand() * cfg.noise * 0.25;
        const it = !p.item && s.items.find(i => Math.floor(i.x) === cx && Math.floor(i.y) === cy);
        if (it) score += 7 / (d + 1.5);
        /* 隊友附近的地讓給隊友 */
        for (const o of s.players) if (o !== p && o.team === p.team && !o.gone && Math.hypot(o.x - cx, o.y - cy) < 2.5) score -= cfg.smartUse ? 0.8 : 0.3;
        if (score > bestScore) { bestScore = score; best = c; }
      }
      if (d >= cfg.sight) continue;
      for (const [dx, dy] of DIRS) {
        const nx = cx + dx, ny = cy + dy, n = Rules.keyOf(nx, ny);
        if (solid(s, nx, ny) || from.has(n) || (cfg.smartUse && trapped(s, p.team, nx + 0.5, ny + 0.5))) continue;
        from.set(n, c); dist.set(n, d + 1);
        const v = mark(s, nx, ny);
        sum.set(n, sum.get(c) + (v === p.team ? 0 : v === Rules.EMPTY ? 1 : cfg.steal));
        q.push(n);
      }
    }
    const path = [];
    for (let c = best; c >= 0 && c !== start; c = from.get(c)) path.unshift(c);
    b.path = path;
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
    if (p.item === 'raid') {      /* 前方有對手，或有一大片還不是自己的地 */
      let g = 0;
      for (let i = 0; i < Rules.RAID_N; i++) {
        const d = Rules.RAID_FROM + i * Rules.RAID_GAP, x = p.x + p.fx * d, y = p.y + p.fy * d;
        if (s.players.some(o => o.team !== p.team && !o.gone && Math.hypot(o.x - x, o.y - y) < Rules.RAID_R)) return true;
        const v = Rules.teamAt(s, x, y); g += v === 1 - p.team ? 2 : v === p.team ? 0 : 1;
      }
      return g >= 6 || b.held > 5;
    }
    if (p.item === 'shot') {      /* 落點圈內有夠多對手的顏料才發射 */
      const X = p.x + p.fx * Rules.SHOT_RANGE, Y = p.y + p.fy * Rules.SHOT_RANGE; let g = 0;
      for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) if (Rules.teamAt(s, X + x, Y + y) === 1 - p.team) g++;
      return g >= 13 || (b.held > 5 && g >= 6) || b.held > 10;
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
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.4);
    for (let i = 1; i <= n; i++) if (Rules.blocked(s, x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, 0.3) || (team != null && trapped(s, team, x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n))) return false;
    return true;
  }

  /** 回傳這一步的輸入 { x, y, use } */
  function think(b, s, p, dt) {
    if (s.phase !== 'playing' || p.gone || Rules.held(p)) return { x: 0, y: 0, use: false };
    const cfg = LEVELS[b.level];
    b.t -= dt;
    if (b.rest > 0) b.rest -= dt;
    if (b.t <= 0) {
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
