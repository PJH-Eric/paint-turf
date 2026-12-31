'use strict';
const test = require('node:test'), assert = require('node:assert'), S = require('../public/js/storage.js');
const mem = () => { const d = {}; return { d, getItem: k => (k in d ? d[k] : null), setItem: (k, v) => { d[k] = String(v); } }; };
const game = (id, o) => Object.assign({ id, mode: 'solo', level: 'normal', map: 'meadow', time: 90, outcome: 'win', area: 100, hits: 1, share: 0.6, at: '2026-01-01T00:00:00Z' }, o);
test('重複結算只算一次、統計分開、成就到門檻才解鎖一次', () => {
  const m = mem(), a = S.create(m), b = S.create(m);
  assert.deepEqual(a.record(game('1')).unlocked, ['first', 'win1']); assert.equal(b.record(game('1')).dup, true);
  assert.deepEqual(b.record(game('2', { area: 249, share: 0.699 })).unlocked, []); assert.deepEqual(a.record(game('3', { area: 250, share: 0.7, hits: 6 })).unlocked, ['area250', 'hits6', 'share70']);
  assert.deepEqual(a.record(game('4', { level: 'hard', outcome: 'lose', area: 300 })).unlocked, []); assert.deepEqual(a.record(game('5', { mode: 'online', level: null, outcome: 'draw' })).unlocked, ['online']);
  const r = a.records(); assert.equal(r.total.games, 5); assert.equal(r.total.wins, 3); assert.equal(r.stats['solo|normal|90'].games, 3); assert.equal(r.stats['solo|normal|90'].best, 250); assert.equal(r.stats['solo|hard|90'].wins, 0);
});
test('只留最近 100 局但統計不減；清除後舊局不復活、設定不受影響', () => {
  const m = mem(), s = S.create(m); for (let i = 0; i < 130; i++) s.record(game('g' + i));
  assert.equal(s.records().recent.length, S.KEEP); assert.equal(s.records().total.games, 130); assert.equal(s.record(game('g0')).dup, true);
  s.settings.bgm = 0; s.save('settings'); s.clearRecords(); assert.equal(s.records().total.games, 0); assert.equal(s.record(game('g129')).dup, true); assert.equal(S.create(m).settings.bgm, 0);
  s.record(game('new')); s.resetSettings(); assert.equal(s.records().total.games, 1);
});
test('壞資料與寫入失敗不會中斷遊戲', () => {
  const m = mem(); m.d['paint-turf:v1:records'] = '{"recent":5}'; m.d['paint-turf:v1:settings'] = '{oops'; const s = S.create(m);
  assert.equal(s.settings.sfx, 0.8); assert.equal(s.record(game('1')).dup, false); assert.ok(m.d['paint-turf:v1:records:broken']);
  const full = S.create({ getItem: () => null, setItem() { throw new Error('quota'); } }); assert.equal(full.record(game('1')).saved, false);
});
