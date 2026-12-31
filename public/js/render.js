/* ===== render.js — 2.5D 場景：無限畫布、厚顏料、黏土障礙物、角色與特效 =====
 * 只讀遊戲狀態，不改規則。玩家的 rx／ry 是畫面用的平滑位置。
 */
(function (root) {
  'use strict';
  const R = root.Rules, Art = root.Art, Scene = root.Scene;
  const FLAT = 0.8;             /* 地板前後方向壓扁的比例，造成斜俯視感 */
  const PX = 40;                /* 顏料圖層每單位的像素數 */
  const VIEW_TILES = 330;       /* 各種螢幕看到的面積大致相同，手機不吃虧；230→330 鏡頭預設拉遠約17% */

  function noise(x, y) { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

  /* ---------- 顏料圖層 ----------
   * 依照蓋印順序把圓畫進 8×8 單位的離屏畫布；離開視野的區塊會回收，需要時再重放。
   * main＝表面（圓點、斜紋、十字、波浪，不只靠顏色分辨隊伍），dark＝往下偏移畫出來的厚度。
   */
  function paintLayer(mini) {
    const px = mini || PX, grow = mini ? 1.6 : 0, SZ = R.CHUNK * px, live = new Map();
    let index = new Map(), read = 0, tick = 0;
    const pats = Art.TEAM.map((T, t) => {
      const p = document.createElement('canvas'); p.width = p.height = 40; const g = p.getContext('2d');
      g.fillStyle = Art.TEAM[t].main; g.fillRect(0, 0, 40, 40);
      if (mini) return p;
      if (t === 0) { g.fillStyle = 'rgba(255,226,190,.42)'; for (const [x, y] of [[10, 10], [30, 30]]) { g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); } }
      else if (t === 2) { g.strokeStyle = 'rgba(240,226,255,.42)'; g.lineWidth = 3.5; g.lineCap = 'round'; g.beginPath(); for (const [x, y] of [[10, 10], [30, 30]]) { g.moveTo(x - 5, y); g.lineTo(x + 5, y); g.moveTo(x, y - 5); g.lineTo(x, y + 5); } g.stroke(); }
      else if (t === 3) { g.strokeStyle = 'rgba(255,250,214,.55)'; g.lineWidth = 3.5; g.beginPath(); for (const y of [10, 30]) { g.moveTo(-10, y + 4); for (let x = -10; x < 50; x += 20) { g.lineTo(x + 10, y - 4); g.lineTo(x + 20, y + 4); } } g.stroke(); }
      else { g.strokeStyle = 'rgba(214,255,250,.3)'; g.lineWidth = 4; g.beginPath(); for (const o of [-40, 0, 40]) { g.moveTo(o - 5, 45); g.lineTo(o + 45, -5); } g.stroke(); }
      return p;
    });
    function sync(st) {
      if (st.length < read) { live.clear(); index = new Map(); read = 0; }
      for (; read + 3 < st.length; read += 4) {
        const x = st[read + 1] / R.FIX, y = st[read + 2] / R.FIX, r = st[read + 3] / R.FIX + grow / px;
        for (let cy = Math.floor((y - r) / R.CHUNK); cy <= Math.floor((y + r) / R.CHUNK); cy++) for (let cx = Math.floor((x - r) / R.CHUNK); cx <= Math.floor((x + r) / R.CHUNK); cx++) {
          const k = R.keyOf(cx, cy); let l = index.get(k); if (!l) index.set(k, l = []); l.push(read);
        }
      }
    }
    function get(cx, cy, st) {
      const k = R.keyOf(cx, cy), list = index.get(k);
      if (!list) return null;
      let e = live.get(k);
      if (!e) {
        e = { n: 0 };
        for (const m of ['main', 'dark']) { const q = document.createElement('canvas'); q.width = q.height = SZ; e[m] = q; e[m + 'C'] = q.getContext('2d'); }
        e.pat = pats.map(p => e.mainC.createPattern(p, 'repeat')); live.set(k, e);
      }
      e.used = tick;
      for (; e.n < list.length; e.n++) {
        const i = list[e.n], t = R.codeTeam(st[i]), x = (st[i + 1] / R.FIX - cx * R.CHUNK) * px, y = (st[i + 2] / R.FIX - cy * R.CHUNK) * px, r = st[i + 3] / R.FIX * px;                    /* 表面多畫 0.8px，蓋掉舊顏色邊緣的反鋸齒殘線 */
        e.mainC.fillStyle = e.pat[t]; e.mainC.beginPath(); e.mainC.arc(x, y, r + 0.8, 0, 7); e.mainC.fill();
        e.darkC.fillStyle = mini ? Art.TEAM[t].deep : Art.TEAM[t].dark; e.darkC.beginPath(); e.darkC.arc(x, y, r + grow, 0, 7); e.darkC.fill();
      }
      return e;
    }
    return {
      sync, get, reset() { live.clear(); index = new Map(); read = 0; },
      sweep() { tick++; if (tick % 120 === 0) live.forEach((e, k) => { if (tick - e.used > 240) live.delete(k); }); }
    };
  }

  /* 有範圍的道具：半徑與圈圈顏色（null 表示用隊伍色） */
  const RING = { bomb: [R.BOMB_R, null], freeze: [R.FREEZE_R, '#c9ecff'], trap: [R.TRAP_PAINT_R, null], burst: [R.SHOT_R, null], blast: [R.RAID_R, null], burstBall: [R.BALL_POP_R, null], bounce: [0.7, '#ffffff'] };

  function create(cv) {
    const c = cv.getContext('2d', { alpha: false });      /* 每格都畫滿，不需要和背景混色 */
    let W = 0, H = 0, ts = 40, off = 0, boxW = 0, boxH = 0, boxAt = 0;
    const cam = { x: 0, y: 0, ready: false };
    const layer = paintLayer();
    let fx = [], shake = 0;
    const flying = new Map();     /* 換色彈在兩次同步之間的平滑位置 */
    const o = { reduce: false, left: 0, zoom: 1, corner: [0, 0], top: 0, dpr: 2 };
    /* 同樣大小、同樣造型的道具與障礙物只畫一次，之後直接貼圖 */
    const cache = new Map(); let D = 1, cacheTs = 0, font = '';
    const widths = new Map(), land = { cv: document.createElement('canvas'), key: '', x: 0, y: 0 }, MARGIN = 3;
    /** 貼上快取的小圖：(l,t) 是原點左方與上方的留白，w、h 是整張大小；縮放途中尺寸一直變，就直接畫 */
    function stick(key, X, Y, w, h, l, t, paint) {
      if (cacheTs !== ts) { c.save(); c.translate(X, Y); paint(c); c.restore(); return; }
      let e = cache.get(key);
      if (!e) { e = document.createElement('canvas'); e.width = Math.ceil(w * D); e.height = Math.ceil(h * D); const g = e.getContext('2d'); g.scale(D, D); g.translate(l, t); paint(g); cache.set(key, e); }
      c.drawImage(e, Math.round((X - l) * D) / D, Math.round((Y - t) * D) / D, e.width / D, e.height / D);
    }
    /** 角色的身體與臉：存成至少 2 倍密度的小圖，縮放移動都不糊；(l,t) 是原點左方與上方的留白 */
    function keep(key, g, w, h, l, t, kx, ky, paint) {
      let e = cache.get(key);
      if (!e) { const d = Math.max(2, D); e = document.createElement('canvas'); e.width = Math.ceil(w * d); e.height = Math.ceil(h * d); const q = e.getContext('2d'); q.scale(d, d); q.translate(l, t); paint(q); e.d = d; cache.set(key, e); }
      g.drawImage(e, -l * kx, -t * ky, e.width / e.d * kx, e.height / e.d * ky);
    }
    const drawItem = (k, X, Y, s) => stick(k + Math.round(s * 4), X, Y, s * 1.5, s * 1.5, s * 0.75, s * 0.75, g => Art.item(g, k, 0, 0, s));
    const drawBlock = (map, q) => { const r = q.r * ts; stick(map + q.id % 12 + '|' + q.r, sx(q.x), sy(q.y), r * 3.2 + ts * 0.4, r * 4.6 + ts * 0.4, r * 1.6, r * 3.2, g => Scene.block(g, map, 0, 0, r, q.id % 12, ts)); };
    /** 名牌：設定字型與量字寬很貴，所以整塊畫一次存起來 */
    function tag(s, team, me, X, Y) {
      const size = Math.max(12, Math.min(15, ts * 0.32)), key = s + '|' + size, set = g => { g.font = '700 ' + size + 'px ' + (font = font || getComputedStyle(cv).fontFamily); };
      let w = widths.get(key); if (!w) { set(c); widths.set(key, w = Math.ceil(c.measureText(s).width) + 14); }
      stick('n' + team + me + key, X, Y, w + 4, 24, w / 2 + 2, 12, g => {
        g.fillStyle = 'rgba(58,38,54,.72)'; g.beginPath(); g.roundRect(-w / 2, -10, w, 20, 9); g.fill(); g.strokeStyle = me ? '#fff8ea' : Art.TEAM[team].flag; g.lineWidth = 1.5; g.stroke();
        set(g); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff8ea'; g.fillText(s, 0, 1);
      });
    }
    /** 地面畫在比畫面大一圈的底圖上，鏡頭走出範圍才重畫 */
    function floor(map) {
      const m = MARGIN * ts, w = W + m * 2, h = H + m * 2, key = [map, ts, W, H, D, off].join();
      const still = cacheTs === ts;
      if (!still) return false;
      if (land.key !== key || Math.abs(cam.x - land.x) > MARGIN - 0.6 || Math.abs(cam.y - land.y) * FLAT > MARGIN - 0.6) {
        const pw = Math.ceil(w * D), ph = Math.ceil(h * D); if (land.cv.width !== pw || land.cv.height !== ph) { land.cv.width = pw; land.cv.height = ph; }
        land.key = key; land.x = cam.x; land.y = cam.y;
        const g = land.cv.getContext('2d'), nx = x => (x - land.x) * ts + W / 2 + off + m, ny = y => (y - land.y) * ts * FLAT + H / 2 + m;
        g.setTransform(D, 0, 0, D, 0, 0); g.fillStyle = Scene.get(map).ground; g.fillRect(0, 0, w + 1, h + 1);
        Scene.ground(g, map, { sx: nx, sy: ny, ts, x0: Math.floor(land.x - (W / 2 + off) / ts - MARGIN) - 1, x1: Math.ceil(land.x + (W / 2 - off) / ts + MARGIN) + 1, y0: Math.floor(land.y - (H / 2 / ts + MARGIN) / FLAT) - 1, y1: Math.ceil(land.y + (H / 2 / ts + MARGIN) / FLAT) + 2 });
      }
      c.drawImage(land.cv, Math.round(((land.x - cam.x) * ts - m) * D) / D, Math.round(((land.y - cam.y) * ts * FLAT - m) * D) / D, land.cv.width / D, land.cv.height / D);
      return true;
    }
    let zoom = 0;     /* left：左側資訊欄占的寬度，鏡頭往右讓開 */

    function resize() {
      /* 量尺寸會強迫瀏覽器重新排版，每 0.2 秒量一次就夠 */
      const now = performance.now(); if (!boxW || now - boxAt > 200) { boxAt = now; boxW = cv.clientWidth; boxH = cv.clientHeight; }
      const w = boxW, h = boxH, d = Math.min(o.dpr, root.devicePixelRatio || 1);
      if (!w || !h) return;
      const bw = Math.round(w * d), bh = Math.round(h * d);
      if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; }
      W = w; H = h; c.setTransform(d, 0, 0, d, 0, 0);
      const was = ts, wasD = D; D = d; ts = Math.max(24, Math.sqrt(W * H / (FLAT * VIEW_TILES))) * zoom;
      /* 大小連續兩格沒變才開始用快取 */
      if (ts !== was || D !== wasD) { cache.clear(); cacheTs = 0; } else cacheTs = ts;
    }
    const sx = x => (x - cam.x) * ts + W / 2 + off, sy = y => (y - cam.y) * ts * FLAT + H / 2;

    function effect(e, view) {
      if (e.t === 'use' && (e.k === 'bomb' || e.k === 'freeze')) {
        const team = view.players[e.p].team;
        fx.push({ k: e.k, x: e.x, y: e.y, t: 0, d: 0.55, team });
        if (e.k === 'bomb' && !o.reduce) {
          shake = 0.25;
          for (let i = 0; i < 22; i++) { const a = i * 2.4, r = 2 + noise(i, 3) * 3.5; fx.push({ k: 'drop', x: e.x, y: e.y, vx: Math.cos(a) * r, vy: Math.sin(a) * r, vz: 4 + noise(i, 9) * 4, z: 0.3, t: 0, d: 0.7, team, s: 0.08 + noise(i, 5) * 0.12 }); }
        }
      } else if (e.t === 'hit' && e.k === 'trap') { const p = view.players[e.p]; fx.push({ k: 'trap', x: p.rx, y: p.ry, t: 0, d: 0.5, team: view.players[e.by].team }); }
      else if (e.t === 'bounce') fx.push({ k: 'bounce', x: e.x, y: e.y, t: 0, d: 0.25 });
      else if (e.t === 'pop') fx.push({ k: 'burstBall', x: e.x, y: e.y, t: 0, d: 0.45, team: view.players[e.by].team });
      else if (e.t === 'use' && e.k === 'raid') fx.push({ k: 'plane', x: e.x, y: e.y, dx: e.dx, dy: e.dy, t: 0, d: 2.4, team: view.players[e.p].team });
      else if (e.t === 'blast') {
        const team = view.players[e.by].team; fx.push({ k: 'blast', x: e.x, y: e.y, t: 0, d: 0.5, team });
        if (!o.reduce) { shake = Math.max(shake, 0.12); for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 2 + noise(i, 3) * 2.5; fx.push({ k: 'drop', x: e.x, y: e.y, vx: Math.cos(a) * r, vy: Math.sin(a) * r, vz: 3.5 + noise(i, 9) * 3, z: 0.3, t: 0, d: 0.6, team, s: 0.08 + noise(i, 5) * 0.1 }); } }
      } else if (e.t === 'burst') fx.push({ k: 'burst', x: e.x, y: e.y, t: 0, d: 0.5, team: view.players[e.by].team });
      else if (e.t === 'pick') fx.push({ k: 'pop', p: e.p, t: 0, d: 0.6, item: e.k });
    }
    function reset() { boxW = 0; fx = []; flying.clear(); shake = 0; cam.ready = false; layer.reset(); }

    /** view：遊戲狀態；me：自己的席位（觀戰為 -1）；follow：鏡頭跟隨的席位 */
    function draw(view, me, follow, time, dt, nameOf) {
      zoom = zoom && !o.reduce && Math.abs(o.zoom - zoom) > 0.003 ? zoom + (o.zoom - zoom) * (1 - Math.exp(-dt * 12)) : o.zoom;
      resize();
      if (!W) return;
      const f = view.players[follow] || view.players[0];
      if (!cam.ready || Math.hypot(f.rx - cam.x, f.ry - cam.y) > 14) { cam.x = f.rx; cam.y = f.ry; cam.ready = true; }
      const k = 1 - Math.exp(-dt * 9); cam.x += (f.rx - cam.x) * k; cam.y += (f.ry - cam.y) * k;
      off += (o.left / 2 - off) * (o.reduce || Math.abs(o.left / 2 - off) < 0.5 ? 1 : k);
      shake = Math.max(0, shake - dt);
      c.save();
      if (shake) c.translate(Math.sin(time * 90) * shake * 14, Math.cos(time * 70) * shake * 10);
      const x0 = Math.floor(cam.x - (W / 2 + off) / ts) - 1, x1 = Math.ceil(cam.x + (W / 2 - off) / ts) + 1;
      const y0 = Math.floor(cam.y - H / 2 / ts / FLAT) - 1, y1 = Math.ceil(cam.y + H / 2 / ts / FLAT) + 2;

      if (!floor(view.map)) { c.fillStyle = Scene.get(view.map).ground; c.fillRect(-20, -20, W + 40, H + 40); Scene.ground(c, view.map, { sx, sy, ts, x0, x1, y0, y1 }); }
      /* 畫面外的角色與物件不用畫 */
      const seen = (x, y, m) => x > x0 - m && x < x1 + m && y > y0 - m && y < y1 + m + 1;

      /* 顏料：先畫深色厚度，再畫表面 */
      const st = view.canvas.strokes; layer.sync(st);
      const parts = [];
      for (let cy = Math.floor(y0 / R.CHUNK); cy <= Math.floor(y1 / R.CHUNK); cy++) for (let cx = Math.floor(x0 / R.CHUNK); cx <= Math.floor(x1 / R.CHUNK); cx++) { const e = layer.get(cx, cy, st); if (e) parts.push([e, Math.round(sx(cx * R.CHUNK)), Math.round(sy(cy * R.CHUNK)), Math.round(sx((cx + 1) * R.CHUNK)), Math.round(sy((cy + 1) * R.CHUNK))]); }
      for (const [e, a, b, a2, b2] of parts) c.drawImage(e.dark, a, b + Math.round(ts * 0.11), a2 - a, b2 - b);
      for (const [e, a, b, a2, b2] of parts) c.drawImage(e.main, a, b, a2 - a, b2 - b);
      layer.sweep();

      /* 範圍特效（貼地） */
      for (const e of fx) if (RING[e.k]) {
        const q = e.t / e.d, r = RING[e.k][0] * ts * (1 - Math.pow(1 - q, 3));
        c.globalAlpha = 1 - q; c.lineWidth = ts * 0.24 * (1 - q) + 1; c.strokeStyle = RING[e.k][1] || Art.TEAM[e.team].light;
        c.beginPath(); c.ellipse(sx(e.x), sy(e.y), r, r * FLAT, 0, 0, 7); c.stroke();
        c.globalAlpha = (1 - q) * 0.25; c.fillStyle = c.strokeStyle; c.fill(); c.globalAlpha = 1;
      }

      /* 拿著炸彈、冰凍或空襲時，地上用虛線標出會打到的範圍（空襲是隨機砸在圈內） */
      const mine = view.players[me];
      if (mine && !mine.gone && (mine.item === 'bomb' || mine.item === 'freeze' || mine.item === 'raid')) {
        const q = { bomb: R.BOMB_R, freeze: R.FREEZE_R, raid: R.RAID_FAR }[mine.item] * ts; c.save(); c.lineWidth = 3; c.setLineDash([12, 9]); c.lineDashOffset = -time * 18;
        c.beginPath(); c.ellipse(sx(mine.rx), sy(mine.ry), q, q * FLAT, 0, 0, 7); c.fillStyle = 'rgba(255,255,255,.12)'; c.fill(); c.strokeStyle = 'rgba(58,38,54,.5)'; c.stroke(); c.lineDashOffset += 3; c.strokeStyle = '#fff'; c.stroke(); c.restore();
      }

      /* 空襲：落點警示圈，越接近落下填得越滿 */
      for (const b of view.raids) {
        const X = sx(b.x), Y = sy(b.y), q = R.RAID_R * ts, k = Math.max(0, Math.min(1, 1 - b.t / (R.RAID_WARN + R.RAID_N * R.RAID_STEP))), T = Art.TEAM[b.team];
        c.save(); c.globalAlpha = 0.4; c.fillStyle = T.light; c.beginPath(); c.ellipse(X, Y, q * k, q * k * FLAT, 0, 0, 7); c.fill(); c.globalAlpha = 1;
        c.lineWidth = 6; c.strokeStyle = '#fff'; c.beginPath(); c.ellipse(X, Y, q, q * FLAT, 0, 0, 7); c.stroke(); c.lineWidth = 3; c.setLineDash([10, 7]); c.strokeStyle = T.deep; c.stroke(); c.restore();
      }
      /* 拿著彈跳球時，用虛線預覽前 1.2 秒的反彈路線 */
      if (mine && !mine.gone && mine.item === 'ball') {
        const b = { x: mine.rx, y: mine.ry, dx: mine.fx, dy: mine.fy, team: mine.team };
        c.save(); c.lineWidth = 3; c.lineJoin = 'round'; c.setLineDash([12, 9]); c.lineDashOffset = -time * 18; c.beginPath(); c.moveTo(sx(b.x), sy(b.y));
        for (let i = 0; i < 36; i++) { R.rollBall(view, b, R.DT, false); c.lineTo(sx(b.x), sy(b.y)); }
        c.strokeStyle = 'rgba(58,38,54,.5)'; c.stroke(); c.lineDashOffset += 3; c.strokeStyle = '#fff'; c.stroke(); c.restore();
      }

      /* 拿著換色彈時，用虛線指出會飛到哪裡 */
      if (mine && !mine.gone && mine.item === 'shot') {
        const d = R.SHOT_RANGE;
        const X = sx(mine.rx + mine.fx * d), Y = sy(mine.ry + mine.fy * d), q = R.SHOT_R * ts;
        c.save(); c.lineWidth = 3; c.setLineDash([12, 9]); c.lineDashOffset = -time * 18; c.beginPath(); c.moveTo(sx(mine.rx), sy(mine.ry)); c.lineTo(X, Y); c.moveTo(X + q, Y); c.ellipse(X, Y, q, q * FLAT, 0, 0, 7);
        c.strokeStyle = 'rgba(58,38,54,.5)'; c.stroke(); c.lineDashOffset += 3; c.strokeStyle = '#fff'; c.stroke(); c.restore();
      }

      /* 由遠到近畫障礙物、道具、角色 */
      const list = [];
      for (let cy = Math.floor(y0 / R.CHUNK); cy <= Math.floor(y1 / R.CHUNK); cy++) for (let cx = Math.floor(x0 / R.CHUNK); cx <= Math.floor(x1 / R.CHUNK); cx++) for (const q of R.rocksIn(view, cx, cy)) list.push({ y: q.y, d: () => drawBlock(view.map, q) });
      for (const i of view.items) if (seen(i.x, i.y, 1)) list.push({ y: i.y, d: () => {
        const X = sx(i.x), Y = sy(i.y), hop = o.reduce ? 0 : Math.sin(time * 3.2 + i.id) * ts * 0.07;
        const g = o.reduce ? 0.62 : 0.6 + Math.sin(time * 4 + i.id) * 0.06;     /* 發亮的底盤，遠遠就看得出可以撿 */
        c.fillStyle = 'rgba(255,244,190,.75)'; c.strokeStyle = '#ffc52e'; c.lineWidth = Math.max(2, ts * 0.06); c.beginPath(); c.ellipse(X, Y + ts * 0.1, ts * g, ts * g * 0.62, 0, 0, 7); c.fill(); c.stroke();
        c.fillStyle = 'rgba(58,38,54,.25)'; c.beginPath(); c.ellipse(X, Y + ts * 0.12, ts * 0.3, ts * 0.13, 0, 0, 7); c.fill();
        drawItem(i.k, X, Y - ts * 0.32 - hop, ts * 1.02);
      } });
      /* 泡泡陷阱：自己隊的清楚，對手的比較淡，要留意才看得到 */
      const side = mine ? mine.team : -1;
      for (const id of [...flying.keys()]) if (!view.shots.some(b => b.id === id) && !view.balls.some(b => b.id === id)) flying.delete(id);
      for (const b of view.balls) {
        const q = flying.get(b.id) || { x: b.x, y: b.y }; flying.set(b.id, q);
        q.x += b.dx * R.BALL_SPEED * dt; q.y += b.dy * R.BALL_SPEED * dt; const k = 1 - Math.exp(-dt * 12); q.x += (b.x - q.x) * k; q.y += (b.y - q.y) * k;
        list.push({ y: q.y, d: () => {
          const X = sx(q.x), Y = sy(q.y), hop = o.reduce ? 0.25 : 0.15 + Math.abs(Math.sin(time * 9 + b.id)) * 0.55;
          c.fillStyle = 'rgba(58,38,54,.28)'; c.beginPath(); c.ellipse(X, Y, ts * 0.32, ts * 0.16, 0, 0, 7); c.fill();
          Art.ball(c, X, Y - ts * (0.3 + hop), ts * 0.36, b.team, o.reduce ? 0 : time * 8);
        } });
      }
      for (const b of view.shots) {
        const q = flying.get(b.id) || { x: b.x, y: b.y }; flying.set(b.id, q);
        q.x += b.dx * R.SHOT_SPEED * dt; q.y += b.dy * R.SHOT_SPEED * dt; const k = 1 - Math.exp(-dt * 10); q.x += (b.x - q.x) * k; q.y += (b.y - q.y) * k;
        list.push({ y: q.y + 2, d: () => {
          const X = sx(q.x), Y = sy(q.y), T = Art.TEAM[b.team];
          c.fillStyle = 'rgba(58,38,54,.25)'; c.beginPath(); c.ellipse(X, Y, ts * 0.26, ts * 0.13, 0, 0, 7); c.fill();
          for (let i = 3; i > 0; i--) { c.fillStyle = T.light; c.beginPath(); c.arc(X - b.dx * ts * 0.3 * i, Y - ts * 1.1 - b.dy * FLAT * ts * 0.3 * i, ts * (0.28 - i * 0.055), 0, 7); c.fill(); }
          Art.item(c, 'shot', X, Y - ts * 1.1, ts * 0.95);
        } });
      }
      for (const t of view.traps) if (seen(t.x, t.y, 1)) list.push({ y: t.y, d: () => {
        const X = sx(t.x), Y = sy(t.y), q = ts * (0.4 + (o.reduce ? 0 : Math.sin(time * 2.6 + t.id) * 0.02));
        c.save(); c.globalAlpha = side < 0 || t.team === side ? 1 : 0.5;
        c.fillStyle = 'rgba(58,38,54,.2)'; c.beginPath(); c.ellipse(X, Y + ts * 0.1, q, q * 0.45, 0, 0, 7); c.fill();
        Art.bubble(c, X, Y - q * 0.7, q, Art.TEAM[t.team].main); c.restore();
      } });
      for (const p of view.players) if (!p.gone && seen(p.rx, p.ry, 2)) list.push({ y: p.ry, d: () => {
        const big = p.giant > 0 ? 1.6 : 1; p.rs = p.rs && !o.reduce ? p.rs + (big - p.rs) * (1 - Math.exp(-dt * 10)) : big; if (Math.abs(p.rs - big) < 0.01) p.rs = big;     /* 變大變小有過程 */
        const up = p.bubble > 0 ? ts * (0.3 + (o.reduce ? 0 : Math.sin(time * 5) * 0.06)) : 0;
        const X = sx(p.rx), Y = sy(p.ry) + ts * 0.18 - up, moving = !p.bubble && Math.hypot(p.vx, p.vy) > 0.3;
        if (p.slot === me) { c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.ellipse(X, Y + up, ts * 0.52 * p.rs, ts * 0.27 * p.rs, 0, 0, 7); c.stroke(); }
        if (p.dash > 0) { c.fillStyle = 'rgba(255,255,255,.4)'; for (let i = 1; i < 4; i++) { c.beginPath(); c.ellipse(X - p.fx * ts * 0.4 * i, Y - p.fy * ts * 0.3 * i - ts * 0.2, ts * 0.17 / i + 2, ts * 0.12 / i + 2, 0, 0, 7); c.fill(); } }
        Art.monster(c, X, Y, ts * 1.18 * p.rs, p.look, p.team, { fx: p.fx, fy: p.fy, walk: moving ? time * (p.dash > 0 ? 18 : 12) + p.slot : 0, stun: p.stun > 0, frozen: p.frozen > 0, immune: p.immune > 0, t: time + p.slot * 0.4, keep: cacheTs === ts && p.rs === big && !(p.stun > 0) ? keep : null });
        if (p.bubble > 0) Art.bubble(c, X, Y - ts * 0.55, ts * 0.92, '#e58ac8');
      } });
      list.sort((a, b) => a.y - b.y);
      for (const it of list) it.d();

      for (const e of fx) if (e.k === 'drop') { c.fillStyle = Art.TEAM[e.team].main; c.beginPath(); c.arc(sx(e.x), sy(e.y) - e.z * ts * 0.5, e.s * ts, 0, 7); c.fill(); }
      else if (e.k === 'pop') { const p = view.players[e.p], q = e.t / e.d; c.globalAlpha = 1 - q; Art.item(c, e.item, sx(p.rx), sy(p.ry) - ts * (1.3 + q * 0.5), ts * 0.6); c.globalAlpha = 1; }

      for (const b of view.raids) if (b.t < 0.4) { const X = sx(b.x), Y = sy(b.y) - b.t * ts * 11; Art.item(c, 'bomb', X, Y, ts * 0.9); }
      for (const e of fx) if (e.k === 'plane') {
        /* 飛機沿著面對的方向飛過頭頂 */
        const d = (e.t / e.d - 0.55) * 32, X = sx(e.x + e.dx * d), Y = sy(e.y + e.dy * d);
        c.fillStyle = 'rgba(58,38,54,.2)'; c.beginPath(); c.ellipse(X, Y, ts * 1.1, ts * 0.5, 0, 0, 7); c.fill();
        Art.plane(c, X, Y - ts * 3.4, ts * 3, e.team, Math.atan2(e.dy * FLAT, e.dx));
      }
      if (!o.reduce) Scene.air(c, view.map, time, W, H, cam, ts);

      /* 名牌 */
      if (nameOf) for (const p of view.players) if (!p.gone && seen(p.rx, p.ry, 3)) tag(nameOf(p), p.team, p.slot === me, sx(p.rx), sy(p.ry) + ts * 0.62);
      c.restore();
      edges(view, f);
      fx = fx.filter(e => { e.t += dt; if (e.k === 'drop') { e.x += e.vx * dt; e.y += e.vy * dt; e.vz -= 18 * dt; e.z = Math.max(0, e.z + e.vz * dt); } return e.t < e.d; });
    }

    /** 畫面外最近的兩位對手與最近的道具，用邊緣箭頭指出方向與距離 */
    function edges(view, f) {
      const top = Math.max(o.top, Math.min(118, H * 0.2)), bottom = H > 560 ? 150 : 40, side = 42;
      const out = [];
      const add = (x, y, draw) => { const X = sx(x), Y = sy(y); if (X < o.left || Y < 0 || X > W || Y > H) out.push({ X, Y, dist: Math.hypot(x - f.rx, y - f.ry), draw }); };
      for (const p of view.players) if (!p.gone && p.team !== f.team) add(p.rx, p.ry, (x, y) => stick('m' + p.look + p.team, x, y, 44, 48, 22, 32, g => Art.monster(g, 0, 13, 26, p.look, p.team, { t: 1 })));
      out.sort((a, b) => a.dist - b.dist); out.length = Math.min(out.length, 2);
      const it = view.items.slice().sort((a, b) => Math.hypot(a.x - f.rx, a.y - f.ry) - Math.hypot(b.x - f.rx, b.y - f.ry))[0];
      if (it && !f.item) add(it.x, it.y, (x, y) => drawItem(it.k, x, y, 24));
      const cx = (W + o.left) / 2, cy = (top + H - bottom) / 2, hw = (W - o.left) / 2 - side, hh = (H - top - bottom) / 2 - 38;
      const used = [];
      for (const e of out) {
        const dx = e.X - cx, dy = e.Y - cy, m = Math.min(hw / Math.abs(dx || 1e-6), hh / Math.abs(dy || 1e-6));
        const a = Math.atan2(dy, dx); let x = cx + dx * m, y = cy + dy * m;
        /* 避開右上角的小地圖與縮放鈕，彼此也不重疊 */
        if (x > W - o.corner[0] - 24 && y < o.corner[1] + 24) y = o.corner[1] + 24;
        while (used.some(u => Math.hypot(u[0] - x, u[1] - y) < 42)) y += 43;
        used.push([x, y]);
        c.save(); c.fillStyle = '#fff8ea'; c.strokeStyle = Art.INK; c.lineWidth = 2.5;
        c.save(); c.translate(x, y); c.rotate(a); c.beginPath(); c.moveTo(29, 0); c.lineTo(17, -9); c.lineTo(17, 9); c.closePath(); c.fillStyle = Art.INK; c.fill(); c.restore();
        c.beginPath(); c.arc(x, y, 19, 0, 7); c.fillStyle = '#fff8ea'; c.fill(); c.stroke();
        e.draw(x, y);
        c.restore();
      }
    }

    return { draw, effect, reset, opts: o, /** 畫面目前看到的世界大小 */ box: () => ({ w: (W - o.left) / ts, h: H / ts / FLAT }) };
  }

  /** 場景物件的小圖：和場上同一個造型，畫一次就留著縮小用 */
  const props = new Map();
  function prop(map, b) {
    const big = b.r >= 0.9, key = map + (b.id % 12) + big; let e = props.get(key);
    if (!e) { e = document.createElement('canvas'); e.width = 72; e.height = 96; const c = e.getContext('2d'); Scene.block(c, map, 36, 72, 22, b.id % 12, big ? 22 : 40); props.set(key, e); }
    return e;
  }
  /** 小地圖上的場景物件：樹樁、沙堡、雪人等，縮小但仍認得出來 */
  function rocks(c, view, X, Y, k, bx0, bx1, by0, by1) {
    const list = [];
    for (let q = Math.floor(by0 / R.CHUNK); q <= Math.floor(by1 / R.CHUNK); q++) for (let p = Math.floor(bx0 / R.CHUNK); p <= Math.floor(bx1 / R.CHUNK); p++) list.push(...R.rocksIn(view, p, q));
    list.sort((a, b) => a.y - b.y);
    for (const b of list) { const r = Math.max(3.4, Math.min(14, b.r * k * 1.3)), z = r / 22; c.drawImage(prop(view.map, b), X(b.x) - 36 * z, Y(b.y) - 72 * z, 72 * z, 96 * z); }
  }
  /* 對局中用畫面上平滑過的位置，結算與分享圖用規則裡的位置 */
  const px = p => (p.rx == null ? p.x : p.rx), py = p => (p.ry == null ? p.y : p.ry);
  /** 小地圖頭像：畫一次就留著用；朝向只分左、中、右 */
  const heads = new Map();
  function head(p, me, z) {
    const f = Math.round(p.fx), key = p.look + p.team + (me ? 1 : 0) + f; let e = heads.get(key);
    if (!e) {
      const S = z * 2 + 6, o = S / 2, D = Math.max(1, Math.min(2, root.devicePixelRatio || 1)); e = document.createElement('canvas'); e.width = e.height = S * D; heads.set(key, e);
      const c = e.getContext('2d'); c.scale(D, D); c.fillStyle = me ? '#fff' : Art.TEAM[p.team].light; c.strokeStyle = Art.TEAM[p.team].deep; c.lineWidth = me ? 2.5 : 1.8;
      c.beginPath(); /* 外框形狀也分隊：圓、方、菱形、六角 */
      if (p.team === 0) c.arc(o, o, z, 0, 7); else if (p.team === 1) c.roundRect(o - z, o - z, z * 2, z * 2, 5); else { const n = p.team === 2 ? 4 : 6, q = p.team === 2 ? z * 1.22 : z * 1.1; for (let i = 0; i < n; i++) c.lineTo(o + Math.cos(i * 2 * Math.PI / n) * q, o + Math.sin(i * 2 * Math.PI / n) * q); c.closePath(); }
      c.fill(); c.stroke();
      Art.monster(c, o, o + z * 0.72, z * 1.55, p.look, p.team, { fx: f, fy: 0, t: 1 });
    }
    return e;
  }
  const dots = new Map();
  const dot = k => { let e = dots.get(k); if (!e) dots.set(k, e = Art.canvas(16, (c, s) => Art.item(c, k, s / 2, s / 2, 11))); return e; };
  /** 視野框、道具、玩家頭像；center 是跟隨的玩家（整張總覽時為 null） */
  function marks(c, view, center, X, Y, k, w, h, box) {
    const scene = Scene.get(view.map);
    if (center && box) { c.strokeStyle = scene.dark ? 'rgba(255,255,255,.75)' : 'rgba(58,38,54,.5)'; c.lineWidth = 1.5; c.beginPath(); c.roundRect(X(px(center)) - box.w * k / 2, Y(py(center)) - box.h * k / 2, box.w * k, box.h * k, 5); c.stroke(); }
    if (center) for (const it of view.items) { const x = X(it.x), y = Y(it.y); if (x > 4 && y > 4 && x < w - 4 && y < h - 4) { c.fillStyle = '#ffd34d'; c.strokeStyle = Art.INK; c.lineWidth = 1; c.beginPath(); c.arc(x, y, 7, 0, 7); c.fill(); c.stroke(); c.drawImage(dot(it.k), x - 8, y - 8, 16, 16); } }
    /* 玩家：小怪獸頭像，自己最大、有白圈；超出範圍的貼在邊緣 */
    const list = view.players.filter(p => !p.gone).sort((a, b) => (center && a.slot === center.slot) - (center && b.slot === center.slot) || py(a) - py(b));
    for (const p of list) {
      const me = center && center.slot === p.slot, z = me ? 13 : 10, x = Math.max(z + 2, Math.min(w - z - 2, X(px(p)))), y = Math.max(z + 2, Math.min(h - z - 2, Y(py(p))));
      c.drawImage(head(p, me, z), x - z - 3, y - z - 3, z * 2 + 6, z * 2 + 6);
    }
  }

  /** 對局中的小地圖：底圖約每 0.18 秒只補上新顏料，每一格再依角色位置平移並畫上頭像，所以移動是連續的 */
  function radar(cv) {
    const layer = paintLayer(8), base = document.createElement('canvas'), b = base.getContext('2d'), PAD = 5;
    let at = null, age = 0, lw = 0, lh = 0, sizeT = 0;
    function rebuild(view, cx, cy, k, w, h, d) {
      const bw = w + PAD * 2 * k, bh = h + PAD * 2 * k, pw = Math.ceil(bw * d), ph = Math.ceil(bh * d);
      if (base.width !== pw || base.height !== ph) { base.width = pw; base.height = ph; }
      b.setTransform(d, 0, 0, d, 0, 0); b.fillStyle = Scene.get(view.map).ground; b.fillRect(0, 0, bw + 1, bh + 1);
      const X = x => (x - cx) * k + bw / 2, Y = y => (y - cy) * k + bh / 2;
      const x0 = Math.floor(cx - bw / 2 / k), x1 = Math.ceil(cx + bw / 2 / k), y0 = Math.floor(cy - bh / 2 / k), y1 = Math.ceil(cy + bh / 2 / k);
      Scene.ground(b, view.map, { sx: X, sy: Y, ts: k, x0, x1, y0, y1 }, true);
      const st = view.canvas.strokes, parts = []; layer.sync(st);
      const snap = v => Math.round(v * d) / d;
      for (let q = Math.floor(y0 / R.CHUNK); q <= Math.floor(y1 / R.CHUNK); q++) for (let p = Math.floor(x0 / R.CHUNK); p <= Math.floor(x1 / R.CHUNK); p++) { const e = layer.get(p, q, st); if (e) parts.push([e, snap(X(p * R.CHUNK)), snap(Y(q * R.CHUNK)), snap(X((p + 1) * R.CHUNK)), snap(Y((q + 1) * R.CHUNK))]); }
      for (const m of ['dark', 'main']) for (const [e, l, t, r, u] of parts) b.drawImage(e[m], l, t, r - l, u - t);
      layer.sweep();
      rocks(b, view, X, Y, k, x0, x1, y0, y1);
      at = { cx, cy, k, bw, bh, d }; age = 0;
    }
    const c = cv.getContext('2d', { alpha: false });
    return function (view, center, range, box, dt, slow) {
      const d = Math.min(2, root.devicePixelRatio || 1);
      if ((sizeT -= dt) <= 0) { sizeT = 0.25; lw = cv.clientWidth; lh = cv.clientHeight; }
      const w = lw, h = lh; if (!w) return;
      if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); at = null; }
      const cx = px(center), cy = py(center), k = Math.min(w, h) / range; age += dt;
      if (!at || age > (slow ? 0.35 : 0.18) || at.d !== d || k < at.k * 0.9 || k > at.k * 1.1 || Math.hypot(cx - at.cx, cy - at.cy) > PAD * 0.8) rebuild(view, cx, cy, k, w, h, d);
      const z = k / at.k; c.setTransform(d, 0, 0, d, 0, 0); c.fillStyle = Scene.get(view.map).ground; c.fillRect(0, 0, w, h);
      c.drawImage(base, 0, 0, at.bw * d, at.bh * d, w / 2 + (at.cx - cx) * k - at.bw * z / 2, h / 2 + (at.cy - cy) * k - at.bh * z / 2, at.bw * z, at.bh * z);
      marks(c, view, center, x => (x - cx) * k + w / 2, y => (y - cy) * k + h / 2, k, w, h, box);
    };
  }

  /** 整場總覽（結算與分享圖），縮放到剛好放下所有顏料 */
  function minimap(cv, view, size) {
    const d = size && size.d || Math.min(2, root.devicePixelRatio || 1), c = cv.getContext('2d');
    const w = size ? size.w : cv.clientWidth, h = size ? size.h : cv.clientHeight;
    if (!w) return;
    if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
    c.setTransform(d, 0, 0, d, 0, 0);
    const scene = Scene.get(view.map); c.fillStyle = scene.ground; c.fillRect(0, 0, w, h);
    const st = view.canvas.strokes, F = R.FIX;
    let a = Infinity, b = -Infinity, e = Infinity, g = -Infinity;
    for (let i = 0; i < st.length; i += 4) { a = Math.min(a, st[i + 1] / F); b = Math.max(b, st[i + 1] / F); e = Math.min(e, st[i + 2] / F); g = Math.max(g, st[i + 2] / F); }
    if (a === Infinity) { a = -8; b = 8; e = -5; g = 5; }
    const cx = (a + b) / 2, cy = (e + g) / 2, k = Math.min(w / (b - a + 2), h / (g - e + 2), 20);   /* 只框有塗色範圍，裁掉空白放大 */
    const X = x => (x - cx) * k + w / 2, Y = y => (y - cy) * k + h / 2;
    const bx0 = Math.floor(cx - w / 2 / k), bx1 = Math.ceil(cx + w / 2 / k), by0 = Math.floor(cy - h / 2 / k), by1 = Math.ceil(cy + h / 2 / k), wide = (bx1 - bx0) * (by1 - by0) > 60000;
    if (!wide) Scene.ground(c, view.map, { sx: X, sy: Y, ts: k, x0: bx0, x1: bx1, y0: by0, y1: by1 }, true);
    const u = Math.max(1, w / 520), edge = 3 * u, least = 2.6 * u;   /* 縮圖線條加粗 */      /* 分享圖比較大，邊框與擺設跟著放大 */
    /* 顏料各畫在透明圖層：full＝整片輪廓（白邊與影子），main＝各隊顏色 */
    function sheet(grow, color) {
      const q = document.createElement('canvas'), l = q.getContext('2d'); q.width = cv.width; q.height = cv.height; l.scale(d, d);
      let code = -1; const seen = new Set(); l.fillStyle = color; l.beginPath();
      for (let i = 0; i < st.length; i += 4) {
        const x = X(st[i + 1] / F), y = Y(st[i + 2] / F), r = Math.max(least, st[i + 3] / F * k) + grow;
        if (x < -r || y < -r || x > w + r || y > h + r) continue;
        if (color) { const key = Math.round(x * 2) * 65536 + Math.round(y * 2) * 16 + Math.min(15, Math.round(r)); if (seen.has(key)) continue; seen.add(key); }     /* 輪廓只有一種顏色，重疊的不用再畫 */
        if (!color && st[i] !== code) { if (code >= 0) l.fill(); code = st[i]; l.fillStyle = Art.TEAM[R.codeTeam(code)].main; l.beginPath(); }
        l.moveTo(x + r, y); l.arc(x, y, r, 0, 7);
      }
      l.fill(); return q;
    }
    const full = sheet(edge, '#fffaf0');
    if (!wide) decor(c, view, X, Y, k, bx0, bx1, by0, by1, full, d, u);
    c.save(); c.shadowColor = 'rgba(58,38,54,.38)'; c.shadowOffsetY = 3 * u * d; c.shadowBlur = 3 * u * d; c.drawImage(full, 0, 0, w, h); c.restore();
    c.drawImage(sheet(0.9 * u, ''), 0, 0, w, h);
  }
  /** 總覽的擺設：縮很小時只在空地上稀疏點綴，不蓋住顏料 */
  function decor(c, view, X, Y, k, x0, x1, y0, y1, full, d, u) {
    const W = full.width, H = full.height, px = full.getContext('2d').getImageData(0, 0, W, H).data, list = [], used = [];
    const free = (x, y) => { const p = Math.round(x * d), q = Math.round(y * d); return p < 0 || q < 0 || p >= W || q >= H || !px[(q * W + p) * 4 + 3]; };
    for (let q = Math.floor(y0 / R.CHUNK); q <= Math.floor(y1 / R.CHUNK); q++) for (let p = Math.floor(x0 / R.CHUNK); p <= Math.floor(x1 / R.CHUNK); p++) list.push(...R.rocksIn(view, p, q));
    for (const b of list.sort((m, n) => n.r - m.r || noise(m.id, 7) - noise(n.id, 7))) {
      const r = Math.max(9 * u, Math.min(14 * u, b.r * k * 1.3)), x = X(b.x), y = Y(b.y);
      if (used.some(e => Math.hypot(e.x - x, (e.y - y) * 1.2) < 74 * u)) continue;
      let ok = true; for (let i = -1; i < 2 && ok; i++) for (let j = -3; j < 2; j++) if (!free(x + i * r * 1.2, y + j * r * 0.75)) { ok = false; break; }
      if (ok) used.push({ x, y, r, b });
    }
    for (const { x, y, r, b } of used.sort((m, n) => m.y - n.y)) { const z = r / 22; c.drawImage(prop(view.map, b), x - 36 * z, y - 72 * z, 72 * z, 96 * z); }
  }

  root.Render = { create, minimap, radar };
})(typeof self !== 'undefined' ? self : this);
