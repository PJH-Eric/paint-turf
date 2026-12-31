'use strict';
const test = require('node:test');
const assert = require('node:assert');
const R = require('../public/js/rules.js');
const AI = require('../public/js/ai.js');

const mk = (n, o) => R.createGame(Object.assign({
  seed: 7, map: 'meadow', timeLimit: 60,
  players: Array.from({ length: n }, (_, i) => ({ slot: i, name: 'P' + i, look: 'bean', kind: 'human', team: i % 2 }))
}, o));
const run = (s, inputs, sec) => { const ev = []; for (let i = 0; i < Math.round(sec / R.DT); i++) { R.step(s, inputs, R.DT); ev.push(...s.events); } return ev; };
const go = s => run(s, {}, R.COUNTDOWN + 0.05);

test('無限地形：點對稱、處處連通、出生點不被擋', () => {
  for (const map of R.MAPS) for (let seed = 1; seed <= 6; seed++) {
    const s = mk(8, { map, seed }), M = 30;
    for (const p of s.players) assert.ok(!R.blocked(s, p.x, p.y), map);
    for (const ox of [0, -900, 20000]) {
      const step = 0.25, N = M / step, at = (i, j) => [ox + i * step, j * step], free = new Set();
      let rocks = 0;
      for (let j = -N; j <= N; j++) for (let i = -N; i <= N; i++) { const [x, y] = at(i, j); if (R.blocked(s, x, y)) rocks++; else free.add(i * 1000 + j); assert.equal(R.blocked(s, x, y, 0.1), R.blocked(s, -x, -y, 0.1)); }
      assert.ok(rocks > 0, map);
      const seen = new Set(), near = [1000, -1000, 1, -1, 1001, 999, -1001, -999], groups = [];
      for (const c0 of free) {
        if (seen.has(c0)) continue;
        const q = [c0]; let n = 0, inner = true; seen.add(c0);
        while (q.length) { const c = q.pop(), i = Math.round(c / 1000), j = c - i * 1000; n++; if (Math.abs(i) >= N || Math.abs(j) >= N) inner = false; for (const d of near) if (free.has(c + d) && !seen.has(c + d)) { seen.add(c + d); q.push(c + d); } }
        groups.push({ n, inner });
      }
      /* 內側不可有被圍住的區域（1～3 點只是兩圓夾角的取樣誤差） */
      assert.ok(!groups.some(g => g.inner && g.n > 3), map + ' 有走不到的地方 ' + JSON.stringify(groups.slice(1)));
    }
  }
});

test('一直往外走不會碰到邊界，也持續染色；面積與畫布一致', () => {
  const s = mk(2, { timeLimit: 120, items: false }); go(s);
  const rnd = R.rng(5); let y = 0;
  for (let i = 0; i < 100 / R.DT; i++) { if (i % 20 === 0) y = rnd() * 1.4 - 0.7; R.step(s, { 0: { x: -1, y } }, R.DT); }
  assert.ok(s.players[0].x < -250, String(s.players[0].x));
  const n = [0, 0, 0, 0, 0]; s.canvas.chunks.forEach(c => c.forEach(t => n[t]++)); assert.deepEqual(n.slice(0, 4), s.canvas.area);
  const units = s.canvas.area[0] / 16; assert.ok(units > 350 && units < 700, String(units));
});

test('筆觸連續：走過的路線上沒有空隙；蓋過對手會改變比例', () => {
  const s = mk(2, { items: false }); go(s);
  const x0 = s.players[0].x, y0 = s.players[0].y;
  run(s, { 0: { x: 0, y: 1 } }, 2);
  for (let y = y0; y < s.players[0].y; y += 0.05) assert.equal(R.teamAt(s, x0, y), 0);
  const before = R.share(s.canvas.area), foe = s.canvas.area[1];
  s.players[0].x = s.players[1].x; s.players[0].y = s.players[1].y - 1.5;
  run(s, { 0: { x: 0, y: 1 } }, 0.8);
  assert.ok(s.canvas.area[1] < foe); assert.ok(R.share(s.canvas.area)[0] > before[0]);
  assert.deepEqual(R.share([0, 0]), [0.5, 0.5]);
});

