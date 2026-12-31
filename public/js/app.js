/* ===== app.js — 首頁、單人設定、說明、紀錄、設定與畫面切換 ===== */
(function (root) {
  'use strict';
  const U = root.UI, { h, T } = U, Store = root.Store, Art = root.Art, R = root.Rules, Game = root.Game;
  const App = root.App = { screen: '' };
  let badgeT = 0, look = null;

  App.show = (name, build) => {
    if (Game.on) Game.unmount();
    App.screen = name; document.body.dataset.screen = name;
    if (root.ServerOutage) root.ServerOutage.setScreen(name);
    document.getElementById('screen').replaceChildren(build());
    App.badge();
    if (root.Online) root.Online.setLobbyChat(Store.settings.lobbyChat);
  };
  App.bar = (key, back, title) => h('header.bar', {}, U.iconBtn('back', 'back', back), h('h1', {}, title || h('span', { t: key })));
  App.name = () => { if (!Store.profile.name) { Store.profile.name = Array.from(root.I18N.randomName()).slice(0, 10).join(''); Store.save('profile'); } return Store.profile.name; };
  App.lookButton = after => {
    const face = h('span.lk'), b = h('button.look-btn', { type: 'button', ta: 'home.look', on: U.click(() => App.pickLook(() => { paint(); if (after) after(); })) }, face);
    const paint = () => face.replaceChildren(Art.face(Store.profile.look, 0, 52)); paint();
    return b;
  };
  /** 選角色；team 是顯示的隊色 */
  App.pickLook = (done, team) => {
    team = team || 0;
    const box = h('div.looks', { role: 'radiogroup', ta: 'look.title' }, Art.LOOKS.map(l => h('button.look.t' + team, { type: 'button', role: 'radio', 'aria-checked': String(l === Store.profile.look), on: U.click(() => { Store.profile.look = l; Store.save('profile'); d.close(); done(); }) }, Art.face(l, team, 72, { happy: true }), h('span', { t: 'look.' + l }))));
    const d = U.dialog('look.title', h('div', {}, h('p.look-tip', { t: 'look.tip' }), box));
  };

  /* ---------- 首頁 ---------- */
  App.home = () => App.show('home', () => {
    App.setOnline(false);
    const hero = h('canvas.hero', { 'aria-hidden': 'true' });
    const lobbyUrl = hubUrl();
    /* 標題上的小隊：橘色那隻就是自己 */
    const crew = h('div.crew', { 'aria-hidden': 'true' }), others = ['frog', 'penguin', 'robot'];
    const team = () => crew.replaceChildren(...[2, 0, 1, 3].map(t => Art.face(t ? others[t - 1] === Store.profile.look ? 'cat' : others[t - 1] : Store.profile.look, t, 58))); team();
    const el = h('div.page.home', {}, hero,
      h('div.home-in', {}, crew, h('h1.logo', { t: 'title' }), h('p.tag', { t: 'tagline' }),
        h('div.home-main', {}, U.btn('home.solo', solo, 'main.big'), U.btn('home.online', () => root.Online.enter(), 'big.alt')),
        h('div.home-sub', {}, U.btn('home.look', () => App.pickLook(team), 'ghost'), U.btn('home.how', how, 'ghost'), U.btn('home.rec', records, 'ghost'), lobbyUrl ? h('a.btn.ghost', { href: lobbyUrl, t: 'home.lobby' }) : null)));
    requestAnimationFrame(() => paintHero(hero));
    return el;
  });
  /* 首頁背景：真的用遊戲的繪圖層塗出一塊畫布 */
  function paintHero(cv) {
    if (!cv.isConnected) return;
    const s = Game.localSession({ teams: [2, 2, 2, 2], level: 'hard', map: 'meadow', time: 60, items: false, name: '', look: Store.profile.look, seed: 20 });
    const brains = s.view.players.map((p, i) => root.AI.createBrain('hard', 40 + i)); s.view.count = 0.01;
    for (let i = 0; i < 330; i++) { const inp = {}; s.view.players.forEach((p, k) => { inp[k] = root.AI.think(brains[k], s.view, p, R.DT); }); R.step(s.view, inp, R.DT); }
    s.view.players.forEach(p => { p.rx = p.x; p.ry = p.y; p.vx = p.vy = 0; p.stun = p.frozen = p.bubble = p.immune = 0; });
    const c = { rx: 0, ry: 1 }, v = Object.assign({}, s.view, { players: [Object.assign({}, s.view.players[0], c, { gone: true })], items: [{ id: 1, k: 'bomb', x: -4, y: 3.4 }, { id: 2, k: 'dash', x: 4.6, y: -2 }] });
    const rd = root.Render.create(cv), go = () => { if (cv.isConnected) { rd.reset(); rd.draw(v, -1, 6, 1, 0.016, null); } else root.removeEventListener('resize', go); };
    go(); root.addEventListener('resize', go);
  }
  function hubUrl() {
    const ok = u => { try { if (!u || !/^(https?:\/\/|\.{0,2}\/)/i.test(u) || /^\/\//.test(u)) return null; const x = new URL(u, location.href); if (!/^https?:$/.test(x.protocol) || (x.origin === location.origin && x.pathname === location.pathname)) return null; x.searchParams.set('lang', root.I18N.lang); return x.href; } catch (e) { return null; } };
    let q = null, saved = null;
    try { q = ok(new URLSearchParams(location.search).get('lobby')); if (q) sessionStorage.setItem('paint-turf:hub', q); saved = sessionStorage.getItem('paint-turf:hub'); } catch (e) { /* 無痕 */ }
    const ref = /\/game-lobby\//.test(document.referrer) ? document.referrer : null;
    return q || ok(saved) || ok(ref) || ok(root.Config.hubUrl);
  }
  App.hubUrl = hubUrl;

  /* ---------- 單人 ---------- */
  /** 各隊人數：四個隊色各有加減鈕，不會按出無法開始的組合 */
  function teamPick(sizes, onChange) {
    const total = () => sizes.reduce((a, b) => a + b, 0), sum = h('span');
    const rows = sizes.map((_, t) => {
      const n = h('b.tp-n', { 'aria-live': 'polite' }), set = d => { sizes[t] += d; paint(); onChange(sizes.slice()); };
      const note = h('small', { t: t ? 'solo.out' : 'solo.yours' });
      const less = U.iconBtn('minus', 'solo.less', () => set(-1)), more = U.iconBtn('plus', 'solo.more', () => set(1));
      return { n, note, less, more, el: h('div.tp.t' + t, { role: 'group', ta: 'team.' + t }, Art.face(t ? Art.LOOKS[t * 2 % Art.LOOKS.length] : Store.profile.look, t, 40), h('span.tp-t', {}, h('b', { t: 'team.' + t }), note), h('span.tp-c', {}, less, n, more)) };
    });
    function paint() {
      const on = sizes.filter(Boolean).length;
      rows.forEach((r, t) => { r.n.textContent = sizes[t]; r.less.disabled = sizes[t] <= (t ? 0 : 1) || (sizes[t] === 1 && on <= 2); r.more.disabled = total() >= R.MAX_PLAYERS; r.el.classList.toggle('none', !sizes[t]); r.note.hidden = t > 0 && sizes[t] > 0; });
      U.setText(sum, 'solo.total', { n: total(), max: R.MAX_PLAYERS });
    }
    paint();
    return h('div.field.teams', {}, h('div.field-l', {}, h('span', { t: 'solo.size' }), sum), h('div.tps', {}, rows.map(r => r.el)));
  }
  /** 目前的角色與更換按鈕 */
  function hero(after) {
    const pic = h('span.hero-pic'), name = h('b'), paint = () => { pic.replaceChildren(Art.face(Store.profile.look, 0, 60, { happy: true })); U.setText(name, 'look.' + Store.profile.look); }; paint();
    return h('div.field.hero-row', {}, h('div.field-l', {}, h('span', { t: 'look.mine' })), h('div.hero-in', {}, pic, name, U.btn('home.look', () => App.pickLook(() => { paint(); after(); }), '')));
  }
  function solo() {
    const s = Store.solo, save = (k, v) => { s[k] = v; Store.save('solo'); };
    App.show('solo', () => h('div.page.solo', {}, App.bar('solo.title', App.home),
      h('div.form', {},
        hero(() => { const old = document.querySelector('.tp.t0 canvas'); if (old) old.replaceWith(Art.face(Store.profile.look, 0, 40)); }),
        teamPick(Game.teamSizes(s.teams), v => save('teams', v)),
        U.seg('solo.level', root.AI.LEVEL_ORDER.map(v => ({ v, t: 'lv.' + v })), s.level, v => save('level', v)),
        U.seg('solo.map', R.MAPS.map(v => ({ v, t: 'map.' + v, icon: root.Scene.thumb(v) })), s.map, v => save('map', v)),
        U.seg('solo.time', R.TIME_LIMITS.map(v => ({ v, t: 'sec', vars: { n: v } })), s.time, v => save('time', v)),
        U.toggle('solo.items', s.items, v => save('items', v))),
      h('div.foot', {}, U.btn('solo.start', play, 'main.big'))));
  }
  function play() {
    const s = Game.localSession(Object.assign({ name: App.name(), look: Store.profile.look }, Store.solo));
    App.show('game', () => { const box = h('div.game-host'); Game.mount(box, s, { again: play, home: App.home, leave: () => { if (Game.over) App.home(); else { Game.setPaused(true); const d = U.confirm('game.leave', 'pause.homeq', 'game.leave', App.home); watchClose(d); } } }); return box; });
    Game.firstCount();
    root.GameAnalytics.start({ mode: 'ai', difficulty: Store.solo.level, players: s.view.players.length, variant: Store.solo.map }, s.matchId);
  }
  function watchClose(d) { const c = d.close; const t = setInterval(() => { if (!d.el.isConnected) { clearInterval(t); if (Game.on && !Game.over) Game.setPaused(false); } }, 80); return c; }

  /* ---------- 說明、紀錄、設定 ---------- */
  function how() {
    const pic = [() => Art.face(Store.profile.look, 0, 76), () => Art.canvas(76, (c, s) => { c.translate(s / 2, s / 2); c.strokeStyle = Art.INK; c.lineWidth = 6; c.lineCap = 'round'; c.lineJoin = 'round'; for (let i = 0; i < 4; i++) { c.rotate(Math.PI / 2); c.beginPath(); c.moveTo(9, 0); c.lineTo(29, 0); c.moveTo(21, -8); c.lineTo(30, 0); c.lineTo(21, 8); c.stroke(); } }),
      () => h('span.use.ready.demo', {}, Art.itemIcon('bomb', 40)), () => Art.canvas(76, (c, s) => { c.fillStyle = Art.TEAM[0].main; c.beginPath(); c.arc(s / 2, s / 2, 30, 0.9, 5.4); c.lineTo(s / 2, s / 2); c.fill(); c.fillStyle = Art.TEAM[1].main; c.beginPath(); c.arc(s / 2, s / 2, 30, 5.4, 7.18); c.lineTo(s / 2, s / 2); c.fill(); })];
    U.dialog('home.how', h('ol.how', {}, [1, 2, 3, 4].map(i => h('li', {}, h('span.how-p', {}, pic[i - 1]()), h('div', {}, h('h3', { t: 'how.' + i + 't' }), h('p', { t: 'how.' + i }), i === 3 ? h('ul.how-i', {}, R.ITEMS.map(k => h('li', {}, Art.itemIcon(k, 34), h('span', {}, h('b', { t: 'iname.' + k }), ' ', h('span', { t: 'ieff.' + k }))))) : null)))));
  }
  const bucket = k => { const [m, l, t] = k.split('|'); return [h('span', { t: 'rec.' + m }), l === 'all' ? null : h('span', { t: 'lv.' + l }), h('span', { t: 'sec', v: { n: t } })]; };
  function records() {
    App.show('records', () => {
      const r = Store.records(), keys = Object.keys(r.stats).sort();
      const date = iso => new Intl.DateTimeFormat(root.I18N.lang, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
      return h('div.page.records', {}, App.bar('rec.title', App.home), h('p.hint', { t: 'rec.note' }),
        h('h2', { t: 'rec.ach' }), h('ul.achs', {}, Store.ACH.map(a => { const got = r.ach[a.id], n = Math.min(a.goal, a.value(r.total)); return h('li' + (got ? '.got' : ''), {}, h('span.star', { html: got ? Art.ICON.star : Art.ICON.lock }), h('div', {}, h('b', { t: 'ach.' + a.id }), h('small', { t: 'ach.' + a.id + '.d' })), h('span.ach-n', { text: got ? date(got).split(' ')[0].replace(/,$/, '') : n + '/' + a.goal })); })),
        h('h2', { t: 'rec.stats' }), keys.length ? h('ul.rows', {}, keys.map(k => h('li', {}, h('b.tags', {}, bucket(k)), h('span', { t: 'rec.line', v: { w: r.stats[k].wins, g: r.stats[k].games, b: r.stats[k].best } })))) : h('p.empty', { t: 'rec.none' }),
        keys.length ? h('h2', { t: 'rec.recent' }) : null, keys.length ? h('ul.rows', {}, r.recent.slice(0, 30).map(g => h('li', {}, h('b.oc.' + g.outcome, { t: 'rec.' + g.outcome }), h('span.tags', {}, bucket([g.mode, g.level || 'all', g.time].join('|'))), h('span', { text: Game.pct(g.share) }), h('span', { t: 'res.area', v: { n: g.area } }), h('time', { text: date(g.at) })))) : null);
    });
  }
  let setDlg = null;
  function settings() {
    if (setDlg) return;
    const s = Store.settings, was = Game.on && Game.session.kind === 'solo' && !Game.over && !Game.session.paused;
    if (was) Game.setPaused(true);
    const save = (k, v) => { s[k] = v; Store.save('settings'); App.apply(); };
    const f = { bgm: U.slider('set.bgm', s.bgm, v => save('bgm', v)), sfx: U.slider('set.sfx', s.sfx, v => save('sfx', v)), vibrate: U.toggle('set.vibrate', s.vibrate, v => save('vibrate', v)), reduce: U.toggle('set.reduce', s.reduce, v => save('reduce', v)), useLeft: U.toggle('set.useleft', s.useLeft, v => save('useLeft', v)), lobbyChat: U.toggle('set.chat', s.lobbyChat, v => save('lobbyChat', v)) };
    setDlg = U.dialog('set.title', h('div.form', {}, Object.values(f),
      h('div.row', {}, U.btn('set.reset', () => { Store.resetSettings(); for (const k in f) f[k].set(s[k]); App.apply(); U.toast('set.resetdone'); }, 'ghost'), U.btn('set.clear', () => U.confirm('set.clear', 'set.clearq', 'set.clear', () => { Store.clearRecords(); U.toast('set.cleared'); if (App.screen === 'records') records(); }), 'danger'))),
    { onClose() { setDlg = null; if (was && Game.on) Game.setPaused(false); } });
  }
  App.apply = () => { const s = Store.settings; root.Sound.volumes(s.sfx, s.bgm); document.body.classList.toggle('reduce', s.reduce); Game.applySettings(); if (root.Online) root.Online.setLobbyChat(s.lobbyChat); };

  /* ---------- 工具列與延遲徽章 ---------- */
  App.setOnline = on => { clearInterval(badgeT); badgeT = 0; if (on) badgeT = setInterval(App.badge, 1000); App.isOnline = on; App.badge(); };
  App.badge = () => {
    if (!look) return;
    look.hidden = !App.isOnline; if (look.hidden) return;
    const open = root.Net.status === 'open', ms = Math.round(root.Net.rtt), n = !open || !ms ? 0 : ms <= 70 ? 4 : ms <= 140 ? 3 : ms <= 250 ? 2 : 1;
    look.dataset.n = n; look.lastChild.textContent = open && ms ? ms + ' ms' : '…';
    look.setAttribute('aria-label', open && ms ? T('net.ms', { n: ms }) : T('net.' + (open ? 'connecting' : root.Net.status)));
  };

  function docText() { document.title = T('doc.title'); const d = document.querySelector('meta[name=description]'); if (d) d.content = T('doc.desc'); }
  function init() {
    look = h('span.lat', { role: 'img', hidden: true }, h('i'), h('i'), h('i'), h('i'), h('em'));
    document.getElementById('tools').append(look, U.langButton(), U.iconBtn('gear', 'settings', settings));
    root.I18N.onChange(() => { U.relabel(); docText(); App.badge(); Game.relabel(); root.Online.relabel(); if (App.screen === 'records') records(); if (App.screen === 'home') { const a = document.querySelector('a.btn[href]'); if (a) a.href = hubUrl(); } });
    docText();
    root.Online.init(App); App.apply();
    const q = new URLSearchParams(location.search);
    let resume = false; try { resume = sessionStorage.getItem('paint-turf:in') === '1'; } catch (e) { /* 無痕 */ }
    if (q.get('room') && q.get('invite')) root.Online.enter({ room: q.get('room').toUpperCase().slice(0, 8), token: q.get('invite').slice(0, 64), backend: q.get('backend') });
    else if (resume) root.Online.enter();                 /* 對局中重新整理：直接回到原房間 */
    else App.home();
    root.addEventListener('pagehide', () => { try { if (App.isOnline && root.Online.room) sessionStorage.setItem('paint-turf:in', '1'); else sessionStorage.removeItem('paint-turf:in'); } catch (e) { /* 無痕 */ } });
  }
  init();
})(typeof self !== 'undefined' ? self : this);
