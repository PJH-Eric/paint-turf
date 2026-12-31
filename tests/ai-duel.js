'use strict';
const test = require('node:test');
const assert = require('node:assert');
const R = require('../public/js/rules.js');
const AI = require('../public/js/ai.js');

const mk = (n, o) => R.createGame(Object.assign({
  seed: 7, map: 'meadow', timeLimit: 60,
  players: Array.from({ length: n }, (_, i) => ({ slot: i, name: 'P' + i, look: 'bean', kind: 'human', team: i % 2 }))
}, o));

module.exports = (hi, lo) => test('電腦難度：' + hi + ' 明顯強於 ' + lo, () => {
  const duel = (l0, l1, seed, map) => {
    const s = mk(2, { seed, map }), lv = [l0, l1], bs = lv.map((l, i) => AI.createBrain(l, seed * 9 + i));
    let worst = 0;
    while (s.phase !== 'over') { const inp = {}; s.players.forEach((p, k) => { const t = process.hrtime.bigint(); inp[k] = AI.think(bs[k], s, p, R.DT); worst = Math.max(worst, Number(process.hrtime.bigint() - t) / 1e6); }); R.step(s, inp, R.DT); }
    return s.result.winner;
  };
  {
    let win = 0, n = 0;
    for (const map of R.MAPS) for (let k = 1; k <= 10; k++) { const flip = k % 2; const w = duel(flip ? lo : hi, flip ? hi : lo, k, map); n++; if (w === (flip ? 1 : 0)) win++; }
    console.log(hi + ' 對 ' + lo + '：' + win + '/' + n);
    assert.ok(win / n >= 0.7, hi + ' ' + win + '/' + n);
  }
});
