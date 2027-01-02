'use strict';
const test = require('node:test'), assert = require('node:assert');
const { createHub, cleanName } = require('../lib/rooms.js');

function rig(limits) {
  let t = 1e6; const box = new Map();
  const hub = createHub({ now: () => t, limits, emit: (k, m) => { if (!box.has(k)) box.set(k, []); box.get(k).push(JSON.parse(JSON.stringify(m))); } });
  const of = (k, type) => (box.get(k) || []).filter(m => !type || m.type === type), last = (k, type) => of(k, type).pop();
  return {
    hub, of, last, room: k => last(k, 'room').room, clear: () => box.clear(),
    in: (k, name) => hub.connect(k, { name: name || k }), say: (k, type, m) => hub.handle(k, Object.assign({ type }, m)),
    pass(ms, stepMs) { for (let i = 0; i < ms; i += stepMs || 33) { t += stepMs || 33; hub.tick(); } }
  };
}
const duo = l => { const r = rig(l); r.in('a'); r.in('b'); r.say('a', 'create', { roomName: 'R' }); const id = r.room('a').id; r.say('b', 'join', { room: id }); r.id = id; return r; };
const begin = r => { r.say('b', 'ready', { on: true }); r.say('a', 'start'); };

test('快速加入：有空房就進、沒有就開；略過私人房與遊戲中', () => {
  const r = rig(); ['a', 'b', 'c', 'd'].forEach(k => r.in(k));
  r.say('a', 'create', { private: true }); r.hub.tick(); assert.equal(r.last('b', 'rooms').rooms.length, 0);
  r.say('b', 'quick'); assert.equal(r.last('b', 'joined').note, 'opened');
  r.say('c', 'quick'); assert.equal(r.room('c').id, r.room('b').id); assert.notEqual(r.room('c').seats[1].team, r.room('c').seats[0].team);
  r.say('c', 'ready', { on: true }); r.say('b', 'start'); r.say('d', 'quick'); assert.notEqual(r.room('d').id, r.room('b').id);
});
test('開始條件：至少兩隊有人、人數不必平均、其他人要準備；只有房主能開始', () => {
  const r = duo(); assert.equal(r.room('a').block, 'notready');
  r.say('b', 'ready', { on: true }); r.say('b', 'start'); assert.ok(!r.last('a', 'start'));
  r.say('b', 'team', { to: 0 }); assert.equal(r.room('a').block, 'few'); r.say('b', 'team');
  r.say('a', 'addai', { level: 'hard' }); r.say('a', 'addai', { level: 'nope' }); const s = r.room('a').seats; assert.equal(s[2].level, 'hard'); assert.equal(s[3].level, 'normal');
  const i = s.findIndex(x => x.kind === 'ai' && x.team === 1); r.say('b', 'team', { seat: i }); assert.equal(r.room('a').seats[i].team, 1, '非房主換不了電腦');
  assert.equal(r.room('a').seats[1].team, 2, '改成換了自己'); r.say('b', 'team', { to: 1 });
  r.say('a', 'team', { seat: i, to: 0 }); assert.equal(r.room('a').block, null, '3 對 1 也可以'); r.say('a', 'team', { seat: 1 }); assert.equal(r.room('a').seats[1].team, 1, '房主不能換真人的隊');
});
test('最多 4 隊 8 人：可指定隊伍、1v1v2v4 能開始、自動入座維持平均', () => {
  const r = duo(); assert.equal(r.room('a').seats.length, 8);
  for (const to of [4, -1, 1.5, 'x']) r.say('b', 'team', { to }); assert.equal(r.room('b').seats[1].team, 1, '不存在的隊伍不能選');
  r.say('b', 'team', { to: 3 }); assert.equal(r.room('b').seats[1].team, 3);
  for (const t of [1, 2, 2, 3, 3, 3]) r.say('a', 'addai', { team: t, level: 'easy' });
  const count = () => [0, 1, 2, 3].map(t => r.room('a').seats.filter(s => s.team === t).length); assert.deepEqual(count(), [1, 1, 2, 4]);
  r.say('b', 'ready', { on: true }); assert.equal(r.room('a').block, null); r.say('a', 'start'); assert.equal(r.last('b', 'start').info.players.length, 8); assert.equal(r.last('b', 'snap').s.p.length, 8);
  const e = duo(); e.say('a', 'addai', { team: 3 }); e.say('b', 'ready', { on: true }); e.say('a', 'start'); assert.deepEqual(new Set(e.last('a', 'start').info.players.map(p => p.team)), new Set([0, 1, 3]), '3 隊也能開始');
  const q = duo(); q.say('a', 'addai', { team: 2 }); for (let i = 0; i < 20; i++) q.say('a', 'addai'); assert.equal(q.room('a').seats.filter(s => s.kind !== 'empty').length, 8);
  assert.deepEqual([0, 1, 2, 3].map(t => q.room('a').seats.filter(s => s.team === t).length), [3, 3, 2, 0]);
});
test('對局中回到房間：保留座位與房號，離開本局，結束後可再開始', () => {
  const r = duo(); r.say('a', 'addai', { team: 1 }); begin(r);
  r.pass(3200);
  r.say('b', 'backroom');
  const room = r.room('b');
  assert.equal(room.id, r.id); assert.equal(room.seats[1].kind, 'human'); assert.equal(room.seats[1].ready, false);
  assert.equal(r.hub.rooms.get(r.id).game.slot.has('b'), false);
  assert.equal(r.hub.rooms.get(r.id).game.state.players[1].gone, true);
  r.pass(130000);
  assert.equal(r.room('b').playing, false);
  begin(r); assert.ok(r.last('b', 'start'));
});

