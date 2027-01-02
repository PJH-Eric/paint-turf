/* ===== lib/rooms.js — 房間、分隊、觀戰、邀請、聊天、權威對局（純邏輯，不碰網路） =====
 *
 * server.js 把訊息丟進 hub.handle()，hub 用 emit(key, msg) 回應，所以整個流程可以不開網路直接測。
 * 只有「實體玩家」能讓房間存活：最後一位真人離開（電腦、觀戰者不算）就立刻關房、邀請失效、對局停止。
 * 訊息只送代碼與參數，文字由各端依自己的語言顯示。
 */
'use strict';
const crypto = require('crypto');
const Rules = require('../public/js/rules.js');
const AI = require('../public/js/ai.js');
const LobbyChat = require('./lobby-chat.js');

const LOOKS = ['bean', 'horn', 'antenna', 'spike', 'ears', 'leaf', 'cyclops', 'tuft',
  'cat', 'frog', 'panda', 'pig', 'penguin', 'unicorn', 'robot', 'mushroom'];
const DEFAULTS = {
  GRACE_MS: 30000,                 /* 斷線保留席位的時間 */
  IDLE_WARN_MS: 25000,             /* 一局最長 2 分鐘，閒置門檻依節奏縮短 */
  IDLE_OUT_MS: 40000,
  INVITE_MS: 6 * 3600 * 1000,
  CLOSED_KEEP_MS: 3600 * 1000,
  SPEC_CAP: 20, MAX_ROOMS: 200, MAX_CHAT: 60
};
const SNAP_EVERY = 2;              /* 30 Hz 模擬、15 Hz 廣播；畫面端自行補間 */
const STEP_MS = Rules.DT * 1000;
const inList = (v, l) => l.indexOf(v) >= 0;
const strip = s => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim();
const cut = (s, n) => Array.from(s).slice(0, n).join('');
const cleanName = (raw, fb) => cut(strip(raw).replace(/[<>&"'`\\]/g, ''), 10) || fb || '';

function createHub(opt) {
  opt = opt || {};
  const C = Object.assign({}, DEFAULTS, opt.limits);
  const now = opt.now || Date.now, emit = opt.emit || (() => {});
  const persons = new Map(), byPid = new Map(), rooms = new Map(), closed = new Map();
  let pidSeq = 1, dirty = false;
  const lobbyChat = LobbyChat.createHub({ send: emit, key: 'type', now });
  const rint = n => crypto.randomInt(n);

  const humans = r => r.seats.filter(s => s.kind === 'human');
  const filled = r => r.seats.filter(s => s.kind !== 'empty');
  const seatOf = (r, key) => r.seats.findIndex(s => s.kind === 'human' && s.key === key);
  const members = r => humans(r).map(s => s.key).concat(r.specs);
  const teamN = (r, t) => filled(r).filter(s => s.team === t).length;
  const say = (r, msg, keys) => { for (const k of keys || members(r)) emit(k, msg); };
  const err = (key, code, args) => emit(key, { type: 'err', code, args });
  const sys = (r, code, name) => { const m = { sys: code, name }; r.chat.push(m); if (r.chat.length > 40) r.chat.shift(); say(r, { type: 'chat', m }); };

  function roomCode() {
    for (;;) { let id = ''; for (let i = 0; i < 4; i++) id += 'ABCDEFGHJKLMNPQRSTUVWXYZ'[rint(24)]; if (!rooms.has(id) && !closed.has(id)) return id; }
  }
  const freeLook = (r, want, except) => {
    /* 玩家選什麼就用什麼，可以重複；電腦挑目前最少人用的 */
    if (inList(want, LOOKS)) return want;
    const n = l => r.seats.filter((s, i) => s.kind !== 'empty' && i !== except && s.look === l).length;
    return LOOKS.slice().sort((a, b) => n(a) - n(b))[0];
  };

  /* ---------- 檢視 ---------- */
  const listRooms = () => Array.from(rooms.values()).filter(r => !r.settings.private).sort((a, b) => b.at - a.at).slice(0, 60).map(r => ({
    id: r.id, name: r.name, playing: !!r.game, n: filled(r).length, max: r.seats.length, ai: r.seats.filter(s => s.kind === 'ai').length, specs: r.specs.length, time: r.settings.time, map: r.settings.map, teams: new Set(filled(r).map(s => s.team)).size
  }));
  /* 還沒準備好的真人（房主不算，房主按開始就是準備好了；斷線中的真人也不算準備好，AI 不算） */
  const waiting = r => r.seats.filter((s, i) => s.kind === 'human' && i !== r.host && (!s.ready || !persons.get(s.key).on)).map(s => s.name);
  function startBlock(r) {
    if (r.game) return 'playing';
    if (new Set(filled(r).map(s => s.team)).size < 2) return 'few';      /* 人數不必平均，至少兩隊有人就能開始 */
    if (waiting(r).length) return 'notready';                             /* 真人全員準備好了，房主才能開始 */
    return null;
  }
  function roomView(r, key) {
    const seat = seatOf(r, key), host = seat >= 0 && seat === r.host;
    const v = {
      id: r.id, name: r.name, playing: !!r.game, settings: r.settings, host: r.host, block: startBlock(r), waiting: waiting(r),
      seats: r.seats.map(s => (s.kind === 'empty' ? { kind: 'empty' } : { kind: s.kind, name: s.name, look: s.look, team: s.team, level: s.level, ready: !!s.ready, on: s.kind === 'ai' || !!persons.get(s.key).on, pid: s.kind === 'human' ? persons.get(s.key).pid : 0 })),
      specs: r.specs.map(k => ({ pid: persons.get(k).pid, name: persons.get(k).name })),
      you: { pid: persons.get(key).pid, seat, host }
    };
    if (host) { v.invites = {}; r.invites.forEach((i, t) => { if (now() < i.until) v.invites[i.role] = t; }); }
    return v;
  }
  function push(r) { for (const k of members(r)) emit(k, { type: 'room', room: roomView(r, k) }); dirty = true; }
  const online = () => { let n = 0; persons.forEach(p => { if (p.on) n++; }); return n; };
  const inLobby = p => p.on && !p.room;
  function pushOnline() { const n = online(); persons.forEach(p => { if (inLobby(p)) emit(p.key, { type: 'online', n }); }); }

  /* ---------- 連線 ---------- */
  function setProfile(p, m) {
    p.name = cleanName(m.name, p.name || 'Clay ' + p.pid);
    if (inList(m.look, LOOKS)) p.look = m.look;
  }
  function connect(key, hello) {
    let p = persons.get(key);
    if (!p) { p = { key, pid: pidSeq++, name: '', look: 'bean', on: true, off: 0, room: null, chatAt: 0 }; persons.set(key, p); byPid.set(p.pid, p); }
    p.on = true; p.off = 0; setProfile(p, hello || {});
    const r = p.room && rooms.get(p.room);
    emit(key, { type: 'welcome', pid: p.pid, name: p.name, room: r ? roomView(r, key) : null });
    if (r) { emit(key, { type: 'chatlog', msgs: r.chat }); if (r.game) sendGame(r, key); push(r); } else emit(key, { type: 'rooms', rooms: listRooms() });
    pushOnline();
  }
  function disconnect(key) {
    lobbyChat.drop(key);
    const p = persons.get(key);
    if (!p || !p.on) return;
    p.on = false; p.off = now();
    const r = p.room && rooms.get(p.room);
    if (r) {
      const slot = r.game && r.game.slot.get(key);
      if (slot != null) r.game.inputs[slot] = { x: 0, y: 0, use: false };      /* 放開搖桿，不讓角色一路走 */
      push(r);
    }
    pushOnline();
  }

  /* ---------- 進出房間 ---------- */
  function openRoom(p, m, priv) {
    if (rooms.size >= C.MAX_ROOMS) { err(p.key, 'busy'); return null; }
    const r = {
      id: roomCode(), name: cut(strip(m.roomName), 16) || p.name, at: now(), host: 0, specs: [], chat: [], banned: new Set(), invites: new Map(), game: null,
      seats: Array.from({ length: Rules.MAX_PLAYERS }, () => ({ kind: 'empty' })), settings: { time: 120, map: 'meadow', items: true, private: !!priv, level: 'normal' }
    };
    rooms.set(r.id, r);
    sit(r, p, 0);
    emit(p.key, { type: 'joined', role: 'player', note: m.type === 'quick' ? 'opened' : null });
    sys(r, 'opened', p.name); push(r); pushOnline();
    if (!priv) lobbyChat.roomOpened({ code: r.id, roomName: r.name, host: p.name });
    return r;
  }
  /** 自動入座：前兩隊加上已經有人的隊伍中，人最少的那一隊 */
  function thin(r) { return [0, 1, 2, 3].filter(t => t < 2 || teamN(r, t)).reduce((a, t) => (teamN(r, t) < teamN(r, a) ? t : a)); }
  const isTeam = t => Number.isInteger(t) && t >= 0 && t < Rules.TEAMS;
  function sit(r, p, i) {
    lobbyChat.drop(p.key);
    r.seats[i] = { kind: 'human', key: p.key, name: p.name, look: freeLook(r, p.look, i), team: thin(r), ready: false };
    p.room = r.id;
  }
  function join(p, r, want) {
    if (p.room === r.id) { push(r); return; }
    if (r.banned.has(p.key)) { emit(p.key, { type: 'joinFailed', code: 'banned' }); return; }
    const free = r.seats.findIndex(s => s.kind === 'empty');
    let role = want === 'spectator' ? 'spectator' : 'player', note = null;
    if (role === 'player' && r.game) { role = 'spectator'; note = 'playing'; } else if (role === 'player' && free < 0) { role = 'spectator'; note = 'full'; }
    if (role === 'spectator' && r.specs.length >= C.SPEC_CAP) { emit(p.key, { type: 'joinFailed', code: 'specfull' }); return; }
    if (p.room) leave(p.key);
    if (role === 'player') sit(r, p, free); else { lobbyChat.drop(p.key); r.specs.push(p.key); p.room = r.id; }
    emit(p.key, { type: 'joined', role, note });
    emit(p.key, { type: 'chatlog', msgs: r.chat });
    sys(r, role === 'player' ? 'joined' : 'watching', p.name);
    push(r); pushOnline();
    if (r.game) sendGame(r, p.key);
  }
  function leave(key, why) {
    const p = persons.get(key), r = p && p.room && rooms.get(p.room);
    if (!p) return;
    p.room = null;
    if (!r) return;
    const i = seatOf(r, key);
    if (i >= 0) {
      const slot = r.game && r.game.slot.get(key);
      if (slot != null) { Rules.removePlayer(r.game.state, slot); r.game.slot.delete(key); }
      r.seats[i] = { kind: 'empty' };
    } else r.specs = r.specs.filter(k => k !== key);
    emit(key, { type: 'left', why: why || 'leave' });
    emit(key, { type: 'rooms', rooms: listRooms() }); pushOnline();
    if (!humans(r).length) { close(r); return; }
    sys(r, why || 'left', p.name);
    if (i >= 0 && r.host === i) { r.host = r.seats.findIndex(s => s.kind === 'human' && persons.get(s.key).on); if (r.host < 0) r.host = r.seats.findIndex(s => s.kind === 'human'); r.seats[r.host].ready = false; sys(r, 'host', r.seats[r.host].name); }
    push(r);
  }
  function close(r) {
    rooms.delete(r.id); closed.set(r.id, now());
    r.game = null; r.invites.clear();
    for (const k of r.specs) { const p = persons.get(k); if (p) p.room = null; emit(k, { type: 'left', why: 'closed' }); emit(k, { type: 'rooms', rooms: listRooms() }); }
    r.specs = []; dirty = true; pushOnline();
  }
  function invite(id, token) {
    id = String(id || '').toUpperCase();
    const r = rooms.get(id);
    if (!r) return { code: closed.has(id) ? 'closed' : 'invalid' };
    const i = r.invites.get(String(token));
    if (!i) return { code: r.dead && r.dead.has(String(token)) ? 'revoked' : 'invalid' };
    if (now() >= i.until) return { code: 'expired' };
    return { r, role: i.role };
  }

  /* ---------- 對局 ---------- */
  function start(r) {
    const slot = new Map(), occ = filled(r);
    const players = occ.map((s, n) => { if (s.kind === 'human') { slot.set(s.key, n); s.ready = false; persons.get(s.key).act = 0; } return { slot: n, name: s.kind === 'ai' ? '' : s.name, look: s.look, kind: s.kind, level: s.level || null, team: s.team }; });
    const seed = rint(4294967295), state = Rules.createGame({ seed, players, map: r.settings.map, timeLimit: r.settings.time, items: r.settings.items });
    if (opt.quick) { state.count = opt.quick.count; state.timeLeft = opt.quick.time; }
    r.game = { seats: occ.map(s => r.seats.indexOf(s)), id: 'o' + crypto.randomBytes(8).toString('hex'), state, slot, sent: 0, ev: [], last: now(), acc: 0, n: 0, seen: players.map(() => 0), warned: new Set(), inputs: players.map(() => ({ x: 0, y: 0, use: false })), brains: players.map((p, i) => (p.kind === 'ai' ? AI.createBrain(p.level, seed + i * 101) : null)) };
    for (const k of members(r)) sendGame(r, k);
    push(r);
  }
  function sendGame(r, key) {
    const g = r.game;
    emit(key, { type: 'start', id: g.id, seats: g.seats, info: Rules.startInfo(g.state), slot: g.slot.has(key) ? g.slot.get(key) : -1 });
    emit(key, { type: 'snap', s: Rules.snapshot(g.state, 0) });
  }
  function run(r, t) {
    const g = r.game, s = g.state;
    g.acc = Math.min(250, g.acc + t - g.last); g.last = t;
    while (g.acc >= STEP_MS) {
      g.acc -= STEP_MS;
      g.brains.forEach((b, i) => { if (b) g.inputs[i] = AI.think(b, s, s.players[i], Rules.DT); });
      Rules.step(s, g.inputs, Rules.DT);
      g.ev.push(...s.events); g.n++;
      if (g.n % SNAP_EVERY === 0 || s.phase === 'over') {
        const m = { type: 'snap', s: Rules.snapshot(s, g.sent) };
        if (g.ev.length) m.e = g.ev;
        g.ev = []; g.sent = s.canvas.strokes.length;
        say(r, m);
      }
      if (s.phase === 'over') { say(r, { type: 'result', id: g.id, result: s.result }); r.game = null; push(r); return; }
    }
    if (s.phase !== 'playing') return;
    /* 閒置：握著搖桿不動也算有在玩 */
    for (const [key, slot] of Array.from(g.slot)) {
      const inp = g.inputs[slot], p = persons.get(key);
      if (!g.seen[slot] || inp.x || inp.y || !p.on) { g.seen[slot] = t; g.warned.delete(slot); continue; }
      const idle = t - g.seen[slot];
      if (idle > C.IDLE_OUT_MS) { leave(key, 'idle'); if (!r.game) return; } else if (idle > C.IDLE_WARN_MS && !g.warned.has(slot)) { g.warned.add(slot); emit(key, { type: 'idle', sec: Math.round((C.IDLE_OUT_MS - idle) / 1000) }); }
    }
  }

  /* ---------- 訊息 ---------- */
  function handle(key, m) {
    const p = persons.get(key);
    if (!p || !m || typeof m !== 'object') return;
    const r = p.room ? rooms.get(p.room) : null, seat = r ? seatOf(r, key) : -1, me = seat >= 0 ? r.seats[seat] : null, host = !!me && seat === r.host;
    switch (m.type) {
      case 'input': {
        const slot = r && r.game && r.game.slot.get(key);
        if (slot == null) return;
        const i = r.game.inputs[slot], n = v => (Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0);
        i.x = n(m.x); i.y = n(m.y); if (m.use === true) { i.use = true; r.game.seen[slot] = now(); }
        return;
      }
      case 'ping': emit(key, { type: 'pong', t: Number(m.t) || 0 }); return;
      case 'lobbychat': if (!r) lobbyChat.handle(key, m); return;
      case 'rooms': if (!r) { emit(key, { type: 'rooms', rooms: listRooms() }); emit(key, { type: 'online', n: online() }); } return;
      case 'profile':
        if (r && r.game) return;
        setProfile(p, m);
        if (me) { me.name = p.name; me.look = freeLook(r, p.look, seat); }
        if (r) push(r);
        return;
      case 'create': if (r) leave(key); setProfile(p, m); openRoom(p, m, m.private === true); return;
      case 'quick': {
        if (r) leave(key);
        setProfile(p, m);
        const open = Array.from(rooms.values()).filter(x => !x.settings.private && !x.game && !x.banned.has(key) && x.seats.some(s => s.kind === 'empty')).sort((a, b) => humans(b).length - humans(a).length || a.at - b.at)[0];
        if (open) join(p, open, 'player'); else openRoom(p, m, false);
        return;
      }
      case 'inviteInfo': {
        const q = invite(m.room, m.token);
        emit(key, q.r ? { type: 'inviteInfo', ok: true, room: q.r.id, name: q.r.name, role: q.role, watch: q.role === 'spectator' || !!q.r.game || !q.r.seats.some(s => s.kind === 'empty') } : { type: 'inviteInfo', ok: false, code: q.code });
        return;
      }
      case 'join': {
        let q;
        if (m.token) q = invite(m.room, m.token);                    /* 角色由 token 決定，不看用戶端自稱 */
        else { const id = String(m.room || '').toUpperCase(), x = rooms.get(id); q = x ? { r: x, role: m.as } : { code: closed.has(id) ? 'closed' : 'invalid' }; }
        if (!q.r) { emit(key, { type: 'joinFailed', code: q.code }); return; }
        if (m.name != null && !cleanName(m.name)) { emit(key, { type: 'joinFailed', code: 'name' }); return; }
        setProfile(p, m); join(p, q.r, q.role);
        return;
      }
    }
    if (!r) return;
    switch (m.type) {
      case 'leave': leave(key); return;
      case 'chat': {
        const text = LobbyChat.censor(cut(strip(m.text), C.MAX_CHAT));
        if (!text) return;
        if (now() - p.chatAt < 700) { err(key, 'chatfast'); return; }
        p.chatAt = now();
        const msg = { pid: p.pid, name: p.name, text, spec: !me };
        if (r.game && !me) { say(r, { type: 'chat', m: msg }, r.specs); return; }     /* 對局中觀戰者另開頻道，免得報點 */
        r.chat.push(msg); if (r.chat.length > 40) r.chat.shift();
        say(r, { type: 'chat', m: msg });
        return;
      }
      case 'kick': {
        const t = byPid.get(m.pid);
        if (!host || !t || t.key === key || t.room !== r.id) return;
        r.banned.add(t.key); leave(t.key, 'kicked');
        return;
      }
      case 'invite': {
        if (!host) return;
        const role = m.role === 'spectator' ? 'spectator' : 'player';
        r.invites.forEach((i, t) => { if (i.role === role) r.invites.delete(t); });
        r.invites.set(crypto.randomBytes(12).toString('base64url'), { role, until: now() + C.INVITE_MS });
        push(r); return;
      }
      case 'revoke': if (host) { r.dead = r.dead || new Set(); r.invites.forEach((i, t) => r.dead.add(t)); r.invites.clear(); push(r); } return;
      case 'backroom': {   /* 對局中回到等待房：離開本局但保留座位與房間，不被踢出 */
        if (!me) return;
        if (r.game) { const slot = r.game.slot.get(key); if (slot != null) { Rules.removePlayer(r.game.state, slot); r.game.slot.delete(key); } }
        me.ready = false; push(r); return;
      }
    }
    if (r.game) return;                                              /* 以下都只能在等待時做 */
    switch (m.type) {
      case 'ready': if (me) { me.ready = m.on === true; push(r); } return;
      case 'team': {
        const s = host && Number.isInteger(m.seat) ? r.seats[m.seat] : me;       /* 自己換隊，或房主幫電腦換隊 */
        if (!s || s.kind === 'empty' || (s !== me && s.kind !== 'ai')) return;
        if (m.to != null && !isTeam(m.to)) return;
        s.team = m.to != null ? m.to : (s.team + 1) % Rules.TEAMS; push(r); return;
      }
      case 'sit': {
        const i = r.seats.findIndex(s => s.kind === 'empty');
        if (me) return;
        if (i < 0) { err(key, 'full'); return; }
        r.specs = r.specs.filter(k => k !== key); sit(r, p, i); if (isTeam(m.team)) r.seats[i].team = m.team; push(r); return;
      }
      case 'watch':
        if (!me || host) return;
        if (r.specs.length >= C.SPEC_CAP) { err(key, 'specfull'); return; }
        r.seats[seat] = { kind: 'empty' }; r.specs.push(key); push(r); return;
      case 'settings': {
        if (!host || !m.set || typeof m.set !== 'object') return;
        const st = r.settings, q = m.set;
        if (inList(q.time, Rules.TIME_LIMITS)) st.time = q.time;
        if (inList(q.map, Rules.MAPS)) st.map = q.map;
        if (typeof q.items === 'boolean') st.items = q.items;
        if (typeof q.private === 'boolean') st.private = q.private;
        if (inList(q.level, AI.LEVEL_ORDER)) { st.level = q.level; r.seats.forEach(s => { if (s.kind === 'ai') s.level = q.level; }); }
        push(r); return;
      }
      case 'addai': {
        const i = r.seats.findIndex(s => s.kind === 'empty');
        if (!host || i < 0) return;
        r.seats[i] = { kind: 'ai', name: '', look: freeLook(r, null, i), team: isTeam(m.team) ? m.team : thin(r), level: inList(m.level, AI.LEVEL_ORDER) ? m.level : (r.settings.level || 'normal'), ready: true };
        push(r); return;
      }
      case 'ailevel': case 'removeai': {
        const s = r.seats[m.seat];
        if (!host || !Number.isInteger(m.seat) || !s || s.kind !== 'ai') return;
        if (m.type === 'removeai') r.seats[m.seat] = { kind: 'empty' }; else s.level = inList(m.level, AI.LEVEL_ORDER) ? m.level : AI.LEVEL_ORDER[(AI.LEVEL_ORDER.indexOf(s.level) + 1) % 3];
        push(r); return;
      }
      case 'start': {
        if (!host) return;
        const b = startBlock(r);
        if (b) { err(key, b, b === 'notready' ? { n: waiting(r).length, names: waiting(r).join('、') } : undefined); return; }
        start(r); return;
      }
    }
  }

  function tick() {
    const t = now();
    for (const r of Array.from(rooms.values())) if (r.game) run(r, t);
    for (const p of Array.from(persons.values())) if (!p.on && t - p.off > C.GRACE_MS) { if (p.room) leave(p.key, 'timeout'); persons.delete(p.key); byPid.delete(p.pid); }
    closed.forEach((at, id) => { if (t - at > C.CLOSED_KEEP_MS) closed.delete(id); });
    if (dirty) { dirty = false; const list = listRooms(); persons.forEach(p => { if (inLobby(p)) emit(p.key, { type: 'rooms', rooms: list }); }); }
  }
  return { connect, disconnect, handle, tick, rooms, persons, limits: C };
}

module.exports = { createHub, cleanName, LOOKS };
