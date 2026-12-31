/* ===== share.js — 結算「分享結果」：用本局真正的結果畫成 PNG，只提供分享圖片與下載 ===== */
(function (root) {
  'use strict';
  const U = root.UI, Art = root.Art, { h, T } = U;
  let run = 0;

  function draw(o) {
    const W = 1080, rows = o.res.players.length, listH = rows * 74, Hh = 150 + 130 + 440 + 40 + listH + 90;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = Hh;
    const c = cv.getContext('2d'), font = getComputedStyle(document.body).fontFamily;
    const f = (w, s) => { c.font = w + ' ' + s + 'px ' + font; };
    const fit = (s, max) => { if (c.measureText(s).width <= max) return s; const a = Array.from(s); while (a.length && c.measureText(a.join('') + '…').width > max) a.pop(); return a.join('') + '…'; };
    c.fillStyle = '#4a2f47'; c.fillRect(0, 0, W, Hh);
    c.fillStyle = '#fff6e6'; c.beginPath(); c.roundRect(28, 28, W - 56, Hh - 56, 44); c.fill();
    c.textBaseline = 'middle'; c.fillStyle = Art.INK;
    f(900, 34); c.textAlign = 'left'; c.fillText(T('title'), 70, 84);
    f(900, 60); c.fillText(T(o.title), 70, 144);
    Art.monster(c, W - 190, 170, 110, o.res.players[Math.max(0, o.me >= 0 ? o.me : o.res.mvp)].look, o.res.players[Math.max(0, o.me >= 0 ? o.me : o.res.mvp)].team, { happy: true, t: 1 });
    const a = Math.round(o.res.share[0] * 1000) / 1000, bw = W - 140, x0 = 70, y = 200, sp = Math.max(0.24, Math.min(0.76, a)) * bw;
    c.save(); c.beginPath(); c.roundRect(x0, y, bw, 96, 30); c.clip();
    c.fillStyle = Art.TEAM[0].dark; c.fillRect(x0, y, sp, 96); c.fillStyle = Art.TEAM[1].deep; c.fillRect(x0 + sp, y, bw - sp, 96); c.restore();
    c.fillStyle = '#fff'; f(900, 46); c.fillText(o.pct(a), x0 + 26, y + 38); c.textAlign = 'right'; c.fillText(o.pct(1 - a), x0 + bw - 26, y + 38);
    f(700, 24); c.fillText(T('team.1'), x0 + bw - 26, y + 76); c.textAlign = 'left'; c.fillText(T('team.0'), x0 + 26, y + 76);
    const mini = document.createElement('canvas'); root.Render.minimap(mini, o.map, null, 0, { w: bw, h: 420, d: 1 });
    c.save(); c.beginPath(); c.roundRect(x0, 324, bw, 420, 30); c.clip(); c.drawImage(mini, x0, 324); c.restore();
    let ry = 774;
    for (const p of o.res.players.slice().sort((p, q) => q.painted - p.painted)) {
      c.fillStyle = p.slot === o.me ? '#ffe3b0' : '#f3e6cf'; c.beginPath(); c.roundRect(x0, ry, bw, 64, 20); c.fill();
      Art.monster(c, x0 + 44, ry + 58, 48, p.look, p.team, { t: 1 });
      c.fillStyle = Art.INK; c.textAlign = 'left'; f(800, 28); c.fillText(fit(o.nameOf(p) + '　' + T('team.' + p.team), 560), x0 + 84, ry + 34);
      c.textAlign = 'right'; c.fillText(T('res.area', { n: o.area(p.painted) }), x0 + bw - 24, ry + 34);
      ry += 74;
    }
    c.fillStyle = '#75566f'; c.textAlign = 'center'; f(700, 24); c.fillText(fit(location.host + location.pathname.replace(/index\.html$/, ''), W - 160), W / 2, Hh - 62);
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