test('換隊：每位玩家都能自己選隊，觀戰者可以直接坐進指定的隊', () => {
  const r = duo(); for (const k of ['a', 'b']) for (const to of [3, 0, 2, 1]) { r.say(k, 'team', { to }); assert.equal(r.room(k).seats[k === 'a' ? 0 : 1].team, to); }
  r.say('b', 'ready', { on: true }); r.say('b', 'team', { to: 2 }); assert.equal(r.room('b').seats[1].team, 2, '準備後也能換');
  r.say('b', 'watch'); r.say('b', 'sit', { team: 3 }); const q = r.room('b'); assert.equal(q.seats[q.you.seat].team, 3); r.say('b', 'watch'); r.say('b', 'sit', { team: 9 }); assert.ok(r.room('b').seats[r.room('b').you.seat].team < 4);
});
test('權威對局：輸入限幅、觀戰者與偽造訊息無效、結果由伺服器給', () => {
  const r = duo(); begin(r); const g = r.hub.rooms.get(r.id).game;
  r.in('s'); r.say('s', 'join', { room: r.id }); assert.equal(r.last('s', 'joined').role, 'spectator'); assert.equal(r.last('s', 'start').slot, -1);
  r.pass(3200); const x = g.state.players[0].x;
  r.say('s', 'input', { x: 1, y: 0 }); r.say('a', 'input', { x: 999, y: 'x', painted: 5000 }); r.say('a', 'result', { winner: 0 }); r.say('b', 'settings', { set: { time: 60 } });
  r.pass(1000); const v = g.state.players[0].x - x; assert.ok(v > 3 && v < 5, String(v)); assert.equal(g.state.players[1].x, 6.5);
  for (const bad of [null, 5, [], { type: 'input' }, { type: 'kick', pid: {} }, { type: 'settings', set: 'x' }, { type: 'removeai', seat: -1 }, { type: 'ailevel', seat: '__proto__' }, { type: '__proto__' }, { type: 'join', room: {}, token: [] }, { type: 'lobbychat', op: {} }]) r.hub.handle('a', bad);
  for (let i = 0; i < 125; i++) { r.say('a', 'input', { x: i % 2 ? 1 : -1, y: 0.3 }); r.say('b', 'input', { x: 0, y: i % 2 ? 1 : -1 }); r.pass(1000); }
  const res = r.last('a', 'result'); assert.ok(res.result.winner >= -1); assert.equal(res.id, r.last('a', 'start').id); assert.equal(r.of('a', 'result').length, 1); assert.equal(r.room('a').playing, false);
  begin(r); assert.notEqual(r.last('a', 'start').id, res.id); assert.equal(r.last('a', 'snap').s.ph, 'countdown');
});
test('最後一位真人離開就關房：電腦與觀戰者留不住，邀請失效也不能復活', () => {
  const r = duo(); r.say('a', 'addai'); r.say('a', 'invite', { role: 'player' }); const tok = r.room('a').invites.player;
  r.in('s'); r.say('s', 'join', { room: r.id, as: 'spectator' }); begin(r);
  r.say('a', 'leave'); assert.equal(r.room('b').you.host, true); r.say('b', 'leave');
  assert.equal(r.hub.rooms.size, 0); assert.equal(r.last('s', 'left').why, 'closed');
  r.say('a', 'join', { room: r.id, token: tok }); assert.equal(r.last('a', 'joinFailed').code, 'closed'); r.pass(500);
});
test('邀請：角色由 token 決定、可撤銷、會過期；只有房主拿得到', () => {
  const r = duo({ INVITE_MS: 5000 }); r.say('b', 'invite', { role: 'player' }); assert.ok(!r.room('b').invites);
  r.say('a', 'invite', { role: 'spectator' }); const t = r.room('a').invites.spectator; assert.ok(t.length >= 16);
  r.in('c'); r.say('c', 'inviteInfo', { room: r.id, token: t }); assert.equal(r.last('c', 'inviteInfo').watch, true); assert.ok(!r.last('c', 'joined'), '查詢不會直接加入');
  r.say('c', 'join', { room: r.id, token: t, as: 'player', name: '   ' }); assert.equal(r.last('c', 'joinFailed').code, 'name');
  r.say('c', 'join', { room: r.id, token: t, as: 'player', name: '新名字' }); assert.equal(r.last('c', 'joined').role, 'spectator'); assert.equal(r.room('a').specs[0].name, '新名字');
  r.say('a', 'revoke'); r.in('d'); r.say('d', 'inviteInfo', { room: r.id, token: t }); assert.equal(r.last('d', 'inviteInfo').code, 'revoked');
  r.say('a', 'invite', { role: 'player' }); const t2 = r.room('a').invites.player; r.pass(6000, 500); r.say('d', 'join', { room: r.id, token: t2 }); assert.equal(r.last('d', 'joinFailed').code, 'expired');
});
test('斷線寬限內可回座並拿到完整畫布；超過就離場', () => {
  const r = duo(); begin(r); r.pass(3200); r.say('b', 'input', { x: -1, y: 0 }); r.pass(1500);
  r.hub.disconnect('b'); assert.equal(r.room('a').seats[1].on, false); const g = r.hub.rooms.get(r.id).game, x = g.state.players[1].x; r.pass(1000); assert.ok(Math.abs(g.state.players[1].x - x) < 0.01, '斷線後停下');
  r.in('b'); assert.equal(r.last('b', 'welcome').room.id, r.id); assert.equal(r.last('b', 'start').slot, 1); assert.equal(r.last('b', 'snap').s.g.length, g.state.canvas.strokes.length);
  r.hub.disconnect('b'); for (let i = 0; i < 32; i++) { r.say('a', 'input', { x: 1, y: i % 2 }); r.pass(1000); }
  assert.equal(r.last('a', 'result').result.reason, 'left'); assert.equal(r.room('a').seats[1].kind, 'empty');
});
test('閒置先警告再離場', () => {
  const r = duo(); begin(r); r.pass(3200);
  for (let i = 0; i < 27; i++) { r.say('a', 'input', { x: i % 2 ? 1 : -1, y: 0 }); r.pass(1000); }
  assert.equal(r.of('b', 'idle').length, 1); assert.ok(!r.last('a', 'idle'));
  for (let i = 0; i < 15; i++) { r.say('a', 'input', { x: i % 2 ? 1 : -1, y: 0 }); r.pass(1000); }
  assert.equal(r.last('b', 'left').why, 'idle');
});
test('踢人：只有房主可以，被踢的人回不來', () => {
  const r = duo(), pid = k => r.room(k).you.pid; r.say('b', 'kick', { pid: pid('a') }); assert.ok(!r.last('a', 'left'));
  r.say('a', 'kick', { pid: pid('b') }); assert.equal(r.last('b', 'left').why, 'kicked'); r.say('b', 'join', { room: r.id }); assert.equal(r.last('b', 'joinFailed').code, 'banned');
});
test('聊天：限速、消毒、對局中觀戰頻道分開；大廳聊天私人房不公告', () => {
  const r = duo(); r.in('s'); r.say('s', 'join', { room: r.id, as: 'spectator' }); r.clear();
  r.say('a', 'chat', { text: '<img onerror=1>\u202e' + 'x'.repeat(200) }); r.say('a', 'chat', { text: '太快' });
  const m = r.of('b', 'chat'); assert.equal(m.length, 1); assert.ok(m[0].m.text.length <= 60 && !m[0].m.text.includes('\u202e')); assert.equal(r.last('a', 'err').code, 'chatfast');
  begin(r); r.pass(1000); r.clear(); r.say('s', 'chat', { text: '報點' }); assert.ok(!r.last('a', 'chat')); assert.ok(r.last('s', 'chat'));
  r.in('l'); r.in('p'); r.in('q'); r.say('l', 'lobbychat', { op: 'join', name: 'l' }); r.clear(); r.say('p', 'create', { private: true }); assert.equal(r.of('l', 'lobbychat').filter(x => x.op === 'msg').length, 0); r.say('q', 'create', {}); assert.equal(r.of('l', 'lobbychat').filter(x => x.op === 'msg').length, 1);
});
test('在線人數、房間上限、名稱清理', () => {
  const r = duo(); r.in('c'); assert.equal(r.last('c', 'online').n, 3); r.hub.disconnect('b'); assert.equal(r.last('c', 'online').n, 2);
  r.say('a', 'settings', { set: { max: 2, time: 77, map: 'x', items: false } }); const q = r.room('a'); assert.equal(q.seats.length, 8, '座位數固定'); assert.equal(q.settings.time, 120); assert.equal(q.settings.items, false);
  assert.deepEqual(require('../lib/rooms.js').LOOKS, [...require('fs').readFileSync(require('path').join(__dirname, '../public/js/art.js'), 'utf8').match(/const LOOKS = \[([^\]]+)/)[1].matchAll(/'(\w+)'/g)].map(m => m[1]), '前後端的角色清單要一致');
  for (let i = 0; i < 6; i++) r.say('a', 'addai');
  for (const k of ['a', 'b']) r.say(k, 'profile', { name: k, look: 'cat' });
  const now = r.room('a').seats, of = kind => now.filter(s => s.kind === kind).map(s => s.look); assert.deepEqual(of('human'), ['cat', 'cat'], '玩家可以選同一隻'); assert.equal(new Set(of('ai')).size, 6, '電腦不重複');
  assert.equal(cleanName('<b>壞"人</b>'), 'b壞人/b'); assert.equal(cleanName('一二三四五六七八九十十一'), '一二三四五六七八九十');
});

