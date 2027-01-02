/* ===== online.js — 線上大廳、房間、邀請、聊天與線上對局 ===== */
(function (root) {
  'use strict';
  const { h, T } = root.UI, U = root.UI, Net = root.Net, Store = root.Store, Art = root.Art, R = root.Rules;
  let App, room = null, list = null, online = null, invite = null, sess = null, chatMsgs = [], unread = 0, lobbyChat = null, ui = {}, wired = false, askedInvite = false;
  const prof = () => ({ name: Store.profile.name, look: Store.profile.look });

  /* ---------- 進出線上模式 ---------- */
  function enter(inv) {
    if (inv) { invite = Object.assign({ state: 'wait' }, inv); askedInvite = false; }
    wire(); App.name();
    let resume = false; try { resume = sessionStorage.getItem('paint-turf:in') === '1'; } catch (e) { /* 無痕 */ }
    Net.open(prof(), inv ? inv.backend : resume ? Net.pinned : null);
    App.show('lobby', lobby);
    if (!lobbyChat) initLobbyChat();
    if (Net.status === 'open') onStatus('open');
  }
  function exit() {
    if (room) Net.send({ type: 'leave' });
    room = null; list = null; online = null; invite = null; sess = null; App.setOnline(false);
    if (Net.status !== 'idle') Net.close();
    App.home();
  }
  function onStatus(s) {
    if (s !== 'open') online = null;
    App.badge();
    if (lobbyChat) lobbyChat.setConnected(s === 'open');
    if (s !== 'open' && invite && invite.state === 'wait') askedInvite = false;   /* 斷線重連後要重問邀請，免得永遠卡在等待 */
    if (s === 'open' && invite && !askedInvite) { askedInvite = true; Net.send({ type: 'inviteInfo', room: invite.room, token: invite.token }); }
    if (App.screen === 'lobby') paintLobby();
    if (App.screen === 'game' && sess && ui.netbar) ui.netbar.hidden = s === 'open';
    if (App.screen === 'room' && ui.net) ui.net.hidden = s === 'open';
  }

  function wire() {
    if (wired) return; wired = true;
    Net.watch(onStatus);
    Net.on('welcome', m => {
      if (m.room) { room = m.room; chatMsgs = []; if (!room.playing) { sess = null; showRoom(); } }
      else { const had = room; room = null; sess = null; if (App.screen === 'room' || App.screen === 'game') { App.show('lobby', lobby); if (had) U.toast('left.timeout'); } }
    });
    Net.on('rooms', m => { list = m.rooms; if (App.screen === 'lobby') paintLobby(); });
    Net.on('online', m => { online = m.n; if (App.screen === 'lobby') paintLobby(); });
    Net.on('joined', m => { if (asked) root.GameAnalytics.roomAccepted(asked.type === 'create' || m.note === 'opened' ? 'create' : 'join', null, asked.token ? 'invite_link' : 'lobby'); asked = null; invite = null; clearUrl(); chatMsgs = []; unread = 0; if (m.note) U.toast('note.' + m.note); });
    Net.on('joinFailed', m => { asked = null; if (invite) invite.state = m.code; U.toast('fail.' + m.code); if (App.screen === 'lobby') paintLobby(); });
    Net.on('inviteInfo', m => { if (!invite) return; Object.assign(invite, m, { state: m.ok ? 'ok' : m.code }); if (App.screen === 'lobby') paintLobby(); });
    Net.on('room', m => { room = m.room; if (App.screen === 'lobby' || (App.screen === 'game' && !sess)) showRoom(); else if (App.screen === 'room') paintRoom(); });
    Net.on('left', m => { root.GameAnalytics.roomLeft(); room = null; sess = null; U.closeAll(); App.show('lobby', lobby); if (m.why !== 'leave') U.toast('left.' + m.why); });
    Net.on('err', m => U.toast('err.' + m.code, m.args));
    Net.on('idle', m => U.toast('idle', { n: m.sec }));
    Net.on('chatlog', m => { chatMsgs = m.msgs.slice(); paintChat(); });
    Net.on('chat', m => { chatMsgs.push(m.m); if (chatMsgs.length > 60) chatMsgs.shift(); if (!m.m.sys && App.screen === 'game' && root.Game.on && document.querySelector('.side[hidden]')) { unread++; dot(); } paintChat(true); });
    Net.on('replaced', () => { room = null; sess = null; U.closeAll(); App.home(); U.toast('left.replaced'); });
    Net.on('start', m => startGame(m));
    Net.on('snap', m => { if (!sess) return; R.applySnapshot(sess.view, m.s); sess.age = 0; if (m.e) sess.ev.push(...m.e); if (sess.fresh) { sess.fresh = false; for (const p of sess.view.players) { p.rx = p.x; p.ry = p.y; } root.Game.firstCount(); } });
    Net.on('result', m => { if (sess && sess.matchId === m.id) root.Game.finish(m.result); });
    Net.on('lobbychat', m => { if (!lobbyChat) return; if (m.op === 'history') lobbyChat.history(m.history, m.online); else if (m.op === 'msg') lobbyChat.add(m.msg); else if (m.op === 'online') lobbyChat.online(m.online); else if (m.op === 'error') lobbyChat.error(m.code); });
  }
  function initLobbyChat() {
    lobbyChat = root.LobbyChat.create({
      game: 'paint-turf', mount: '#app', active: () => App.screen === 'lobby', getName: () => Store.profile.name,
      setName: n => { Store.profile.name = Array.from(n).slice(0, 10).join(''); Store.save('profile'); Net.profile(prof()); Net.send(Object.assign({ type: 'profile' }, prof())); if (ui.name) ui.name.value = Store.profile.name; },
      join: name => Net.send({ type: 'lobbychat', op: 'join', name }), leave: () => Net.send({ type: 'lobbychat', op: 'leave' }), send: (text, name) => Net.send({ type: 'lobbychat', op: 'send', text, name }),
      joinRoom: code => join(code, 'player')
    });
    lobbyChat.setEnabled(Store.settings.lobbyChat); lobbyChat.setConnected(Net.status === 'open');
  }

  /* ---------- 大廳 ---------- */
  function saveName() {
    const n = Array.from(ui.name.value.replace(/[<>&"'`\\]/g, '').replace(/\s+/g, ' ').trim()).slice(0, 10).join('');
    if (!n) { U.toast('fail.name'); ui.name.value = Store.profile.name; ui.name.focus(); return false; }
    ui.name.value = n;
    if (n !== Store.profile.name) { Store.profile.name = n; Store.save('profile'); }
    Net.profile(prof()); return true;
  }
  let asked = null;                      /* 最近一次送出的進房動作，只用來分辨統計事件 */
  const act = m => { if (!saveName()) return; asked = m; if (!Net.send(Object.assign({}, m, prof(), { roomName: T('room.of', { name: Store.profile.name }) }))) { asked = null; U.toast('err.offline'); } };
  const join = (id, as, token) => act({ type: 'join', room: id, as, token });

  function lobby() {
    App.setOnline(true);
    ui = {};
    ui.name = h('input.input', { type: 'text', maxlength: 10, ta: 'nick', value: Store.profile.name, autocomplete: 'off', enterkeyhint: 'done', on: { change: () => { if (saveName()) Net.send(Object.assign({ type: 'profile' }, prof())); } } });
    ui.stat = h('p.net', { role: 'status' }); ui.spare = h('p.net.warn.spare', { t: 'net.backup', role: 'status', hidden: true }); ui.inv = h('div'); ui.list = h('div.rooms', { role: 'list' });
    ui.go = [U.btn('lobby.quick', () => act({ type: 'quick' }), 'main'), U.btn('lobby.create', () => act({ type: 'create' }), ''), U.btn('lobby.private', () => act({ type: 'create', private: true }), 'ghost')];
    const el = h('div.page.lobby', {}, App.bar('lobby.title', exit), ui.inv,
      h('div.lobby-top', {}, h('div.me-row', {}, h('span.fld', { t: 'nick' }), ui.name, App.lookButton(() => Net.send(Object.assign({ type: 'profile' }, prof())))), h('div.row', {}, ui.go)),
      h('div.list-h', {}, h('h2', { t: 'lobby.rooms' }), ui.stat), ui.spare, ui.list);
    setTimeout(paintLobby);
    return el;
  }
  function paintLobby() {
    if (!ui.list || !ui.stat) return;
    const s = Net.status, ok = s === 'open';
    if (ok && online != null) U.setText(ui.stat, 'lobby.online', { n: online }); else U.setText(ui.stat, 'net.' + (ok ? 'open' : s));
    ui.go.forEach(b => { b.disabled = !ok; });
    ui.spare.hidden = !(ok && Net.backend === 'cloudflare');
    if (invite) {
      const st = invite.state, good = st === 'ok';
      ui.inv.replaceChildren(h('section.invite', { role: 'region', ta: 'inv.title' }, h('b', { t: good ? 'inv.to' : st === 'wait' ? 'inv.wait' : 'fail.' + st, v: { room: invite.room, name: invite.name || '' } }), good ? h('p', { t: invite.watch ? 'inv.watch' : 'inv.play' }) : null,
        h('div.row', {}, good ? U.btn('inv.go', () => join(invite.room, null, invite.token), 'main') : null, U.btn('inv.no', () => { invite = null; clearUrl(); paintLobby(); }, 'ghost'))));
    } else ui.inv.replaceChildren();
    if (!ok || !list) { ui.list.replaceChildren(h('p.empty', { t: ok ? 'lobby.loading' : s === 'unset' ? 'lobby.unset' : 'lobby.wait' })); return; }
    if (!list.length) { ui.list.replaceChildren(h('div.empty', {}, Art.face('ears', 1, 84), h('p', { t: 'lobby.none' }))); return; }
    ui.list.replaceChildren(...list.map(r => {
      const open = !r.playing && r.n < r.max;
      return h('div.room', { role: 'listitem' }, h('div.room-t', {}, h('b', { text: r.name }), h('small', {}, h('span', { t: r.playing ? 'room.playing' : 'room.waiting' }), h('span', { t: 'room.n', v: { n: r.n, max: r.max } }), h('span', { t: 'sec', v: { n: r.time } }), h('span', { t: 'map.' + r.map }), r.teams > 2 ? h('span', { t: 'room.teams', v: { n: r.teams } }) : null, r.ai ? h('span', { t: 'room.ai', v: { n: r.ai } }) : null)),
        open ? U.btn('room.join', () => join(r.id, 'player'), 'main') : null, U.btn('room.watch', () => join(r.id, 'spectator'), 'ghost'));
    }));
  }
  function clearUrl() { try { const u = new URL(location.href); if (u.searchParams.has('room')) { u.searchParams.delete('room'); u.searchParams.delete('invite'); u.searchParams.delete('backend'); history.replaceState(history.state, '', u); } } catch (e) { /* 忽略 */ } }

  /* ---------- 房間 ---------- */
  function showRoom() { sess = null; U.closeAll(); App.show('room', roomPage); }
  function roomPage() {
    App.setOnline(true);
    ui = { seats: h('div.seats', { role: 'list' }), set: h('div.set'), foot: h('div.room-foot'), specs: h('p.specs'), inv: h('div.row'), count: h('small'), looks: h('div.cast', { role: 'radiogroup', ta: 'look.title' }), lookName: h('span'), teams: teamRow(t => Net.send(room.you.seat < 0 ? { type: 'sit', team: t } : { type: 'team', to: t })), name: null, net: h('p.net.warn', { t: 'net.retrying', role: 'status', hidden: Net.status === 'open' }) };
    const st = room.settings, send = o => Net.send({ type: 'settings', set: o });
    ui.fields = {
      level: U.seg('solo.level', root.AI.LEVEL_ORDER.map(v => ({ v, t: 'lv.' + v })), st.level || 'normal', v => send({ level: v })),
      map: U.seg('solo.map', R.MAPS.map(v => ({ v, t: 'map.' + v, icon: root.Scene.thumb(v) })), st.map, v => send({ map: v })),
      time: U.seg('solo.time', R.TIME_LIMITS.map(v => ({ v, t: 'sec', vars: { n: v } })), st.time, v => send({ time: v })),
      items: U.toggle('solo.items', st.items, v => send({ items: v })), private: U.toggle('set.private', st.private, v => send({ private: v }))
    };
    ui.set.append(...Object.values(ui.fields));
    ui.title = h('span', { text: room.name });
    const el = h('div.page.roompage', {}, App.bar(null, () => Net.send({ type: 'leave' }) || exit(), ui.title), ui.net,
      h('div.room-cols', {},
        h('section.r-seats', {}, h('h2', {}, h('span', { t: 'room.code' }), h('b.code', { text: room.id }), ui.count), ui.seats, ui.specs, ui.inv),
        h('section.r-side', {}, h('div.box', {}, h('h2', {}, h('span', { t: 'look.mine' }), ui.lookName), ui.looks), h('div.box', {}, h('h2', { t: 'room.team' }), ui.teams.el), h('div.box', {}, h('h2', { t: 'room.settings' }), ui.set), ui.foot),
        h('section.r-chat', {}, h('h2', { t: 'chat.title' }), chatBox())));
    paintRoom();
    return el;
  }
  /** 四個隊色按鈕，打勾的是目前的隊伍 */
  function teamRow(pick) {
    const items = [0, 1, 2, 3].map(t => { const n = h('i'), b = h('button.team-b.t' + t, { type: 'button', role: 'radio', on: U.click(() => pick(t)) }, h('span', { t: 'team.' + t }), n); return { b, n }; });
    return { el: h('div.team-row', { role: 'radiogroup', ta: 'room.team' }, items.map(x => x.b)), set(now, off) { items.forEach((x, t) => { x.b.setAttribute('aria-checked', String(t === now)); x.b.disabled = !!off && t !== now; x.n.textContent = room.seats.filter(s => s.kind !== 'empty' && s.team === t).length; }); } };
  }
  /** 房主點電腦的卡片：調難度、換隊、移除 */
  function manageAi(i) {
    const s = room.seats[i], row = teamRow(t => Net.send({ type: 'team', seat: i, to: t }));
    const lv = U.seg('solo.level', root.AI.LEVEL_ORDER.map(v => ({ v, t: 'lv.' + v })), s.level, v => Net.send({ type: 'ailevel', seat: i, level: v }));
    const pic = h('div.ai-pic'), out = U.btn('room.remove', () => { d.close(); Net.send({ type: 'removeai', seat: i }); }, 'ghost');
    const paint = () => { const q = room && room.seats[i]; if (!q || q.kind !== 'ai' || room.playing) { d.close(); return; } pic.className = 'ai-pic t' + q.team; pic.replaceChildren(Art.face(q.look, q.team, 96, { happy: true })); lv.set(q.level); row.set(q.team); };
    const d = U.dialog('room.aiset', h('div.stack', {}, pic, lv, h('div.field', {}, h('div.field-l', { t: 'room.team' }), row.el)), { cls: 'small', foot: [out], onClose() { ui.manage = null; } });
    ui.manage = paint; paint();
  }
  function paintRoom() {
    if (!room || !ui.seats) return;
    const me = room.you, host = me.host, my = room.seats[me.seat];
    const f = ui.fields, st = room.settings;
     if (f.level) f.level.set(st.level || 'normal'); f.map.set(st.map); f.time.set(st.time); f.items.set(st.items); f.private.set(st.private);
    Object.values(f).forEach(x => x.disable(!host));
    const focus = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.f : null;
    /* 同造型的電腦加上編號，才分得出是哪一隻 */
    const nameOf = (s, i) => s.name || T('look.' + s.look) + (k => (k ? ' ' + (k + 1) : ''))(room.seats.slice(0, i).filter(o => o.kind === 'ai' && !o.name && o.look === s.look).length);
    const card = (s, i) => {
      const mine = i === me.seat, idle = !room.playing;
      if (s.kind === 'empty') {
        /* 空位：房主點了加電腦，觀戰者點了坐下 */
        const act = !idle ? null : host ? ['room.addai', { type: 'addai', level: room.settings.level || 'normal' }] : me.seat < 0 ? ['room.sit', { type: 'sit' }] : null;
        return h('div.seat.none', { role: 'listitem' }, act ? h('button.seat-b', { type: 'button', ta: act[0], 'data-f': 'e' + i, html: Art.ICON.plus, on: U.click(() => Net.send(act[1])) }) : h('div.seat-b'));
      }
      const name = nameOf(s, i), ai = s.kind === 'ai', state = ai ? 'lv.' + s.level : !s.on ? 'pl.dc' : i === room.host ? 'pl.host' : s.ready ? 'pl.ready' : 'pl.wait';
      const fn = !idle || !host || mine ? null : ai ? () => manageAi(i) : () => U.confirm('room.kick', 'room.kickq', 'room.kick', () => Net.send({ type: 'kick', pid: s.pid }), { name: s.name });
      const body = [h('span.seat-pic', {}, Art.face(s.look, s.team, 96, { happy: mine }), i === room.host ? h('i.crown', { 'aria-hidden': 'true', html: Art.ICON.star }) : ai ? h('i.ai', { text: 'AI' }) : null, fn ? h('i.more', { 'aria-hidden': 'true', html: ai ? Art.ICON.gear : Art.ICON.close }) : null), h('b', { text: name }), h('small.' + state.replace('.', '-'), { t: state })];
      return h('div.seat.t' + s.team + (mine ? '.me' : ''), { role: 'listitem' }, fn ? h('button.seat-b', { type: 'button', 'data-f': 'c' + i, title: name, on: U.click(fn) }, body) : h('div.seat-b', { title: name }, body));
    };
    /* 同一隊排在一起，空位在最後 */
    const order = room.seats.map((s, i) => [s, i]).sort((a, b) => (a[0].kind === 'empty') - (b[0].kind === 'empty') || a[0].team - b[0].team || a[1] - b[1]), n = room.seats.filter(s => s.kind !== 'empty').length;
    ui.seats.replaceChildren(...order.map(([s, i]) => card(s, i)));
    U.setText(ui.count, 'room.n', { n, max: room.seats.length });
    ui.teams.set(my ? my.team : -1, room.playing || (!my && n === room.seats.length));
    const look = my ? my.look : Store.profile.look, key = look + (my ? my.team : 0) + room.playing;
    if (ui.lookKey !== key) {
      ui.lookKey = key; U.setText(ui.lookName, 'look.' + look);
      ui.looks.replaceChildren(...Art.LOOKS.map(l => h('button.cast-b.t' + (my ? my.team : 0), { type: 'button', role: 'radio', ta: 'look.' + l, 'aria-checked': String(l === look), disabled: room.playing, 'data-f': 'l' + l, on: U.click(() => { Store.profile.look = l; Store.save('profile'); Net.profile(prof()); Net.send(Object.assign({ type: 'profile' }, prof())); if (room.you.seat < 0) paintRoom(); }) }, Art.face(l, my ? my.team : 0, 48))));
    }
    if (ui.manage) ui.manage();
    U.setText(ui.specs, 'room.specs', { n: room.specs.length, names: room.specs.map(s => s.name).join('、') });
    const iv = room.invites || {};
    ui.inv.replaceChildren(...(host ? [U.btn('inv.player', () => share('player'), 'mini', { 'data-f': 'ip' }), U.btn('inv.spec', () => share('spectator'), 'mini', { 'data-f': 'is' }), iv.player || iv.spectator ? U.btn('inv.revoke', () => { Net.send({ type: 'revoke' }); U.toast('inv.revoked'); }, 'mini.ghost', { 'data-f': 'ir' }) : null].filter(Boolean) : []));
    if (host && ui.want && iv[ui.want]) { const w = ui.want; ui.want = null; showInvite(w, iv[w]); }
    const b = [], wait = room.waiting || room.seats.filter((s, i) => s.kind === 'human' && i !== room.host && (!s.ready || !s.on)).map(s => s.name), waitVars = { n: wait.length, names: wait.join('、') };
    if (host) b.push(U.btn('room.start', () => Net.send({ type: 'start' }), 'main', { disabled: !!room.block, 'data-f': 'go' }), room.block ? h('p.why', { t: 'why.' + room.block, v: waitVars }) : null, room.block && room.block !== 'notready' && wait.length ? h('p.why', { t: 'why.notready', v: waitVars }) : null);
    else if (my) b.push(U.btn(my.ready ? 'room.unready' : 'room.ready', () => Net.send({ type: 'ready', on: !my.ready }), my.ready ? '' : 'main', { 'data-f': 'go' }), U.btn('room.towatch', () => Net.send({ type: 'watch' }), 'ghost', { 'data-f': 'tw' }), h('p.why', { t: my.ready && wait.length ? 'why.notready' : 'why.host', v: waitVars }));
    else b.push(h('p.why', { t: room.playing ? 'why.playing' : wait.length ? 'why.notready' : 'why.host', v: waitVars }));
    ui.foot.replaceChildren(...b.filter(Boolean));
    if (focus) { const n = document.querySelector('[data-f="' + focus + '"]'); if (n) n.focus({ preventScroll: true }); }
  }
  function share(role) { const t = (room.invites || {})[role]; if (t) showInvite(role, t); else { ui.want = role; Net.send({ type: 'invite', role }); } }
  function showInvite(role, token) {
    const u = new URL(location.href); u.search = ''; u.hash = '';
    const cur = new URLSearchParams(location.search); if (cur.get('server')) u.searchParams.set('server', cur.get('server'));
    u.searchParams.set('room', room.id); u.searchParams.set('invite', token); u.searchParams.set('lang', root.I18N.lang);
    if (root.Config.standbyUrl) u.searchParams.set('backend', Net.backend);
    if (cur.get('standby')) u.searchParams.set('standby', cur.get('standby'));
    const box = h('input.input.link', { type: 'text', readonly: true, value: u.href, ta: 'inv.link' });
    const copy = () => { const done = () => U.toast('inv.copied'), old = () => { box.focus(); box.select(); try { document.execCommand('copy') ? done() : U.toast('inv.manual'); } catch (e) { U.toast('inv.manual'); } }; if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(u.href).then(done, old); else old(); };
    U.dialog(role === 'player' ? 'inv.player' : 'inv.spec', h('div.stack', {}, h('p', { t: 'inv.tip' }), box), { cls: 'small', foot: [U.btn('inv.copy', copy, 'main'), navigator.share ? U.btn('inv.share', () => navigator.share({ title: T('title'), url: u.href }).catch(() => {}), '') : null].filter(Boolean) });
  }

  /* ---------- 房間聊天 ---------- */
  function chatBox() {
    const log = h('div.chat-log', { role: 'log', 'aria-live': 'polite', tabindex: 0 }), inp = h('input.input', { type: 'text', maxlength: 60, tp: 'chat.ph', ta: 'chat.ph', autocomplete: 'off', enterkeyhint: 'send' });
    const send = text => { text = text.trim(); if (!text) return; if (Net.send({ type: 'chat', text })) inp.value = ''; else U.toast('err.offline'); };
    const form = h('form.chat-f', { on: { submit: e => { e.preventDefault(); send(inp.value); } } }, inp, h('button.icon-btn', { type: 'submit', ta: 'chat.send', html: Art.ICON.send }));
    const el = h('div.chat', {}, log, h('div.quick', {}, [1, 2, 3, 4].map(i => h('button.chip', { type: 'button', t: 'say.' + i, on: U.click(() => send(T('say.' + i))) }))), form);
    ui.logs = [log]; setTimeout(paintChat);
    return el;
  }
  function paintChat() {
    const log = ui.logs && ui.logs[0]; if (!log) return;
    const end = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
    log.replaceChildren(...(chatMsgs.length ? chatMsgs.map(m => (m.sys ? h('p.sys', { t: 'sys.' + m.sys, v: { name: m.name } }) : h('p', {}, h('b', { text: m.name }), m.spec ? h('i', { t: 'chat.spec' }) : null, ' ', h('span', { text: m.text })))) : [h('p.sys', { t: 'chat.none' })]));
    if (end) log.scrollTop = log.scrollHeight;
  }
  function dot() { const b = document.querySelector('.panel-btn'); if (b) b.dataset.n = unread || ''; }

  /* ---------- 線上對局 ---------- */
  function startGame(m) {
    U.closeAll();
    const view = R.viewFrom(m.info);
    let last = '', at = 0;
    const s = sess = {
      kind: 'online', view, me: m.slot, matchId: m.id, age: 0, ev: [], fresh: true, get lead() { return Math.min(0.2, Net.rtt / 1000); },
      offline: slot => { if (!room) return false; const seat = room.seats[m.seats[slot]]; return !!(seat && seat.kind === 'human' && !seat.on); },
      send(i) { const t = performance.now(), k = i.x + ',' + i.y; if (i.use || (k !== last && t - at > 45)) { last = k; at = t; Net.send({ type: 'input', x: i.x, y: i.y, use: !!i.use }); } },
      update(dt) { s.age = Math.min(0.3, s.age + dt); const e = s.ev; s.ev = []; return e; }
    };
    root.GameAnalytics.start({ mode: 'online', players: view.players.length, variant: m.info.map, spectator: m.slot < 0 }, m.id);
    unread = 0;
    App.show('game', () => {
      ui = {}; const box = h('div.game-host'), chat = chatBox();
      ui.netbar = h('p.netbar', { role: 'status', t: 'net.retrying', hidden: Net.status === 'open' });
      root.Game.mount(box, s, {
        chat, onPanel() { unread = 0; dot(); paintChat(); },
        leave() {
          if (root.Game.over) { showRoom(); return; }
          if (s.me < 0) { U.confirm('game.leave', 'game.leaveSpec', 'game.leave', () => { if (!Net.send({ type: 'leave' })) exit(); }); return; }
          const d = U.dialog('game.leave', h('div.stack', {},
            h('p', { t: 'game.backroomq' }),
            U.btn('res.room', () => { d.close(); Net.send({ type: 'backroom' }); showRoom(); }, 'main'),
            U.btn('game.leaveroom', () => { d.close(); if (!Net.send({ type: 'leave' })) exit(); }, 'ghost')));
        },
        again: s.me < 0 ? null : () => { const host = room && room.you.host; showRoom(); Net.send(host ? { type: 'start' } : { type: 'ready', on: true }); },
        waitKey: 'why.host', room: () => { if (room) showRoom(); }, home: exit
      });
      box.append(ui.netbar);
      return box;
    });
  }

  root.Online = { init(a) { App = a; }, enter, exit, setLobbyChat(on) { if (lobbyChat) lobbyChat.setEnabled(on); }, relabel() { if (lobbyChat) { lobbyChat.relabel(); lobbyChat.refresh(); } if (App.screen === 'lobby') paintLobby(); if (App.screen === 'room') paintRoom(); }, get room() { return room; } };
})(typeof self !== 'undefined' ? self : this);