test('倒數：輸入無效、順序 2→1→0→go、不計入比賽時間', () => {
  const s = mk(2), x = s.players[0].x;
  s.players[0].item = 'bomb';
  const ev = run(s, { 0: { x: 1, y: 0, use: true } }, R.COUNTDOWN - 0.1);
  assert.equal(s.players[0].x, x); assert.equal(s.players[0].item, 'bomb'); assert.equal(s.timeLeft, 60);
  ev.push(...run(s, {}, 0.2));
  assert.deepEqual(ev.filter(e => e.t === 'count' || e.t === 'go').map(e => e.n ?? 'go'), [2, 1, 0, 'go']);
});

test('走過會染色並計分，不會穿牆', () => {
  const s = mk(2); go(s);
  const before = s.canvas.area[0];
  run(s, { 0: { x: 1, y: 0 } }, 1);
  assert.ok(s.canvas.area[0] > before); assert.ok(s.players[0].painted > 0);
  const rand = R.rng(3);
  for (let i = 0; i < 1500; i++) { R.step(s, { 0: { x: rand() * 4 - 2, y: rand() * 4 - 2 }, 1: { x: NaN, y: 'x' } }, R.DT); assert.ok(!R.blocked(s, s.players[0].x, s.players[0].y)); }
});

test('斜走不會比較快，超量輸入會被限制', () => {
  const s = mk(2, { map: 'pebbles' }); go(s);
  R.step(s, { 0: { x: 50, y: 50 } }, R.DT);
  assert.ok(Math.hypot(s.players[0].vx, s.players[0].vy) <= R.SPEED + 1e-6);
});

test('道具：炸彈潑色並暫停敵人、不影響隊友、恢復後有保護', () => {
  const s = mk(4, { items: false }); go(s);
  const [a, b, c] = s.players;
  b.x = a.x + 1; b.y = a.y; c.x = a.x; c.y = a.y + 1;
  a.item = 'bomb'; R.step(s, { 0: { x: 0, y: 0, use: true } }, R.DT);
  assert.ok(b.stun > 0); assert.equal(c.stun, 0); assert.equal(a.item, null); assert.equal(a.hits, 1);
  run(s, {}, R.STUN + 0.05); assert.equal(b.stun, 0); assert.ok(b.immune > 0);
  a.item = 'freeze'; R.step(s, { 0: { use: true } }, R.DT); assert.equal(b.frozen, 0);
  a.item = 'dash'; R.step(s, { 0: { x: 1, y: 0, use: true } }, R.DT); assert.ok(a.dash > 0);
  /* 衝刺只加速，筆刷和平常一樣寬 */
  { const from = s.canvas.strokes.length, x = a.x; for (let i = 0; i < 20; i++) R.step(s, { 0: { x: 1, y: 0 } }, R.DT); const st = s.canvas.strokes.slice(from); assert.ok(a.dash > 0 && a.x - x > R.SPEED * 20 * R.DT * 1.2); assert.ok(st.length); for (let i = 3; i < st.length; i += 4) assert.ok(st[i] <= Math.round(0.62 * R.FIX)); }
});

test('泡泡陷阱：只抓對手、會飄、噴出顏料、保護時間不觸發、每人最多 3 顆', () => {
  const s = mk(4, { items: false }); go(s);
  const [a, b, c] = s.players, drop = () => { a.item = 'trap'; R.step(s, { 0: { use: true } }, R.DT); };
  drop(); assert.equal(s.traps.length, 1); assert.equal(a.bubble, 0, '自己踩不算');
  c.x = a.x; c.y = a.y; R.step(s, {}, R.DT); assert.equal(s.traps.length, 1, '隊友踩不算'); c.x -= 9;
  const own = a.painted; b.immune = 1; b.x = a.x; b.y = a.y; b.fx = 1; b.fy = 0; R.step(s, {}, R.DT); assert.equal(s.traps.length, 1, '保護時間不觸發');
  b.immune = 0; const n = s.canvas.area[1]; R.step(s, { 1: { use: true } }, R.DT);
  assert.ok(b.bubble > 0); assert.equal(s.traps.length, 0); assert.equal(a.hits, 1); assert.ok(a.painted > own);
  const x = b.x; run(s, { 1: { x: -1, y: 0 } }, 1); assert.ok(b.x > x + 0.5, '往原方向飄，不受操作影響'); assert.ok(s.canvas.area[1] <= n, '飄的時候不塗色');
  run(s, {}, R.BUBBLE); assert.equal(b.bubble, 0); assert.ok(b.immune > 0);
  b.x += 20; for (let i = 0; i < 5; i++) { a.x += 0.5; drop(); } assert.equal(s.traps.length, R.TRAP_MAX);
  const v = R.viewFrom(R.startInfo(s)); a.giant = 2; R.applySnapshot(v, JSON.parse(JSON.stringify(R.snapshot(s, 0))));
  assert.deepEqual(v.traps, s.traps); assert.equal(v.players[0].giant, 2);
});

