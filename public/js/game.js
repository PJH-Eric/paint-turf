/* ===== game.js — 對局畫面：單機與線上共用同一套 HUD、操作、倒數、戰況看板與結算 =====
 * session 介面：{ kind, view, me, matchId, send({x,y,use}), update(dt) → events[], age, lead, paused }
 */
(function (root) {
  'use strict';
  const ZOOM = [0.5, 1.6];
  const R = root.Rules, Art = root.Art, U = root.UI, S = root.Sound, Store = root.Store;
  const { h, T } = U;
  const doc = root.document;

  /* ---------- 單機：在瀏覽器裡跑同一份規則 ---------- */
  function localSession(o) {
    const seed = o.seed == null ? (Math.random() * 4294967296) >>> 0 : o.seed;
    const n = o.size * 2, looks = Art.LOOKS.filter(l => l !== o.look);
    const players = Array.from({ length: n }, (_, i) => ({
      slot: i, team: i % 2, kind: i ? 'ai' : 'human', level: i ? o.level : null,
      name: i ? '' : o.name, look: i ? looks[(i - 1 + seed) % looks.length] : o.look
    }));
    const used = new Set([o.look]);
    players.forEach((p, i) => { if (!i) return; let k = Art.LOOKS.indexOf(p.look); while (used.has(Art.LOOKS[k])) k = (k + 1) % Art.LOOKS.length; p.look = Art.LOOKS[k]; used.add(p.look); });
    const view = R.createGame({ seed, players, map: o.map, timeLimit: o.time, items: o.items });
    if (root.PT_FAST) { view.count = 0.4; if (root.PT_FAST > 1) view.timeLeft = root.PT_FAST; }     /* 只給自動化巡檢縮短等待 */
    const brains = players.map((p, i) => (i ? root.AI.createBrain(o.level, seed + i * 101) : null));
    const input = { x: 0, y: 0, use: false };
    const s = {
      kind: 'solo', view, me: 0, setup: o, lead: 0, age: 0, paused: false, at: Date.now(),
      matchId: 's' + Date.now().toString(36) + seed.toString(36),
      send(i) { input.x = i.x; input.y = i.y; if (i.use) input.use = true; },
      update(dt) {
        if (s.paused) return [];
        s.age += Math.min(dt, 0.2);
        const ev = [];
        while (s.age >= R.DT) {
          s.age -= R.DT;
          const inp = { 0: input };
          for (let i = 1; i < n; i++) inp[i] = root.AI.think(brains[i], view, view.players[i], R.DT);
          R.step(view, inp, R.DT); ev.push(...view.events);
        }
        return ev;
      }
    };
    return s;
  }

  /* ---------- 畫面 ---------- */
  let G = null;
  const nameOf = p => p.name || T('look.' + p.look);

  function mount(screen, session, hooks) {
    unmount();
    const view = session.view;
    const cv = h('canvas.scene', { ta: 'game.scene', role: 'img' });
    const el = {};
    el.bar = h('div.score', { role: 'group' },
      h('span.sc.sc0', {}, el.p0 = h('b'), h('small', { t: 'team.0' })),
      h('span.clock', {}, el.time = h('b', { role: 'timer' })),
      h('span.sc.sc1', {}, h('small', { t: 'team.1' }), el.p1 = h('b')),
      h('span.meter', { 'aria-hidden': 'true' }, el.meter = h('i')));
    el.map = h('canvas.minimap', { ta: 'game.map', role: 'img' });
    el.zoom = h('div.zoom', {}, el.zin = U.iconBtn('plus', 'game.zoomin', () => zoom(1)), el.zout = U.iconBtn('minus', 'game.zoomout', () => zoom(-1)));
    el.leave = U.iconBtn('back', 'game.leave', () => hooks.leave());
    el.pause = session.kind === 'solo' ? U.iconBtn('pause', 'game.pause', () => pause()) : null;
    el.panelBtn = U.iconBtn('panel', 'game.info', () => panel(!G.open), 'panel-btn');
    el.count = h('div.count', { 'aria-live': 'assertive' });
    el.use = h('button.use', { type: 'button', ta: 'game.use' }, el.useIcon = h('span.use-i'), h('kbd', { text: 'Space' }));
    el.tip = h('div.use-tip', { role: 'status', hidden: true });
    el.status = h('p.status', { role: 'status' });
    el.board = h('div.board', { role: 'list' });
    el.goal = h('p.goal', { t: 'game.goal' });
    el.side = h('aside.side' + (hooks.chat ? '' : '.short'), { ta: 'game.info' }, h('div.side-scroll', {}, el.status, el.goal, el.board, el.feed = h('p.feed')), hooks.chat || null);
    const spec = session.me < 0;
    screen.replaceChildren(h('div.game' + (spec ? '.spec' : ''), {}, cv,
      h('div.hud-tl', {}, el.leave, el.pause, el.panelBtn), el.bar, el.map, el.zoom, el.side, el.count,
      spec ? h('div.watching', { t: 'game.watching' }) : null, spec ? null : el.tip, spec ? null : el.use));

    G = {
      session, hooks, el, cv, view, render: root.Render.create(cv), radar: root.Render.radar(el.map), raf: 0, last: 0, time: 0, mapT: 0, hudT: 0, over: false, shown: {}, keys: {}, drag: null,
      follow: spec ? 0 : session.me, inp: { x: 0, y: 0 }, open: false, lastSent: '', cards: [], result: null
    };
    for (const p of view.players) { p.rx = p.x; p.ry = p.y; }
    G.render.opts.reduce = reduce();
    el.use.classList.toggle('left', Store.settings.useLeft);
    zoom(0);
    buildBoard();
    panel(root.innerWidth >= 1000 || (spec && root.innerHeight > 560));
    bind();
    S.bgm(true);
    G.raf = requestAnimationFrame(frame);
  }
  const reduce = () => Store.settings.reduce || (root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);

  function unmount() {
    if (!G) return;
    cancelAnimationFrame(G.raf); G.off.forEach(f => f());
    if (G.dlg) { const d = G.dlg; G.dlg = null; d.close('leave'); }
    S.bgm(false); G = null;
  }

  function panel(on) { G.open = on; G.el.side.hidden = !on; G.el.panelBtn.setAttribute('aria-expanded', on); G.el.side.parentNode.classList.toggle('with-side', on); if (on && G.hooks.onPanel) G.hooks.onPanel(); }

  function buildBoard() {
    G.cards = G.view.players.map(p => {
      const c = { rk: h('span.cd-r'), at: p.slot, nm: h('b', { text: nameOf(p) }), a: h('span.cd-a'), s: h('small'), it: h('span.cd-i') };
      const inner = [c.rk, Art.face(p.look, p.team, 36), h('span.cd-t', {}, c.nm, c.s), c.it, c.a];
      c.el = G.session.me < 0
        ? h('button.card.t' + p.team, { type: 'button', role: 'listitem', on: U.click(() => { G.follow = p.slot; }) }, inner)
        : h('div.card.t' + p.team + (p.slot === G.session.me ? '.me' : ''), { role: 'listitem' }, inner);
      G.el.board.append(c.el);
      return c;
    });
  }

  /** 依塗色量即時排名：同分維持原本順序，不會來回跳。用 order 換位，鍵盤焦點與正在按的卡片不受影響 */
  function rank() {
    const n = i => area(G.view.players[i].painted), list = G.cards.map((c, i) => i).sort((a, b) => n(b) - n(a) || G.cards[a].at - G.cards[b].at);
    const moved = list.some((i, k) => G.cards[i].at !== k), slide = moved && G.open && !G.render.opts.reduce;
    const old = slide ? G.cards.map(c => c.el.getBoundingClientRect()) : null;
    list.forEach((i, k) => { const c = G.cards[i]; c.at = k; c.el.style.order = k; put('r' + i, c.rk, String(1 + list.filter(j => n(j) > n(i)).length)); });
    if (slide) G.cards.forEach((c, i) => {
      const r = c.el.getBoundingClientRect(), x = old[i].left - r.left, y = old[i].top - r.top;
      if (x || y) c.el.animate([{ transform: 'translate(' + x + 'px,' + y + 'px)' }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
    });
  }

  function bind() {
    G.off = [];
    const on = (t, e, f, o) => { t.addEventListener(e, f, o); G.off.push(() => t.removeEventListener(e, f, o)); };
    const typing = e => /INPUT|TEXTAREA/.test(e.target.tagName) || U.stack.length;
    const DIR = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd' };
    /* 對局中空白鍵只用來放道具：剛按過的 ＋／－ 等按鈕還留著焦點，不能讓它們跟著被按；鍵盤要按按鈕用 Enter */
    const space = e => e.code === 'Space' && G.session.me >= 0 && !e.target.closest('.lang-menu');
    on(doc, 'keydown', e => {
      if (typing(e) || e.isComposing || e.defaultPrevented) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;            /* 不攔瀏覽器自己的快捷鍵 */
      if (DIR[e.code]) { G.keys[DIR[e.code]] = true; e.preventDefault(); }
      else if (/^[+=]$/.test(e.key)) zoom(1); else if (/^[-_]$/.test(e.key)) zoom(-1);
      else if (space(e)) { e.preventDefault(); if (!e.repeat) use(); }
      else if (e.code === 'Escape' && G.session.kind === 'solo' && !G.over) pause();
    });
    on(doc, 'keyup', e => { if (DIR[e.code]) G.keys[DIR[e.code]] = false; else if (!typing(e) && space(e)) e.preventDefault(); });
    on(root, 'blur', () => { G.keys = {}; });
    on(doc, 'visibilitychange', () => { G.keys = {}; if (doc.hidden && G.session.kind === 'solo' && !G.over && !G.session.paused) pause(); });
    on(G.cv, 'wheel', e => { e.preventDefault(); if (!U.stack.length) zoom(-Math.max(-1, Math.min(1, e.deltaY / 100))); }, { passive: false });
    if (G.session.me < 0) return;
    /* 場景任何地方按住拖曳就能移動，畫面上不顯示搖桿 */
    const move = e => {
      const s = G.drag, dx = e.clientX - s.x, dy = e.clientY - s.y, m = Math.hypot(dx, dy);
      /* 任意角度；推過一半就是全速。手指拉遠時起點跟著走，換方向不必先拖回原點 */
      const v = m < 9 ? 0 : Math.min(1, m / 26); s.dx = m ? dx / m * v : 0; s.dy = m ? dy / m * v : 0;
      if (m > 60) { s.x += dx * (1 - 60 / m); s.y += dy * (1 - 60 / m); }
    };
    const start = e => {
      if (G.drag || (e.pointerType === 'mouse' && e.button)) return;
      e.preventDefault(); if (doc.activeElement && doc.activeElement !== doc.body) doc.activeElement.blur();
      G.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
      e.currentTarget.setPointerCapture(e.pointerId);
    };
    const end = e => { if (!G.drag || G.drag.id !== e.pointerId) return; G.drag = null; };
    { const t = G.cv; on(t, 'pointerdown', start); on(t, 'pointermove', e => { if (G.drag && G.drag.id === e.pointerId) move(e); }); on(t, 'pointerup', end); on(t, 'pointercancel', end); }
    on(G.cv, 'contextmenu', e => e.preventDefault());
    on(G.el.use, 'pointerdown', e => { e.preventDefault(); use(); });
    on(G.el.use, 'keydown', e => { if (e.code === 'Enter') { e.preventDefault(); use(); } });
  }

  /** 放大縮小：step 為 +1／-1（滾輪可以是小數），0 只套用已存的倍率 */
  function zoom(step) {
    const z = Math.max(ZOOM[0], Math.min(ZOOM[1], (Number(Store.settings.zoom) || 1) * Math.pow(1.2, step)));
    if (step) { Store.settings.zoom = Math.round(z * 1000) / 1000; Store.save('settings'); }
    G.render.opts.zoom = z; G.el.zin.disabled = z >= ZOOM[1]; G.el.zout.disabled = z <= ZOOM[0];
  }

  function use() {
    if (G.session.me < 0 || G.over || G.session.paused) return;
    const p = G.view.players[G.session.me];
    if (G.view.phase !== 'playing' || !p.item) { S.play('bad'); return; }
    G.session.send({ x: G.inp.x, y: G.inp.y, use: true });
  }
  /* 鍵盤只有 8 個方向，所以讓前進方向平順轉過去，走出來是弧線；大角度回頭則直接轉 */
  function steer(x, y, dt) {
    const want = Math.atan2(y, x), d = G.dir == null ? 0 : Math.atan2(Math.sin(want - G.dir), Math.cos(want - G.dir));
    G.dir = G.dir == null || Math.abs(d) > 2.4 ? want : G.dir + Math.sign(d) * Math.min(Math.abs(d), 9 * dt);
    return [Math.cos(G.dir), Math.sin(G.dir)];
  }
  function readInput(dt) {
    let x = 0, y = 0;
    if (!U.stack.length) {
      if (G.drag) { x = G.drag.dx; y = G.drag.dy; }
      const k = G.keys; if (k.l || k.r || k.u || k.d) { x = (k.r ? 1 : 0) - (k.l ? 1 : 0); y = (k.d ? 1 : 0) - (k.u ? 1 : 0); if (x || y) [x, y] = steer(x, y, dt); else G.dir = null; } else G.dir = null;
    }
    const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
    G.inp = { x: Math.round(x * 200) / 200, y: Math.round(y * 200) / 200 };
  }

  function frame(now) {
    if (!G) return;
    G.raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, G.last ? (now - G.last) / 1000 : 0.016); G.last = now;
    const s = G.session, v = G.view;
    if (s.me >= 0) { readInput(dt); s.send(G.inp); }
    const events = s.update(dt);
    if (!s.paused) G.time += dt;
    const moving = v.phase === 'playing';
    v.players.forEach(p => {
      const speed = p.dash > 0 ? R.DASH_SPEED : R.SPEED, held = R.held(p);
      const lead = Math.min(0.25, s.age + (p.slot === s.me ? s.lead : 0));
      const to = moving ? R.slide(v, p.x, p.y, p.vx * lead, p.vy * lead) : p;
      if (p.slot === s.me && moving && !held && !s.paused) { const q = R.slide(v, p.rx, p.ry, G.inp.x * speed * dt, G.inp.y * speed * dt); p.rx = q.x; p.ry = q.y; }
      const dx = to.x - p.rx, dy = to.y - p.ry;
      if (Math.hypot(dx, dy) > 3) { p.rx = to.x; p.ry = to.y; } else { const k = 1 - Math.exp(-dt * (p.slot === s.me && !held ? 7 : 16)); p.rx += dx * k; p.ry += dy * k; }
    });
    events.forEach(onEvent);
    if (!G) return;
    if (v.players[G.follow] && v.players[G.follow].gone) { const o = v.players.find(p => !p.gone); if (o) G.follow = o.slot; }
    G.render.opts.reduce = reduce();
    G.render.opts.left = G.open && root.innerWidth >= 1000 ? 266 : 0;
    G.render.draw(v, s.me, G.follow, G.time, s.paused ? 0 : dt, nameOf);
    if ((G.hudT -= dt) <= 0) { G.hudT = 0.1; hud(); }
    if ((G.mapT -= dt) <= 0) { G.mapT = 0.25; const zr = G.el.zoom.getBoundingClientRect(), cr = G.cv.getBoundingClientRect(); G.render.opts.corner = [cr.right - zr.left, zr.bottom - cr.top]; }
    { const b = G.render.box(); G.radar(v, v.players[G.follow], Math.max(34, Math.min(90, Math.max(b.w, b.h) * 1.4)), b, dt); }
    if (v.phase === 'over' && !G.over && s.kind === 'solo') finish(v.result);
  }

  const pct = x => (Math.round(x * 1000) / 10).toFixed(1) + '%';
  const area = n => Math.round(n / (R.Q * R.Q));
  function put(k, el, v) { if (G.shown[k] !== v) { G.shown[k] = v; el.textContent = v; } }
  function hud() {
    const v = G.view, s = G.session, sh = R.share(v.canvas.area), e = G.el;
    const a = Math.round(sh[0] * 1000) / 1000;
    put('p0', e.p0, pct(a)); put('p1', e.p1, pct(1 - a)); e.meter.style.width = a * 100 + '%';
    const t = Math.ceil(v.timeLeft); put('time', e.time, Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'));
    e.bar.classList.toggle('last', v.phase === 'playing' && t <= 10);
    const me = v.players[s.me];
    if (me) { if (G.shown.item !== me.item) { G.shown.item = me.item; e.useIcon.replaceChildren(...(me.item ? [Art.itemIcon(me.item, 52)] : [h('small', { t: 'use.none' })])); tip(me.item); e.use.classList.toggle('ready', !!me.item); U.setLabel(e.use, me.item ? 'item.' + me.item : 'game.noitem'); } }
    const key = s.paused ? 'st.paused' : v.phase === 'countdown' ? 'st.count' : v.phase === 'over' ? 'st.over' : !me ? 'st.spec' : me.stun > 0 ? 'st.stun' : me.frozen > 0 ? 'st.frozen' : me.bubble > 0 ? 'st.bubble' : me.item ? 'st.item' : 'st.go';
    if (G.shown.st !== key) { G.shown.st = key; U.setText(e.status, key); }
    const top = Math.max(...v.players.map(p => p.painted));
    v.players.forEach((p, i) => {
      const c = G.cards[i], st = p.gone ? 'pl.gone' : s.offline && s.offline(p.slot) ? 'pl.dc' : p.stun > 0 ? 'pl.stun' : p.frozen > 0 ? 'pl.frozen' : p.bubble > 0 ? 'pl.bubble' : p.slot === s.me ? 'pl.you' : p.kind === 'ai' ? 'lv.' + p.level : 'pl.play';
      put('n' + i, c.nm, nameOf(p)); put('a' + i, c.a, String(area(p.painted)));
      if (G.shown['s' + i] !== st) { G.shown['s' + i] = st; U.setText(c.s, st); }
      if (G.shown['i' + i] !== p.item) { G.shown['i' + i] = p.item; c.it.replaceChildren(...(p.item ? [Art.itemIcon(p.item, 22)] : [])); }
      c.el.classList.toggle('top', p.painted === top && top > 0); c.el.classList.toggle('on', s.me < 0 && G.follow === i);
    });
    rank();
  }

  /** 撿到道具時，在按鈕旁說明名稱、效果和怎麼用；幾秒後收成只剩名稱 */
  function tip(k) {
    const el = G.el.tip; clearTimeout(G.tipT); el.hidden = !k; if (!k) return;
    el.classList.remove('mini');
    el.replaceChildren(h('b', { t: 'iname.' + k }), h('span', { t: 'ieff.' + k }), h('em', { t: root.matchMedia('(hover: none)').matches ? 'use.tap' : 'use.key' }));
    G.tipT = setTimeout(() => el.classList.add('mini'), 5000);
  }

  function onEvent(e) {
    if (!G) return;
    const me = G.session.me, v = G.view;
    G.render.effect(e, v);
    if (e.t === 'count' && e.n > 0) count(String(e.n), 'count');
    else if (e.t === 'go') count(T('go'), 'go', 'go');
    else if (e.t === 'use') { S.play(e.k); feed('feed.' + e.k, { name: nameOf(v.players[e.p]) }); }
    else if (e.t === 'pick' && e.p === me) S.play('pick');
    else if (e.t === 'hit' && e.p === me) { S.play('hurt'); if (Store.settings.vibrate && root.navigator.vibrate) try { root.navigator.vibrate(80); } catch (err) { /* 不支援 */ } }
    else if (e.t === 'hit' && e.by === me) feed('feed.hit', { name: nameOf(v.players[e.p]) });
    else if (e.t === 'burst' || e.t === 'blast' || e.t === 'bounce' || e.t === 'pop') S.play(e.t);
    else if (e.t === 'tick') S.play('tick');
  }
  function feed(k, v) { U.setText(G.el.feed, k, v); }
  function count(text, snd, cls) {
    S.play(snd); const c = G.el.count;
    c.replaceChildren(h('span' + (cls ? '.' + cls : ''), { text }));
    if (cls) { const g = G; setTimeout(() => { if (G === g) c.replaceChildren(); }, 700); }
  }
  function firstCount() { if (G && G.view.phase === 'countdown') count(String(Math.max(1, Math.ceil(G.view.count))), 'count'); }

  /* ---------- 暫停與結算 ---------- */
  function setPaused(on) { if (G && G.session.kind === 'solo') { G.session.paused = on; G.shown.st = ''; hud(); } }
  function pause() {
    if (!G || G.over || G.dlg) return;
    setPaused(true);
    const act = fn => () => { const d = G.dlg; G.dlg = null; d.close('act'); fn(); };
    G.dlg = U.dialog('pause.title', h('div.stack', {},
      U.btn('pause.resume', act(() => setPaused(false)), 'main'),
      U.btn('pause.restart', act(() => G.hooks.again()), ''),
      U.btn('pause.home', act(() => G.hooks.home()), 'ghost')), { cls: 'small', onClose: why => { if (why !== 'act' && why !== 'leave' && G) { G.dlg = null; setPaused(false); } } });
  }

  function finish(res) {
    if (!G || G.over || !res) return;
    G.over = true; G.result = res; G.keys = {};
    const s = G.session, me = res.players[s.me], v = G.view;
    v.phase = 'over'; hud();
    const outcome = !me ? null : res.winner < 0 ? 'draw' : res.winner === me.team ? 'win' : 'lose';
    S.play(outcome === 'lose' ? 'lose' : 'win'); S.bgm(false);
    if (me) root.GameAnalytics.end({ result: outcome }, s.matchId);
    let rec = null;
    if (me && !me.gone) rec = Store.record({ id: s.matchId, mode: s.kind, level: s.kind === 'solo' ? s.setup.level : null, map: res.map, time: res.timeLimit, outcome, area: area(me.painted), hits: me.hits, share: res.share[me.team], at: new Date().toISOString() });
    const g = G;
    setTimeout(() => { if (G === g) showResult(res, outcome, rec); }, reduce() || root.PT_FAST ? 60 : 900);
  }

  function showResult(res, outcome, rec) {
    const s = G.session, a = Math.round(res.share[0] * 1000) / 1000;
    const title = outcome ? 'res.' + outcome : res.winner < 0 ? 'res.draw' : 'res.team' + res.winner;
    const pic = h('canvas.res-map', { role: 'img', ta: 'res.map' });
    const list = res.players.slice().sort((x, y) => y.painted - x.painted);
    const notes = [];
    if (rec && rec.best) notes.push(h('p.note.best', { t: 'res.best' }));
    if (rec) rec.unlocked.forEach(id => notes.push(h('p.note', {}, h('span.star', { html: Art.ICON.star }), h('span', { t: 'res.unlock' }), h('b', { t: 'ach.' + id }))));
    if (rec && rec.saved === false) notes.push(h('p.note.warn', { t: 'res.nosave' }));
    const body = h('div.result', {},
      h('div.res-share', { role: 'group' }, h('span.r0', { style: 'flex-grow:' + Math.max(0.22, a) }, h('b', { text: pct(a) }), h('small', { t: 'team.0' })), h('span.r1', { style: 'flex-grow:' + Math.max(0.22, 1 - a) }, h('b', { text: pct(1 - a) }), h('small', { t: 'team.1' }))),
      res.reason === 'left' ? h('p.note.warn', { t: 'res.left' }) : null,
      h('div.res-cols', {}, pic, h('ol.res-list', {}, list.map(p => h('li.t' + p.team + (p.slot === s.me ? '.me' : ''), {}, Art.face(p.look, p.team, 34, { happy: true }), h('b', { text: nameOf(p) }), p.slot === res.mvp && p.painted ? h('em', { t: 'res.mvp' }) : null, h('span', { t: 'res.area', v: { n: area(p.painted) } }))))),
      notes);
    const act = fn => () => { const d = G.dlg; G.dlg = null; if (d) d.close('act'); fn(); };
    const h2 = G.hooks, foot = [];
    if (h2.again) foot.push(U.btn('res.again', act(h2.again), 'main')); else if (h2.waitKey) foot.push(h('span.wait', { t: h2.waitKey }));
    if (h2.room) foot.push(U.btn('res.room', act(h2.room), ''));
    foot.push(U.btn('res.home', act(h2.home), 'ghost'), U.btn('res.share', () => root.Share.open({ res, title, map: G.view, me: s.me, nameOf, pct, area }), 'ghost'));
    G.dlg = U.dialog(title, body, { cls: 'res', locked: true, clear: true, foot });
    const paintMap = () => { if (G) root.Render.minimap(pic, G.view); };
    paintMap(); requestAnimationFrame(paintMap);
  }

  root.Game = {
    localSession, mount, unmount, finish, firstCount, setPaused, nameOf, pct, area,
    get on() { return !!G; }, get over() { return !!(G && G.over); }, get session() { return G && G.session; },
    applySettings() { if (!G) return; zoom(0); G.el.use.classList.toggle('left', Store.settings.useLeft); },
    relabel() { if (G) { G.shown = {}; hud(); } }
  };
})(typeof self !== 'undefined' ? self : this);
