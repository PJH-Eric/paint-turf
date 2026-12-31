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
  /** 自訂各隊人數，整理成一定能開始的組合：自己那隊至少 1 人、至少兩隊、最多 8 人 */
  function teamSizes(list) {
    let left = R.MAX_PLAYERS;
    const s = Array.from({ length: R.TEAMS }, (_, t) => { const v = Math.max(t ? 0 : 1, Math.min(left, Math.floor(Number(list && list[t])) || 0)); left -= v; return v; });
    if (s.filter(Boolean).length < 2) { if (s[0] === R.MAX_PLAYERS) s[0]--; s[1] = 1; }
    return s;
  }
  function localSession(o) {
    const seed = o.seed == null ? (Math.random() * 4294967296) >>> 0 : o.seed;
    /* 各隊人數可以不同；輪流排座位，你永遠是第一隊的第一位 */
    const sizes = teamSizes(o.teams), players = [];
    const queues = [0, 1, 2, 3].map(t => (Array.isArray(o.ais) ? o.ais.filter(a => a && a.team === t).map(a => a.level) : []));
    for (let k = 0; k < R.MAX_PLAYERS; k++) sizes.forEach((c, t) => { if (k < c) players.push({ slot: players.length, team: t, kind: 'ai', level: (t || k) && queues[t].length ? queues[t].shift() : o.level, name: '', look: '' }); });
    const n = players.length, used = {}, at = seed % Art.LOOKS.length, turn = Art.LOOKS.slice(at).concat(Art.LOOKS.slice(0, at));
    players.forEach((p, i) => {
      p.look = i ? turn.slice().sort((a, b) => (used[a] || 0) - (used[b] || 0))[0] : o.look; used[p.look] = (used[p.look] || 0) + 1;
      if (!i) { p.kind = 'human'; p.level = null; p.name = o.name; }
    });
    const view = R.createGame({ seed, players, map: o.map, timeLimit: o.time, items: o.items });
    if (root.PT_FAST) { view.count = 0.4; if (root.PT_FAST > 1) view.timeLeft = root.PT_FAST; }     /* 只給自動化巡檢縮短等待 */
    const brains = players.map((p, i) => (i ? root.AI.createBrain(p.level || o.level, seed + i * 101) : null));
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
  let G = null, twins = {};
  /* 沒有名字的電腦用造型當名字；同造型不只一隻時加上編號 */
  const nameOf = p => p.name || T('look.' + p.look) + (twins[p.slot] ? ' ' + twins[p.slot] : '');
  /** 各隊佔比（只列有參賽的隊伍），四捨五入到 0.1% 後總和仍是 100% */
  function shares(area, teams) {
    const all = R.share(teams.map(t => area[t] || 0)).map(v => v * 1000), out = all.map(Math.floor);
    all.map((v, i) => [v - out[i], i]).sort((a, b) => b[0] - a[0]).slice(0, Math.round(1000 - out.reduce((a, b) => a + b, 0))).forEach(q => { out[q[1]]++; });
    return teams.map((t, i) => ({ t, v: out[i] / 1000 }));
  }

  function mount(screen, session, hooks) {
    unmount();
    const view = session.view;
    const cv = h('canvas.scene', { ta: 'game.scene', role: 'img' });
    const el = {}, seen = {}, teams = view.teams, half = Math.ceil(teams.length / 2), mine = session.me < 0 ? -1 : view.players[session.me].team;
    twins = {};
    for (const p of view.players) if (!p.name) { const n = seen[p.look] = (seen[p.look] || 0) + 1; if (n > 1) twins[p.slot] = n; }
    el.pct = {}; el.meter = {};
    const many = teams.length > 2, cell = t => h('span.sc.c' + t + (t === mine ? '.mine' : ''), {}, el.pct[t] = h('b'), h('small', { t: 'team.' + t }), many ? h('u', { 'aria-hidden': 'true' }, el.meter[t] = h('i')) : null);
    el.bar = h('div.score' + (many ? '.many' : ''), { role: 'group' },
      h('span.sc-g', {}, teams.slice(0, half).map(cell)),
      h('span.clock', {}, el.time = h('b', { role: 'timer' })),
      h('span.sc-g.right', {}, teams.slice(half).map(cell)),
      many ? null : h('span.meter', { 'aria-hidden': 'true' }, el.meter[teams[1]] = h('i.c' + teams[1]), el.meter[teams[0]] = h('i.c' + teams[0])));
    el.ranks = h('div.ranks', { role: 'list', ta: 'game.rank' });
    el.top = h('div.hud-top', {}, el.bar, el.ranks);
    el.map = h('canvas.minimap', { ta: 'game.map', role: 'img' });
    el.zoom = h('div.zoom', {}, el.zin = U.iconBtn('plus', 'game.zoomin', () => zoom(1)), el.zout = U.iconBtn('minus', 'game.zoomout', () => zoom(-1)));
    el.leave = U.iconBtn('back', 'game.leave', () => hooks.leave());
    el.pause = session.kind === 'solo' ? U.iconBtn('pause', 'game.pause', () => pause()) : null;
    el.panelBtn = U.iconBtn(hooks.chat ? 'chat' : 'panel', 'game.info', () => panel(!G.open), 'panel-btn' + (hooks.chat ? '' : '.info'));
    el.count = h('div.count', { 'aria-live': 'assertive' });
    el.drag = h('div.drag-hint', { 'aria-hidden': 'true' }, h('span.drag-base', {}, h('i')), h('span', { t: 'game.drag' }));
    el.use = h('button.use', { type: 'button', ta: 'game.use' }, el.useIcon = h('span.use-i'), h('kbd', { text: 'Space' }));
    el.tip = h('div.use-tip', { role: 'status', hidden: true });
    el.status = h('p.status', { role: 'status' });
    el.board = h('div.board', { role: 'list' });
    el.goal = h('p.goal', { t: 'game.goal' });
    el.side = h('aside.side' + (hooks.chat ? '' : '.short'), { ta: 'game.info' }, h('div.side-scroll', {}, el.status, el.goal, el.board, el.feed = h('p.feed')), hooks.chat || null);
    const spec = session.me < 0;
    screen.replaceChildren(h('div.game' + (spec ? '.spec' : ''), {}, cv,
      h('div.hud-tl', {}, el.leave, el.pause, el.panelBtn), el.top, el.map, el.zoom, el.side, el.count,
      spec ? h('div.watching', { t: 'game.watching' }) : null, spec ? null : el.drag, spec ? null : el.tip, spec ? null : el.use));

    G = {
      session, hooks, el, cv, view, render: root.Render.create(cv), radar: root.Render.radar(el.map), raf: 0, last: 0, time: 0, mapT: 0, hudT: 0, over: false, shown: {}, keys: {}, drag: null,
      follow: spec ? 0 : session.me, inp: { x: 0, y: 0 }, open: false, lastSent: '', cards: [], result: null
    };
    for (const p of view.players) { p.rx = p.x; p.ry = p.y; }
    G.render.opts.reduce = reduce();
    el.use.classList.toggle('left', Store.settings.useLeft);
    zoom(0);
    buildBoard();
    panel(false);      /* 排名已經在上方，資訊欄需要時才打開，不擋畫面 */
    bind();
    S.bgm(true);
    G.raf = requestAnimationFrame(frame);
  }
  const calm = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)');
  const reduce = () => Store.settings.reduce || !!(calm && calm.matches);

  function unmount() {
    if (!G) return;
    cancelAnimationFrame(G.raf); G.off.forEach(f => f());
    if (G.dlg) { const d = G.dlg; G.dlg = null; d.close('leave'); }
    S.bgm(false); G = null;
  }

  function panel(on) { G.open = on; G.el.side.hidden = !on; G.el.panelBtn.setAttribute('aria-expanded', on); G.el.side.parentNode.classList.toggle('with-side', on); if (on) { hud(); if (G.hooks.onPanel) G.hooks.onPanel(); } }

  function buildBoard() {
    G.cards = G.view.players.map(p => {
      const c = { rk: h('span.cd-r'), at: p.slot, nm: h('b', { text: nameOf(p) }), a: h('span.cd-a'), s: h('small'), it: h('span.cd-i') };
      const inner = [c.rk, Art.face(p.look, p.team, 36), h('span.cd-t', {}, c.nm, c.s), c.it, c.a];
      c.el = G.session.me < 0
        ? h('button.card.t' + p.team, { type: 'button', role: 'listitem', on: U.click(() => { G.follow = p.slot; }) }, inner)
        : h('div.card.t' + p.team + (p.slot === G.session.me ? '.me' : ''), { role: 'listitem' }, inner);
      G.el.board.append(c.el);
      /* 計分條下方的小名牌：名次、頭像、面積；觀戰時可以點來切換視角 */
      const chip = [c.crk = h('b'), Art.face(p.look, p.team, 24), p.slot === G.session.me ? h('em.you', { t: 'game.you' }) : null, c.ca = h('span')], cls = '.rk.t' + p.team + (p.slot === G.session.me ? '.me' : '');
      c.chip = G.session.me < 0 ? h('button' + cls, { type: 'button', role: 'listitem', on: U.click(() => { G.follow = p.slot; }) }, chip) : h('span' + cls, { role: 'listitem' }, chip);
      G.el.ranks.append(c.chip);
      return c;
    });
  }

  /** 依塗色量即時排名：同分維持原本順序，不會來回跳。用 order 換位，鍵盤焦點與正在按的卡片不受影響 */
  function rank() {
    const n = i => area(G.view.players[i].painted), list = G.cards.map((c, i) => i).sort((a, b) => n(b) - n(a) || G.cards[a].at - G.cards[b].at);
    /* 名牌只放得下前幾名；自己不在裡面時，最後一格換成自己 */
    const fit = Math.min(list.length, 8, Math.max(3, Math.floor(G.wide / (G.view.players.length > 9 ? 78 : 72)))), mine = list.indexOf(G.session.me), show = k => (mine >= fit ? k < fit - 1 || k === mine : k < fit);
    const key = (G.open ? list : list.filter((i, k) => show(k))).join() + '|' + fit + G.open, moved = G.shown.rank !== key, slide = moved && G.shown.rank && !G.render.opts.reduce && !(G.lag > 20);      /* 裝置吃力時直接換位，不播動畫 */
    const els = slide ? G.cards.flatMap(c => (c.chip.hidden ? [] : [c.chip]).concat(G.open ? c.el : [])) : [], spot = e => [e.offsetLeft, e.offsetTop, e.offsetWidth], old = els.map(spot);
    list.forEach((i, k) => {
      const c = G.cards[i], no = String(1 + list.filter(j => n(j) > n(i)).length); if (G.open) put('r' + i, c.rk, no); put('q' + i, c.crk, no);
      if (!moved && !show(k)) return;
      const say = no + ' ' + nameOf(G.view.players[i]) + ' ' + n(i); if (G.shown['l' + i] !== say) { G.shown['l' + i] = say; c.chip.setAttribute('aria-label', say); }
      if (!moved) return;
      c.at = k; const off = !show(k); if (c.chip.hidden !== off) c.chip.hidden = off;
      if (!off) c.chip.style.order = k; if (G.open) c.el.style.order = k;
    });
    G.shown.rank = key;
    const now = els.map(spot);      /* 位置一次讀完再開始動畫 */
    els.forEach((e, i) => {
      const x = old[i][0] - now[i][0], y = old[i][1] - now[i][1];
      if (old[i][2] && now[i][2] && (x || y)) e.animate([{ transform: 'translate(' + x + 'px,' + y + 'px)' }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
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
    /* 雙指捏合縮放鏡頭（手機沒有 +/- 按鈕，平板/桌機也能用） */
    const pts = new Map(); let pinch = null;
    const pinchDist = () => { const a = [...pts.values()]; return Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y); };
    on(G.cv, 'pointerdown', e => { pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.size === 2) { pinch = { d: pinchDist(), z: Number(Store.settings.zoom) || 1 }; G.drag = null; } });
    on(G.cv, 'pointermove', e => { if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pinch && pts.size >= 2 && pinch.d > 0) zoomTo(pinch.z * pinchDist() / pinch.d); });
    const pinchEnd = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; };
    on(G.cv, 'pointerup', pinchEnd); on(G.cv, 'pointercancel', pinchEnd);
    if (G.session.me < 0) return;
    /* 場景任何地方按住拖曳就能移動，畫面上不顯示搖桿 */
    const move = e => {
      const s = G.drag, dx = e.clientX - s.x, dy = e.clientY - s.y, m = Math.hypot(dx, dy);
      /* 任意角度；推過一半就是全速。手指拉遠時起點跟著走，換方向不必先拖回原點 */
      const v = m < 9 ? 0 : Math.min(1, m / 26); s.dx = m ? dx / m * v : 0; s.dy = m ? dy / m * v : 0;
      if (m > 60) { s.x += dx * (1 - 60 / m); s.y += dy * (1 - 60 / m); }
    };
    const start = e => {
      if (G.drag || pts.size > 1 || (e.pointerType === 'mouse' && e.button)) return;
      e.preventDefault(); if (doc.activeElement && doc.activeElement !== doc.body) doc.activeElement.blur();
      G.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 }; if (G.el.drag) G.el.drag.classList.add('gone');
      e.currentTarget.setPointerCapture(e.pointerId);
    };
    const end = e => { if (!G.drag || G.drag.id !== e.pointerId) return; G.drag = null; };
    { const t = G.cv; on(t, 'pointerdown', start); on(t, 'pointermove', e => { if (G.drag && G.drag.id === e.pointerId) move(e); }); on(t, 'pointerup', end); on(t, 'pointercancel', end); }
    on(G.cv, 'contextmenu', e => e.preventDefault());
    on(G.el.use, 'pointerdown', e => { e.preventDefault(); use(); });
    on(G.el.use, 'keydown', e => { if (e.code === 'Enter') { e.preventDefault(); use(); } });
  }

  /** 放大縮小：step 為 +1／-1（滾輪可以是小數），0 只套用已存的倍率 */
  function zoomTo(v) {
    const z = Math.max(ZOOM[0], Math.min(ZOOM[1], v));
    Store.settings.zoom = Math.round(z * 1000) / 1000; Store.save('settings');
    G.render.opts.zoom = z; G.el.zin.disabled = z >= ZOOM[1]; G.el.zout.disabled = z <= ZOOM[0];
  }
  function zoom(step) {
    if (!step) { const z = Math.max(ZOOM[0], Math.min(ZOOM[1], Number(Store.settings.zoom) || 1)); G.render.opts.zoom = z; G.el.zin.disabled = z >= ZOOM[1]; G.el.zout.disabled = z <= ZOOM[0]; return; }
    zoomTo((Number(Store.settings.zoom) || 1) * Math.pow(1.2, step));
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

  /** 裝置跟不上時自動降一級畫面解析度；2 秒後沒有明顯變快就還原，不再嘗試。切到背景的長停頓不算 */
  function smooth(gap) {
    if (gap > 250 || G.session.paused || G.view.phase !== 'playing') return;
    G.lag = (G.lag || 16) * 0.97 + gap * 0.03; G.calm = (G.calm || 0) + gap;
    if (G.calm < 2500 || G.stuck) return;
    if (G.tried && G.lag > G.tried[1] * 0.92) { G.render.opts.dpr = G.tried[0]; G.stuck = true; return; }
    G.tried = null; if (G.lag < 19.5) return;
    const o = G.render.opts, next = [1.5, 1.25, 1].find(v => v < Math.min(o.dpr, root.devicePixelRatio || 1) - 0.01);
    if (next) { G.tried = [o.dpr, G.lag]; o.dpr = next; G.calm = 0; }
  }
  function frame(now) {
    if (!G) return;
    G.raf = requestAnimationFrame(frame);
    const gap = G.last ? now - G.last : 16, dt = Math.min(0.1, gap / 1000); G.last = now;
    smooth(gap);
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
    /* 文字與排版的更新比畫布貴，每 0.2 秒一次；撿到或用掉道具時立刻更新 */
    let busy = false; const held = v.players[s.me] && v.players[s.me].item;
    if ((G.hudT -= dt) <= 0 || held !== G.held) { busy = true; G.hudT = 0.2; G.held = held; hud(); }
    else if ((G.mapT -= dt) <= 0) { G.mapT = 0.25; const zr = G.el.zoom.getBoundingClientRect(), cr = G.cv.getBoundingClientRect(); G.render.opts.corner = zr.width ? [cr.right - zr.left, zr.bottom - cr.top] : [0, 0]; G.wide = G.el.top.clientWidth; G.render.opts.top = G.el.top.getBoundingClientRect().bottom - cr.top + 26; }
    /* 裝置吃力時小地圖隔一格畫一次 */
    G.mapDt = (G.mapDt || 0) + dt; G.odd = !G.odd;
    if (G.el.map.clientWidth && (G.odd || !(G.lag > 18))) { const b = G.render.box(); G.radar(v, v.players[G.follow], Math.max(34, Math.min(90, Math.max(b.w, b.h) * 1.4)), b, G.mapDt, busy || G.lag > 18); G.mapDt = 0; }      /* 剛更新過文字的這一格不重建小地圖底圖 */
    if (v.phase === 'over' && !G.over && s.kind === 'solo') finish(v.result);
  }

  const pct = x => (Math.round(x * 1000) / 10).toFixed(1) + '%';
  const area = n => Math.round(n / (R.Q * R.Q));
  /** 只改現有文字節點的內容，不增減節點，才不會驚動捲軸元件重新量整頁 */
  function put(k, el, v) { if (G.shown[k] === v) return; G.shown[k] = v; if (el.firstChild && el.firstChild.nodeType === 3) el.firstChild.nodeValue = v; else el.textContent = v; }
  function hud() {
    const v = G.view, s = G.session, e = G.el;
    for (const q of shares(v.canvas.area, v.teams)) { put('p' + q.t, e.pct[q.t], pct(q.v)); const w = Math.round(q.v * 1000) / 10; if (G.shown['m' + q.t] !== w) { G.shown['m' + q.t] = w; e.meter[q.t].style.transform = 'translateX(' + (w - 100) + '%)'; } }
    const t = Math.ceil(v.timeLeft); put('time', e.time, Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'));
    e.bar.classList.toggle('last', v.phase === 'playing' && t <= 10);
    const me = v.players[s.me];
    if (me) { if (G.shown.item !== me.item) { G.shown.item = me.item; e.useIcon.replaceChildren(...(me.item ? [Art.itemIcon(me.item, 52)] : [h('small', { t: 'use.none' })])); tip(me.item); e.use.classList.toggle('ready', !!me.item); U.setLabel(e.use, me.item ? 'item.' + me.item : 'game.noitem'); } }
    const key = s.paused ? 'st.paused' : v.phase === 'countdown' ? 'st.count' : v.phase === 'over' ? 'st.over' : !me ? 'st.spec' : me.stun > 0 ? 'st.stun' : me.frozen > 0 ? 'st.frozen' : me.bubble > 0 ? 'st.bubble' : me.item ? 'st.item' : 'st.go';
    if (G.shown.st !== key) { G.shown.st = key; U.setText(e.status, key); }
    const top = Math.max(...v.players.map(p => p.painted));
    v.players.forEach((p, i) => {
      const c = G.cards[i]; put('c' + i, c.ca, String(area(p.painted)));
      c.chip.classList.toggle('on', s.me < 0 && G.follow === i); c.chip.classList.toggle('gone', p.gone);
      if (!G.open) return;      /* 資訊欄收起時不更新裡面的卡片 */
      const st = p.gone ? 'pl.gone' : s.offline && s.offline(p.slot) ? 'pl.dc' : p.stun > 0 ? 'pl.stun' : p.frozen > 0 ? 'pl.frozen' : p.bubble > 0 ? 'pl.bubble' : p.slot === s.me ? 'pl.you' : p.kind === 'ai' ? 'lv.' + p.level : 'pl.play';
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
    const s = G.session, me = res.players[s.me], teams = G.view.teams, sh = shares(res.areas, teams);
    const title = outcome ? 'res.' + outcome : res.winner < 0 ? 'res.draw' : 'res.team' + res.winner;
    const pic = h('canvas.res-map', { role: 'img', ta: 'res.map' });
    const list = res.players.slice().sort((x, y) => y.painted - x.painted);
    const notes = [], big = list.length > 6;      /* 人多時排名分兩欄，不用一直往下捲 */
    if (rec && rec.best) notes.push(h('p.note.best', { t: 'res.best' }));
    if (rec) rec.unlocked.forEach(id => notes.push(h('p.note', {}, h('span.star', { html: Art.ICON.star }), h('span', { t: 'res.unlock' }), h('b', { t: 'ach.' + id }))));
    if (rec && rec.saved === false) notes.push(h('p.note.warn', { t: 'res.nosave' }));
    const body = h('div.result', {},
      h('div.res-share' + (teams.length > 2 ? '.many' : ''), { role: 'group' }, sh.map(q => h('span.c' + q.t + '.r' + q.t + (q.t === res.winner ? '.won' : ''), { style: 'flex-grow:' + Math.max(teams.length > 2 ? 0.2 : 0.22, q.v) }, h('b', { text: pct(q.v) }), h('small', { t: 'team.' + q.t }), q.t === res.winner ? h('i.win', { 'aria-hidden': 'true', html: Art.ICON.star }) : null))),
      res.reason === 'left' ? h('p.note.warn', { t: 'res.left' }) : null,
      h('div.res-cols' + (big ? '.big' : ''), {}, pic, h('ol.res-list', { style: '--rows:' + Math.ceil(list.length / 2) }, list.map(p => h('li.t' + p.team + (p.slot === s.me ? '.me' : ''), {},
        h('i.no', { text: String(1 + list.filter(q => area(q.painted) > area(p.painted)).length) }), Art.face(p.look, p.team, 32, { happy: true }),
        h('div.who', {}, h('b', { text: nameOf(p) }), p.slot === s.me ? h('em.you', { t: 'pl.you' }) : null, p.slot === res.mvp && p.painted ? h('em', { t: 'res.mvp' }) : null),
        big ? h('span.n', { ta: 'res.area', v: { n: area(p.painted) }, role: 'img', text: String(area(p.painted)) }) : h('span.n', { t: 'res.area', v: { n: area(p.painted) } }))))),
      notes);
    const act = fn => () => { const d = G.dlg; G.dlg = null; if (d) d.close('act'); fn(); };
    const h2 = G.hooks, foot = [];
    if (h2.again) foot.push(U.btn('res.again', act(h2.again), 'main')); else if (h2.waitKey) foot.push(h('span.wait', { t: h2.waitKey }));
    if (h2.room) foot.push(U.btn('res.room', act(h2.room), ''));
    foot.push(U.btn('res.home', act(h2.home), 'ghost'), U.btn('res.share', () => root.Share.open({ res, sh, title, map: G.view, me: s.me, nameOf, pct, area }), 'ghost'));
    G.dlg = U.dialog(title, body, { cls: 'res.w' + (res.winner < 0 ? 'x' : res.winner), locked: true, clear: true, foot });
    /* 標題列用獲勝隊伍的顏色，旁邊站著自己（觀戰時是塗最多的那隻） */
    const hero = res.players[me ? me.slot : res.mvp];
    G.dlg.title.after(h('p.res-sub', {}, h('span', { t: 'map.' + res.map }), h('span', { t: 'sec', v: { n: res.timeLimit } })));
    G.dlg.title.parentNode.append(Art.canvas(84, (c, z) => Art.monster(c, z / 2, z * 0.93, z * 0.84, hero.look, hero.team, { happy: true, t: 1 }), 'res-hero'));
    let drawn = 0; const paintMap = () => { if (G && pic.clientWidth !== drawn) { drawn = pic.clientWidth; root.Render.minimap(pic, G.view); } };      /* 版面沒變就不重畫 */
    paintMap(); requestAnimationFrame(paintMap);
  }

  root.Game = {
    localSession, teamSizes, mount, unmount, finish, firstCount, setPaused, nameOf, pct, area,
    get on() { return !!G; }, get over() { return !!(G && G.over); }, get session() { return G && G.session; },
    applySettings() { if (!G) return; zoom(0); G.el.use.classList.toggle('left', Store.settings.useLeft); },
    relabel() { if (G) { G.shown = {}; hud(); } }
  };
})(typeof self !== 'undefined' ? self : this);