test('道具數量跟著人數增加，而且一直有掉在玩家附近的', () => {
  for (const n of [2, 4, 8]) {
    let made = 0, near = 0, most = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const s = mk(n, { seed, timeLimit: 60 }); go(s);
      for (let i = 0; i < 1500; i++) { R.step(s, {}, R.DT); most = Math.max(most, s.items.length); for (const e of s.events) if (e.t === 'item') { made++; if (s.players.some(p => Math.hypot(p.x - e.x, p.y - e.y) < 9.5)) near++; s.items.shift(); } }
    }
    const each = made / 10 / n / (1500 * R.DT / 60);
    assert.ok(each > 10 && each < 14, n + ' 人每人每分鐘 ' + each); assert.ok(near / made > 0.45, n + ' 人附近比例 ' + near / made); assert.ok(most <= n * 2 + 2);
  }
});

test('換色彈：往面對的方向拋、飛越障礙物、整圈塗色、碰到對手就落地、不會讓人停住', () => {
  const at = (s, x, y, r, t) => { const v = [t, Math.round(x * R.FIX), Math.round(y * R.FIX), Math.round(r * R.FIX)]; R.stamp(s.canvas, ...v); s.canvas.strokes.push(...v); };
  const fire = (deg, prep) => { const s = mk(2, { items: false, seed: 3 }); go(s); const [a, b] = s.players, r = deg * Math.PI / 180; a.fx = Math.cos(r); a.fy = Math.sin(r); b.x = 60; if (prep) prep(s, a, b); b.sx = b.x; b.sy = b.y; a.item = 'shot'; const x = a.x, y = a.y, before = s.canvas.area.slice(), ev = run(s, { 0: { use: true } }, 1.2).filter(e => e.t === 'burst'); assert.equal(ev.length, 1); assert.equal(s.shots.length, 0); return { s, a, b, x, y, before, e: ev[0] }; };
  for (let d = 0; d < 360; d += 15) { const q = fire(d); assert.ok(Math.abs(Math.hypot(q.e.x - q.x, q.e.y - q.y) - R.SHOT_RANGE) < 0.01, '固定距離 ' + d); }
  const f = fire(90); assert.ok(f.s.canvas.area[0] > f.before[0] + 80, '空地也會塗上顏色'); assert.equal(f.s.canvas.area[1], f.before[1]); assert.equal(R.teamAt(f.s, f.x, f.y + R.SHOT_RANGE), 0); assert.equal(R.teamAt(f.s, f.x, f.y + 4), R.EMPTY, '沿路不塗色');
  const g = fire(90, (s, a) => at(s, a.x, a.y + R.SHOT_RANGE, 1.5, 1)), n = g.before[1] - g.s.canvas.area[1];
  assert.ok(n > 80); assert.ok(g.s.canvas.area[0] - g.before[0] > n, '敵色和空地都變成自己的'); assert.equal(R.teamAt(g.s, g.x, g.y + R.SHOT_RANGE), 0); assert.equal(R.teamAt(g.s, g.x + R.SHOT_R + 0.3, g.y + R.SHOT_RANGE), R.EMPTY, '圈外不塗');
  const v = R.viewFrom(R.startInfo(g.s)); R.applySnapshot(v, JSON.parse(JSON.stringify(R.snapshot(g.s, 0)))); assert.deepEqual(v.canvas.area, g.s.canvas.area, '連線重放結果相同');
  const h = fire(0, (s, a, b) => { b.x = a.x + 4; b.y = a.y; }); assert.ok(h.e.x < h.b.x && h.b.x - h.e.x < 0.75); assert.equal(R.held(h.b), false); assert.equal(h.a.hits, 0);
  const s = mk(2, { items: false }); go(s); s.players[0].item = 'shot'; R.step(s, { 0: { use: true } }, R.DT); const w = R.viewFrom(R.startInfo(s)); R.applySnapshot(w, JSON.parse(JSON.stringify(R.snapshot(s, 0)))); assert.equal(w.shots.length, 1); assert.equal(w.shots[0].dx, 1);
});

