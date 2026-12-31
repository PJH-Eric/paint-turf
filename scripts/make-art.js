/* ===== scripts/make-art.js — 用遊戲自己的小怪獸畫圖示與分享圖（改了美術再跑一次） =====
 * 用法：node scripts/make-art.js，輸出到 public/
 */
'use strict';
const fs = require('fs'), path = require('path'), { launch } = require('./browser.js'), { createServer } = require('../server.js');
const OUT = path.join(__dirname, '..', 'public');

/* 以下兩個函式在瀏覽器裡執行 */
function blob(c, x, y, r, color, seed) {
  c.fillStyle = color; c.beginPath();
  for (let i = 0; i <= 90; i++) { const a = i / 90 * Math.PI * 2, k = r * (1 + 0.09 * Math.sin(a * 5 + seed) + 0.05 * Math.sin(a * 3 + seed * 2)); c[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * k, y + Math.sin(a) * k); }
  c.fill();
  for (let i = 0; i < 5; i++) { const a = seed + i * 1.9, d = r * (1.2 + 0.08 * i); c.beginPath(); c.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, r * (0.07 + 0.012 * i), 0, 7); c.fill(); }
}
function icon(n, blob) {
  const cv = document.createElement('canvas'); cv.width = cv.height = n;
  const c = cv.getContext('2d'), T = Art.TEAM;
  c.fillStyle = '#4a2f47'; c.fillRect(0, 0, n, n);
  c.save(); c.scale(n / 100, n / 100);
  blob(c, 34, 40, 33, T[0].main, 1); blob(c, 70, 68, 30, T[1].main, 4);
  Art.monster(c, 50, 88, 76, 'ears', 0, { t: 0.5 });
  c.restore();
  return cv.toDataURL('image/png');
}
/** title 為 false 時是大廳封面：同題材、主體置中、沒有文字 */
function share(title, blob) {
  const cv = document.createElement('canvas'); cv.width = 1200; cv.height = title ? 630 : 675;
  const c = cv.getContext('2d'), T = Art.TEAM;
  c.fillStyle = '#fff3dc'; c.fillRect(0, 0, 1200, cv.height);
  if (!title) {
    [[170, 170, 230, 0, 1], [420, 560, 250, 0, 2.5], [830, 210, 250, 1, 4], [1060, 560, 240, 1, 5.5], [90, 600, 130, 1, 0.5], [1130, 70, 100, 0, 3]].forEach(([x, y, r, t, s]) => blob(c, x, y, r, T[t].light, s));
    Art.monster(c, 330, 520, 330, 'ears', 0, { t: 0.5, fx: 0.7 });
    Art.monster(c, 860, 540, 330, 'leaf', 1, { happy: true, t: 2, fx: -0.7 });
    Art.monster(c, 600, 320, 200, 'antenna', 1, { t: 0.5, fx: -0.3 });
    Art.monster(c, 600, 640, 210, 'cyclops', 0, { t: 0.5 });
    return cv.toDataURL('image/webp', 1);
  }
  [[110, 130, 170, 0, 1], [330, 470, 215, 0, 2.5], [480, 190, 150, 1, 4], [120, 520, 130, 1, 5.5], [1120, 570, 120, 1, 0.5], [1110, 60, 100, 0, 3]].forEach(([x, y, r, t, s]) => blob(c, x, y, r, T[t].light, s));
  Art.monster(c, 210, 470, 250, 'ears', 0, { t: 0.5, fx: 0.6 });
  Art.monster(c, 430, 540, 210, 'leaf', 1, { happy: true, t: 2, fx: -0.6 });
  Art.monster(c, 390, 300, 160, 'antenna', 1, { t: 1, fx: -0.3 });
  c.textAlign = 'center'; c.textBaseline = 'middle';
  const font = '"Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif';
  c.lineJoin = 'round'; c.strokeStyle = '#fff3dc'; c.fillStyle = Art.INK;
  c.font = '900 92px ' + font; c.lineWidth = 18; c.strokeText('顏料搶地盤', 860, 275); c.fillText('顏料搶地盤', 860, 275);
  c.font = '700 36px ' + font; c.lineWidth = 12; c.strokeText('邊走邊塗色，比誰佔得多', 860, 385); c.fillText('邊走邊塗色，比誰佔得多', 860, 385);
  return cv.toDataURL('image/webp', 1);
}
/** 瀏覽器輸出的無損 WebP 外面多包一層 VP8X；只留 VP8L 影像資料，符合系列圖檔規格 */
function plainWebp(buf) {
  for (let p = 12; p < buf.length;) {
    const n = buf.readUInt32LE(p + 4), end = p + 8 + n + (n & 1);
    if (buf.toString('latin1', p, p + 4) === 'VP8L') { const head = Buffer.from('RIFF0000WEBP', 'latin1'); head.writeUInt32LE(4 + end - p, 4); return Buffer.concat([head, buf.subarray(p, end)]); }
    p = end;
  }
  throw new Error('不是無損 WebP');
}
/* ICO 容器：直接內嵌 PNG */
function ico(list) {
  const head = Buffer.alloc(6 + 16 * list.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(list.length, 4);
  let at = head.length;
  list.forEach(([n, png], i) => { const e = 6 + 16 * i; head[e] = n; head[e + 1] = n; head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6); head.writeUInt32LE(png.length, e + 8); head.writeUInt32LE(at, e + 12); at += png.length; });
  return Buffer.concat([head, ...list.map(x => x[1])]);
}

(async () => {
  const site = createServer().server;
  await new Promise(r => site.listen(0, r));
  const b = await launch();
  try {
    const p = await b.page({ w: 800, h: 600 });
    await p.goto('http://localhost:' + site.address().port + '/');
    const png = async (fn, args) => Buffer.from((await p.eval('(' + fn + ')(' + args + ')')).split(',')[1], 'base64');
    const icons = n => png(icon, n + ',' + blob);
    for (const [file, n] of [['favicon-96.png', 96], ['apple-touch-icon.png', 180], ['icons/icon-192.png', 192], ['icons/icon-512.png', 512]]) fs.writeFileSync(path.join(OUT, file), await icons(n));
    fs.writeFileSync(path.join(OUT, 'favicon.ico'), ico([[16, await icons(16)], [32, await icons(32)], [48, await icons(48)]]));
    fs.mkdirSync(path.join(OUT, 'assets', 'images'), { recursive: true });
    for (const [file, title] of [['seo.webp', true], ['cover.webp', false]]) fs.writeFileSync(path.join(OUT, 'assets', 'images', file), plainWebp(await png(share, title + ',' + blob)));
    console.log('圖示與分享圖已產生');
  } finally { await b.close(); site.close(); site.closeAllConnections(); }
})().catch(e => { console.error(e); process.exit(1); });
