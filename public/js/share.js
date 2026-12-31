/* ===== share.js — 結算「分享結果」：用本局真正的結果畫成 PNG，只提供分享圖片與下載 ===== */
(function (root) {
  'use strict';
  const U = root.UI, Art = root.Art, { h, T } = U;
  let run = 0;

  /* 版面由上到下：標題與吉祥物 → 各隊佔比 → 整張畫布 → 排名（人多時分兩欄）→ 網址 */
  function draw(o) {
    const W = 1080, X = 64, BW = W - X * 2, all = o.res.players.slice().sort((p, q) => q.painted - p.painted);
    const cols = all.length > 6 ? 2 : 1, per = Math.ceil(all.length / cols), RH = 72, many = o.sh.length > 2;
    const yBar = 262, yMap = yBar + 146, mapH = 470, yList = yMap + mapH + 34, H = yList + per * RH + 104;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const c = cv.getContext('2d'), font = getComputedStyle(document.body).fontFamily;
    const f = (w, s) => { c.font = w + ' ' + s + 'px ' + font; };
    const fit = (s, max) => { if (c.measureText(s).width <= max) return s; const a = Array.from(s); while (a.length && c.measureText(a.join('') + '…').width > max) a.pop(); return a.join('') + '…'; };
    const box = (x, y, w, h, r, fill) => { c.fillStyle = fill; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); };
    const blob = (x, y, r, fill) => { c.fillStyle = fill; c.beginPath(); for (const [a, b, k] of [[0, 0, 1], [0.8, 0.35, 0.62], [-0.72, 0.42, 0.55], [0.25, -0.75, 0.5]]) { c.moveTo(x + a * r + k * r, y + b * r); c.arc(x + a * r, y + b * r, k * r, 0, 7); } c.fill(); };
    c.textBaseline = 'middle';
    /* 底色是獲勝隊伍的顏色，四角潑上其他隊的顏料 */
    const win = o.res.winner, base = win >= 0 ? win : o.sh[0].t, rest = o.sh.map(q => q.t).filter(t => t !== base);
    c.fillStyle = win >= 0 ? Art.TEAM[win].flag : '#75566f'; c.fillRect(0, 0, W, H);
    [[W - 30, 40, 120], [20, H - 60, 130], [W - 10, H - 250, 90]].forEach(([x, y, r], i) => blob(x, y, r, Art.TEAM[rest[i % rest.length]].main));
    c.fillStyle = 'rgba(58,38,54,.22)'; c.beginPath(); c.roundRect(28, 38, W - 56, H - 66, 48); c.fill();
    box(28, 28, W - 56, H - 66, 48, '#fff6e6');
    /* 標題 */
    const hero = o.res.players[Math.max(0, o.me >= 0 ? o.me : o.res.mvp)];
    c.textAlign = 'left'; c.fillStyle = '#75566f'; f(800, 32); c.fillText(T('title'), X, 88);
    c.fillStyle = Art.INK; f(900, 76); c.fillText(fit(T(o.title), BW - 210), X, 160);
    c.fillStyle = '#75566f'; f(700, 26); c.fillText(T('map.' + o.res.map) + '　' + T('sec', { n: o.res.timeLimit }), X, 222);
    blob(W - X - 96, 158, 74, Art.TEAM[hero.team].light); Art.monster(c, W - X - 92, 222, 158, hero.look, hero.team, { happy: true, t: 1 });
    /* 各隊佔比：寬度照比例，最窄也放得下數字；獲勝隊伍有星星 */
    const gap = 8, low = many ? 0.2 : 0.24, grow = o.sh.map(q => Math.max(low, q.v)), sum = grow.reduce((a, b) => a + b, 0), room = BW - gap * (o.sh.length - 1);
    let x = X;
    o.sh.forEach((q, i) => {
      const w = grow[i] / sum * room, T0 = Art.TEAM[q.t]; box(x, yBar, w, 116, 26, T0.dark); box(x, yBar, w, 108, 26, T0.flag);
      c.fillStyle = Art.INK; f(900, many ? 42 : 52); c.fillText(o.pct(q.v), x + 20, yBar + 42);
      f(800, 25); c.fillText(fit(T('team.' + q.t), w - 34), x + 20, yBar + 82);
      if (q.t === win) { const sx = x + w - 28, sy = yBar + 82; if (w > 190 || !many) { c.fillStyle = '#fff6e6'; c.strokeStyle = Art.INK; c.lineWidth = 3; c.lineJoin = 'round'; c.beginPath(); for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5 - Math.PI / 2, r = k % 2 ? 7.5 : 16; c.lineTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r); } c.closePath(); c.fill(); c.stroke(); } }
      x += w + gap;
    });
    /* 整張畫布 */
    const mini = document.createElement('canvas'); root.Render.minimap(mini, o.map, { w: BW, h: mapH, d: 1 });
    box(X, yMap + 6, BW, mapH, 34, '#d9c19d');
    c.save(); c.beginPath(); c.roundRect(X, yMap, BW, mapH, 34); c.clip(); c.drawImage(mini, X, yMap); c.restore();
    /* 排名：底色是隊伍的淺色，自己有深色外框 */
    const cg = 14, cw = (BW - cg * (cols - 1)) / cols;
    all.forEach((p, i) => {
      const rx = X + Math.floor(i / per) * (cw + cg), ry = yList + i % per * RH, h = RH - 10, no = 1 + all.filter(q => o.area(q.painted) > o.area(p.painted)).length;
      box(rx, ry, cw, h, 20, ['#ffd9bb', '#c4ece7', '#e2d3fa', '#fdeab0'][p.team]);
      if (p.slot === o.me) { c.strokeStyle = Art.INK; c.lineWidth = 4; c.beginPath(); c.roundRect(rx + 2, ry + 2, cw - 4, h - 4, 18); c.stroke(); }
      c.fillStyle = Art.INK; c.textAlign = 'center'; f(900, 25); c.fillText(String(no), rx + 32, ry + h / 2 + 1);
      Art.monster(c, rx + 82, ry + h - 6, 46, p.look, p.team, { t: 1 });
      c.fillStyle = Art.INK; c.textAlign = 'right'; f(900, 30); const n = String(o.area(p.painted)), nw = c.measureText(n).width; c.fillText(n, rx + cw - 22, ry + h / 2 + 1);
      c.textAlign = 'left'; f(800, 27); c.fillText(fit(o.nameOf(p), cw - 116 - nw - 40), rx + 116, ry + h / 2 + 1);
    });
    c.fillStyle = '#75566f'; c.textAlign = 'center'; f(700, 25); c.fillText(fit(location.host + location.pathname.replace(/index\.html$/, ''), BW), W / 2, H - 76);
    return cv;
  }

  function open(o) {
    const my = ++run; let url = '', file = null;
    const img = h('img.share-img', { ta: 'share.alt', hidden: true }), tip = h('p.share-tip', { role: 'status', t: 'share.making' });
    const send = U.btn('share.image', () => {
      const n = root.navigator, data = { files: [file] };
      if (!n.share || !n.canShare || !n.canShare(data)) { U.setText(tip, 'share.unsupported'); return; }
      n.share(data).then(() => U.setText(tip, 'share.done')).catch(e => { if (!e || e.name !== 'AbortError') U.setText(tip, 'share.unsupported'); });
    }, 'main', { disabled: true });
    const save = U.btn('share.download', () => { const a = h('a', { href: url, download: file.name }); document.body.append(a); a.click(); a.remove(); }, '', { disabled: true });
    U.dialog('share.title', h('div.share', {}, img, tip), { foot: [send, save], onClose() { run++; if (url) URL.revokeObjectURL(url); } });
    setTimeout(() => {
      try {
        draw(o).toBlob(b => {
          if (my !== run) return;
          if (!b) { U.setText(tip, 'share.fail'); return; }
          file = new File([b], 'paint-turf.png', { type: 'image/png' }); url = URL.createObjectURL(b);
          img.src = url; img.hidden = false; send.disabled = save.disabled = false; U.setText(tip, 'share.ready');
        }, 'image/png');
      } catch (e) { U.setText(tip, 'share.fail'); }
    }, 30);
  }
  root.Share = { open };
})(typeof self !== 'undefined' ? self : this);