test('四隊 16 人：出生不重疊不卡障礙物、換色彈與連線重放正確、離隊不影響其他隊、並列是平手', () => {
  const many = (sizes, o) => { const players = []; sizes.forEach((c, t) => { for (let i = 0; i < c; i++) players.push({ slot: players.length, name: 'P', look: 'bean', kind: 'human', team: t }); }); return R.createGame(Object.assign({ seed: 5, map: 'ridges', timeLimit: 60, items: false, players }, o)); };
  for (const map of R.MAPS) for (const z of [[4, 4, 4, 4], [1, 2, 3, 4], [13, 1, 1, 1], [15, 1], [5, 5, 6], [0, 3, 0, 2]]) {
    const s = many(z, { map }); s.players.forEach((p, i) => { assert.ok(!R.blocked(s, p.x, p.y), map + z); s.players.slice(i + 1).forEach(q => assert.ok(Math.hypot(p.x - q.x, p.y - q.y) > 1.5, map + z)); });
    const v = R.viewFrom(R.startInfo(s)); assert.deepEqual([v.teams, v.clear], [s.teams, s.clear]); for (let y = -3; y < 3; y++) for (let x = -3; x < 3; x++) assert.deepEqual(R.rocksIn(v, x, y), R.rocksIn(s, x, y));
  }
  assert.deepEqual([0, 1, 2, 3].map(R.codeOf), [0, 1, 4, 5], '代碼和舊版相同'); for (let t = 0; t < 4; t++) assert.equal(R.codeTeam(R.codeOf(t)), t);
  const s = many([1, 1, 1, 1]); go(s); const p = s.players[3]; p.item = 'shot'; const o = s.players[1]; o.x = p.x + p.fx * R.SHOT_RANGE; o.y = p.y + p.fy * R.SHOT_RANGE; o.sx = o.x - 1; o.sy = o.y; run(s, { 1: { x: 0.8, y: 0 } }, 0.5); o.x = 90; o.sx = 90; const was = s.canvas.area[1]; run(s, { 3: { use: true } }, 1); assert.ok(s.canvas.area[1] < was);
  const v = R.viewFrom(R.startInfo(s)); R.applySnapshot(v, JSON.parse(JSON.stringify(R.snapshot(s, 0)))); assert.deepEqual(v.canvas.area, s.canvas.area);
  R.removePlayer(s, 0); R.step(s, {}, R.DT); assert.equal(s.phase, 'playing'); R.removePlayer(s, 1); R.step(s, {}, R.DT); assert.equal(s.phase, 'playing'); R.removePlayer(s, 2); R.step(s, {}, R.DT); assert.equal(s.phase, 'over'); assert.equal(s.result.winner, 3); assert.equal(s.result.reason, 'left');
  const d = many([1, 1, 1, 1]); go(d); run(d, {}, 61); assert.equal(d.result.winner, -1); assert.deepEqual(d.result.share, [0.25, 0.25, 0.25, 0.25]);
});