test('真人全員準備好房主才能開始：未準備/取消/新加入/斷線都擋，房主+AI 可直接開始，換房主後仍成立', () => {
  const solo = rig(); solo.in('a'); solo.say('a', 'create', { roomName: 'R' }); solo.say('a', 'addai', { team: 1 });
  assert.deepEqual(solo.room('a').waiting, []); assert.equal(solo.room('a').block, null, '只有房主+AI 不必等準備');
  solo.say('a', 'start'); assert.ok(solo.last('a', 'start'));
  const r = duo(); assert.deepEqual(r.room('a').waiting, ['b']);
  r.say('a', 'start'); assert.ok(!r.last('a', 'start'), '伺服器端擋下未全員準備的開始');
  assert.equal(r.last('a', 'err').code, 'notready'); assert.deepEqual(r.last('a', 'err').args, { n: 1, names: 'b' });
  r.say('b', 'ready', { on: true }); assert.equal(r.room('a').block, null);
  r.say('b', 'ready', { on: false }); assert.equal(r.room('a').block, 'notready', '取消準備後又不能開始');
  r.say('b', 'ready', { on: true }); r.in('c'); r.say('c', 'join', { room: r.id });
  assert.deepEqual(r.room('a').waiting, ['c'], '新加入真人預設未準備');
  r.say('c', 'ready', { on: true }); assert.equal(r.room('a').block, null);
  r.hub.disconnect('b'); assert.deepEqual(r.room('a').waiting, ['b'], '斷線中的真人不算準備好');
  r.say('a', 'start'); assert.ok(!r.last('a', 'start'));
  r.in('b'); assert.equal(r.room('a').block, null, '重連後恢復準備狀態');
  r.say('c', 'leave'); assert.equal(r.room('a').block, null, '未準備者離開後不卡房');
  const h = duo(); h.say('b', 'ready', { on: true }); h.say('a', 'leave');
  assert.equal(h.room('b').you.host, true); h.in('c'); h.say('c', 'join', { room: h.id });
  assert.deepEqual(h.room('b').waiting, ['c'], '換房主後新成員仍要準備');
  h.say('b', 'start'); assert.ok(!h.last('b', 'start'));
  h.say('c', 'ready', { on: true }); h.say('b', 'start'); assert.ok(h.last('b', 'start'));
});
