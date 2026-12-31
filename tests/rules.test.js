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
  const n = [0, 0, 0]; s.canvas.chunks.forEach(c => c.forEach(t => n[t]++)); assert.deepEqual(n.slice(0, 2), s.canvas.area);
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