test('空襲：隨機落在四周、先警示再依序落下、只影響對手、離開圈就沒事，而且比其他道具少見', () => {
  const s = mk(4, { items: false }); go(s); const [a, b, c, d] = s.players; a.item = 'raid';
  R.step(s, { 0: { use: true } }, R.DT); assert.equal(s.raids.length, R.RAID_N);
  const v = R.viewFrom(R.startInfo(s)); R.applySnapshot(v, JSON.parse(JSON.stringify(R.snapshot(s, 0)))); assert.equal(v.raids.length, R.RAID_N);
  const spot = s.raids.map(q => ({ x: q.x, y: q.y })); b.x = c.x = spot[1].x; b.y = c.y = spot[1].y; d.x = spot[3].x; d.y = spot[3].y;
  { const dir = new Set(); for (let seed = 1; seed <= 12; seed++) { const g = mk(2, { items: false, seed }); go(g); const p = g.players[0]; p.item = 'raid'; R.step(g, { 0: { use: true } }, R.DT); for (const q of g.raids) { const m = Math.hypot(q.x - p.x, q.y - p.y); assert.ok(m > R.RAID_NEAR - 0.1 && m < R.RAID_FAR + 0.1); dir.add(Math.floor((Math.atan2(q.y - p.y, q.x - p.x) + Math.PI) / (Math.PI / 4)) % 8); } } assert.equal(dir.size, 8, '八個方向都會砸到'); }
  const early = run(s, {}, R.RAID_WARN - 0.1); assert.ok(!early.some(e => e.t === 'blast'), '警示時間內不會落下'); d.x += 20;
  const ev = run(s, {}, 0.5); assert.ok(b.stun > 0); run(s, {}, 0.6);
  assert.equal(ev.filter(e => e.t === 'hit').map(e => e.p).join(), '1', '隊友與躲開的人沒事'); assert.equal(s.raids.length, 0); for (const q of spot) assert.equal(R.teamAt(s, q.x, q.y), 0);
  const n = {}; for (let seed = 1; seed <= 40; seed++) { const g = mk(2, { seed, timeLimit: 120 }); go(g); for (let i = 0; i < 3000; i++) { g.items = []; R.step(g, {}, R.DT); for (const e of g.events) if (e.t === 'item') n[e.k] = (n[e.k] || 0) + 1; } }
  const rest = R.ITEMS.filter(k => k !== 'raid').map(k => n[k]); assert.ok(n.raid > 0 && n.raid < Math.min(...rest) * 0.6, JSON.stringify(n));
});

test('彈跳球：碰到障礙物與對手會反彈、不穿牆、沿路塗色、不會讓人停住、時間到就結束', () => {
  let bounced = 0;
  for (const map of R.MAPS) for (let deg = 0; deg < 360; deg += 30) {
    const s = mk(2, { items: false, map, seed: 5 }); go(s); const a = s.players[0], r = deg * Math.PI / 180, own = a.painted; s.players[1].x = 500;
    a.fx = Math.cos(r); a.fy = Math.sin(r); a.item = 'ball'; R.step(s, { 0: { use: true } }, R.DT); assert.equal(s.balls.length, 1);
    let n = 0; while (s.balls.length) { const b = s.balls[0]; assert.ok(!R.blocked(s, b.x, b.y, R.BALL_R - 0.05), map + ' 穿牆 ' + deg); assert.ok(Math.abs(Math.hypot(b.dx, b.dy) - 1) < 1e-6); R.step(s, {}, R.DT); bounced += s.events.filter(e => e.t === 'bounce').length; assert.ok(++n < 100); }
    assert.ok(Math.abs(n * R.DT - R.BALL_TIME) < 0.1); assert.ok(a.painted > own + 100, map + deg);
  }
  assert.ok(bounced > 30, '反彈 ' + bounced);
  const s = mk(2, { items: false }); go(s); const [a, b] = s.players; b.x = a.x + 3; b.y = a.y; a.item = 'ball'; R.step(s, { 0: { use: true } }, R.DT);
  const v = R.viewFrom(R.startInfo(s)); R.applySnapshot(v, JSON.parse(JSON.stringify(R.snapshot(s, 0)))); assert.equal(v.balls.length, 1); assert.equal(v.balls[0].dx, 1);
  run(s, {}, 0.5); assert.ok(s.balls[0].dx < 0, '從對手身上彈回來'); assert.equal(R.held(b), false); assert.equal(a.hits, 0);
});

test('巨大化：塗得更寬、速度不變、時間到或被打中就結束', () => {
  const walk = giant => { const s = mk(2, { items: false }); go(s); const p = s.players[0]; if (giant) { p.item = 'giant'; R.step(s, { 0: { use: true } }, R.DT); } const x = p.x, n = p.painted; run(s, { 0: { x: 0.8, y: 0.6 } }, 1.5); return { s, p, d: p.x - x, n: p.painted - n }; };
  const a = walk(false), b = walk(true);
  assert.ok(Math.abs(a.d - b.d) < 0.01); assert.ok(b.n > a.n * 1.8 && b.n < a.n * 3, b.n / a.n + '');
  run(b.s, {}, R.GIANT_TIME); assert.equal(b.p.giant, 0);
  b.p.giant = 3; const o = b.s.players[1]; o.x = b.p.x + 1; o.y = b.p.y; o.item = 'bomb'; R.step(b.s, { 1: { use: true } }, R.DT); assert.equal(b.p.giant, 0); assert.ok(b.p.stun > 0);
});

