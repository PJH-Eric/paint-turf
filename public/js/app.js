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
  App.pickLook = done => {
    const box = h('div.looks', { role: 'radiogroup', ta: 'look.title' }, Art.LOOKS.map(l => h('button.look', { type: 'button', role: 'radio', 'aria-checked': String(l === Store.profile.look), on: U.click(() => { Store.profile.look = l; Store.save('profile'); d.close(); done(); }) }, Art.face(l, 0, 72, { happy: true }), h('span', { t: 'look.' + l }))));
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
  /** 單人設定：左邊是座位卡（和線上房間一樣），右邊是角色與對局設定，底部是開始 */
  /** 目前的角色與更換按鈕 */
  function hero(after) {
    const pic = h('span.hero-pic'), name = h('b'), paint = () => { pic.replaceChildren(Art.face(Store.profile.look, 0, 60, { happy: true })); U.setText(name, 'look.' + Store.profile.look); }; paint();
    return h('div.field.hero-row', {}, h('div.field-l', {}, h('span', { t: 'look.mine' })), h('div.hero-in', {}, pic, h('span.hero-names', {}, name, h('small', {}, h('span', { t: 'nick' }), '：', h('span', { text: App.name() }))), U.btn('home.look', () => App.pickLook(() => { paint(); after(); }), '')));
  }
  function solo() {
    const s = Store.solo, save = (k, v) => { s[k] = v; Store.save('solo'); };
    const sizes = Game.teamSizes(s.teams), total = () => sizes.reduce((a, b) => a + b, 0);
    /* 每隻電腦各自的難度：ais 與座位卡一一對應（依隊伍順序），舊存檔沒有就用全體難度補齊 */
    const lvOk = v => root.AI.LEVEL_ORDER.includes(v) ? v : 'normal';
    let ais = Array.isArray(s.ais) ? s.ais.filter(a => a && a.team >= 0 && a.team < 4).map(a => ({ team: a.team, level: lvOk(a.level) })) : [];
    const syncAis = () => { const want = sizes.map((c, t) => t ? c : c - 1), have = [0,0,0,0]; ais.forEach(a => have[a.team]++);
      for (let t = 0; t < 4; t++) { while (have[t] > want[t]) { ais.splice(ais.map(a=>a.team).lastIndexOf(t), 1); have[t]--; } while (have[t] < want[t]) { ais.push({ team: t, level: lvOk(s.level) }); have[t]++; } }
      ais.sort((a, b) => a.team - b.team); s.ais = ais; };
    syncAis();
    const on = () => sizes.filter(Boolean).length;
    /* 與原本相同的限制：自己那隊至少 1 人、至少兩隊有人 */
    const canLess = t => sizes[t] > (t ? 0 : 1) && (sizes[t] > 1 || on() > 2);  /* 移除後至少還要兩隊有人 */
    const aiLook = (t, k) => Art.LOOKS[(t * 3 + k + 1) % Art.LOOKS.length];
    const ui = { seats: h('div.seats', { role: 'list' }), count: h('small') };
    const change = (t, d) => { sizes[t] += d; syncAis(); save('teams', sizes.slice()); save('ais', ais); paint(); };
    /* 幫電腦換隊：總人數不變，換完至少還要兩隊有人（自己那隊永遠有自己） */
    const canMove = (from, to) => to !== from && on() - (sizes[from] === 1 ? 1 : 0) + (sizes[to] ? 0 : 1) >= 2;
    const move = (ai, to) => { sizes[ai.team]--; sizes[to]++; ai.team = to; syncAis(); save('teams', sizes.slice()); save('ais', ais); paint(); };
    /** 點電腦的卡片：換隊或移除（與線上房間相同的操作） */
    function manageAi(ai, look) {
      const t = ai.team;
      const items = [0, 1, 2, 3].map(x => {
        const b = h('button.team-b.t' + x, { type: 'button', role: 'radio', 'aria-checked': String(x === t), disabled: x !== t && !canMove(t, x), on: U.click(() => { if (canMove(t, x)) { move(ai, x); d.close(); } }) }, h('span', { t: 'team.' + x }), h('i', { text: String(sizes[x]) }));
        return b;
      });
      const lv = U.seg('solo.level', root.AI.LEVEL_ORDER.map(v => ({ v, t: 'lv.' + v })), ai.level, v => { ai.level = v; save('ais', ais); paint(); });
      const foot = canLess(t) ? [U.btn('room.remove', () => { d.close(); ais.splice(ais.indexOf(ai), 1); sizes[t]--; syncAis(); save('teams', sizes.slice()); save('ais', ais); paint(); }, 'ghost')] : null;
      const d = U.dialog('room.aiset', h('div.stack', {},
        h('div.ai-pic.t' + t, {}, Art.face(look, t, 96, { happy: true })), lv,
        h('div.field', {}, h('div.field-l', { t: 'room.team' }), h('div.team-row', { role: 'radiogroup', ta: 'room.team' }, items))),
      { cls: 'small', foot });
    }
    function paint() {
      const n = total(), cards = [];
      /* 空位總數＝上限－現有人數，依序分配給已有人的隊伍、再給新隊伍，總格數不超過上限 */
      const empties = [0, 0, 0, 0], order = sizes.map((c, t) => t).sort((x, y) => (sizes[y] > 0) - (sizes[x] > 0) || x - y);
      for (let i = 0; i < R.MAX_PLAYERS - n; i++) empties[order[i % order.length]]++;
      sizes.forEach((c, t) => {
        if (t === 0) cards.push(h('div.seat.t0.me', { role: 'listitem' }, h('div.seat-b', { title: App.name() }, h('span.seat-pic', {}, Art.face(Store.profile.look, 0, 96, { happy: true }), h('i.crown', { 'aria-hidden': 'true', html: Art.ICON.star })), h('b', { text: App.name() }), h('small', { t: 'pl.you' }))));
        ais.filter(a => a.team === t).forEach((ai, k) => {
          const look = aiLook(t, k);
          const body = [h('span.seat-pic', {}, Art.face(look, t, 96), h('i.ai', { text: 'AI' }), h('i.more', { 'aria-hidden': 'true', html: Art.ICON.gear })), h('b', { t: 'look.' + look }), h('small', { t: 'lv.' + ai.level })];
          cards.push(h('div.seat.t' + t, { role: 'listitem' }, h('button.seat-b', { type: 'button', ta: 'room.aiset', on: U.click(() => manageAi(ai, look)) }, body)));
        });
        for (let k = 0; k < empties[t]; k++) cards.push(h('div.seat.none.t' + t, { role: 'listitem' }, h('button.seat-b', { type: 'button', ta: 'solo.more', on: U.click(() => change(t, 1)) }, h('span', { html: Art.ICON.plus }))));
      });
      ui.seats.replaceChildren(...cards);
      U.setText(ui.count, 'solo.total', { n, max: R.MAX_PLAYERS });
    }
    App.show('solo', () => {
      paint();
      return h('div.page.roompage.solo', {}, App.bar('solo.title', App.home),
        h('div.room-cols', {},
          h('section.r-seats', {}, h('h2', {}, h('span', { t: 'solo.size' }), ui.count), h('p.hint', { t: 'solo.aitip' }), ui.seats),
          h('section.r-side', {},
            h('div.box', {}, hero(paint)),
            h('div.box', {},
              U.seg('solo.level', root.AI.LEVEL_ORDER.map(v => ({ v, t: 'lv.' + v })), s.level, v => { save('level', v); ais.forEach(a => a.level = v); save('ais', ais); paint(); }),
              U.seg('solo.map', R.MAPS.map(v => ({ v, t: 'map.' + v, icon: root.Scene.thumb(v) })), s.map, v => save('map', v)),
              U.seg('solo.time', R.TIME_LIMITS.map(v => ({ v, t: 'sec', vars: { n: v } })), s.time, v => save('time', v)),
              U.toggle('solo.items', s.items, v => save('items', v))))),
        h('div.room-foot', {}, U.btn('solo.start', play, 'main')));
    });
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