test('時間到結算：面積多者勝、可平手、最後 10 秒提示各一次、結束後不再變動', () => {
  const s = mk(2, { items: false }); go(s);
  const tie = mk(2, { items: false }); run(tie, {}, 70); assert.equal(tie.result.winner, -1);
  const ev = run(s, { 0: { x: 1, y: 0.4 } }, 61);
  assert.equal(s.phase, 'over'); assert.equal(s.result.winner, 0); assert.equal(s.result.mvp, 0);
  assert.deepEqual(ev.filter(e => e.t === 'tick').map(e => e.n), [10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
  assert.equal(ev.filter(e => e.t === 'over').length, 1);
  const g = s.canvas.strokes.length; run(s, { 1: { x: -1, y: 0 } }, 1); assert.equal(s.canvas.strokes.length, g);
});

test('一隊全部離場就由另一隊獲勝', () => {
  const s = mk(2); go(s); R.removePlayer(s, 0); R.step(s, {}, R.DT);
  assert.equal(s.result.winner, 1); assert.equal(s.result.reason, 'left');
});

test('同種子可重播，快照還原一致', () => {
  const play = () => { const s = mk(4), bs = s.players.map((p, i) => AI.createBrain('hard', i)); for (let i = 0; i < 900; i++) { const inp = {}; s.players.forEach((p, k) => { inp[k] = AI.think(bs[k], s, p, R.DT); }); R.step(s, inp, R.DT); } return s; };
  const a = play(), b = play(); assert.deepEqual(R.snapshot(a, 0), R.snapshot(b, 0));
  const s = mk(2), v = R.viewFrom(R.startInfo(s)), wire = x => JSON.parse(JSON.stringify(x));
  let sent = 0;
  const push = to => R.applySnapshot(to, wire(R.snapshot(s, sent)));
  push(v); go(s);
  for (let i = 0; i < 300; i++) { R.step(s, { 0: { x: 1, y: 0.2 }, 1: { x: -1, y: 0 } }, R.DT); if (i % 2) { push(v); if (i % 6) push(v); sent = s.canvas.strokes.length; } }
  const same = w => { assert.deepEqual(w.canvas.area, s.canvas.area); assert.deepEqual([...w.canvas.chunks], [...s.canvas.chunks]); };
  same(v);                                   /* 重複送達也不會算兩次 */
  const late = R.viewFrom(R.startInfo(s)); R.applySnapshot(late, wire(R.snapshot(s, 0))); same(late);
});

test('360 度移動：任何角度都照方向走、速度一致', () => {
  for (let deg = 0; deg < 360; deg += 7) {
    const s = R.createGame({ seed: 7, map: 'meadow', timeLimit: 60, players: [0, 1].map(i => ({ slot: i, name: 'P' + i, look: 'bean', kind: 'human', team: i })) });
    while (s.phase !== 'playing') R.step(s, {}, R.DT);
    const p = s.players[0], x = p.x, y = p.y, a = deg * Math.PI / 180;
    for (let i = 0; i < 6; i++) R.step(s, { 0: { x: Math.cos(a), y: Math.sin(a) } }, R.DT);
    const dx = p.x - x, dy = p.y - y; assert.ok(Math.abs(Math.hypot(dx, dy) - R.SPEED * 0.2) < 0.01, deg + ' 度速度');
    assert.ok(Math.abs(Math.sin(Math.atan2(dy, dx) - a)) < 0.01 && dx * Math.cos(a) + dy * Math.sin(a) > 0, deg + ' 度方向');
  }
});
test('電腦走任意角度，不是只走直角', () => {
  const s = R.createGame({ seed: 7, map: 'pebbles', timeLimit: 60, players: [0, 1].map(i => ({ slot: i, name: 'P' + i, look: 'bean', kind: 'ai', team: i })) });
  const AI = require('../public/js/ai.js'), b = [1, 2].map(i => AI.createBrain('hard', i)); let n = 0, slant = 0;
  while (s.phase !== 'over') { const inp = {}; s.players.forEach((p, k) => { inp[k] = AI.think(b[k], s, p, R.DT); }); R.step(s, inp, R.DT); const p = s.players[0]; if (p.vx || p.vy) { n++; if (Math.min(Math.abs(p.fx), Math.abs(p.fy)) > 0.12) slant++; } }
  assert.ok(slant / n > 0.35, slant + '/' + n);
});
