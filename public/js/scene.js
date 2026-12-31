/* ===== scene.js — 五個主題場景：地面、花紋、障礙物、環境小動畫與小地圖配色 =====
 * 只影響外觀；障礙物的位置與大小由 rules.js 決定，這裡依半徑挑造型。
 */
(function (root) {
  'use strict';
  const FLAT = 0.8, INK = '#3a2636';
  const ell = (c, x, y, a, b, f, r) => { c.fillStyle = f; c.beginPath(); c.ellipse(x, y, a, b, r || 0, 0, 7); c.fill(); };
  const line = (c, col, w, pts) => { c.strokeStyle = col; c.lineWidth = w; c.lineCap = c.lineJoin = 'round'; c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.stroke(); };
  /** 黏土柱：r 半徑、h 高度 */
  function drum(c, r, h, side, top) {
    const f = r * FLAT;
    c.fillStyle = side; c.beginPath(); c.ellipse(0, 0, r, f, 0, 0, Math.PI); c.lineTo(-r * 0.94, -h); c.lineTo(r * 0.94, -h); c.closePath(); c.fill();
    ell(c, 0, -h, r * 0.96, f * 0.95, top);
  }
  /** 圓頂：底部貼地的半球 */
  function dome(c, r, h, base, light) {
    c.fillStyle = base; c.beginPath(); c.moveTo(-r, 0); c.bezierCurveTo(-r * 1.02, -h * 1.25, r * 1.02, -h * 1.25, r, 0); c.ellipse(0, 0, r, r * FLAT, 0, 0, Math.PI); c.fill();
    ell(c, -r * 0.34, -h * 0.6, r * 0.34, h * 0.2, light, -0.5);
  }
  const flower = (c, x, y, z, col, mid) => { for (let i = 0; i < 5; i++) ell(c, x + Math.cos(i * 1.257) * z, y + Math.sin(i * 1.257) * z * 0.85, z * 0.62, z * 0.55, col); ell(c, x, y, z * 0.5, z * 0.45, mid); };
  const star = (c, x, y, r, col, n, k) => { c.fillStyle = col; c.beginPath(); for (let i = 0; i < n * 2; i++) { const a = i * Math.PI / n - Math.PI / 2, q = i % 2 ? r * k : r; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q * 0.88); } c.closePath(); c.fill(); };

  /* 每個場景：
   *   ground 地色、patch 大塊色斑、detail(c, n, z) 地上小物（n 為 0–1 亂數、z 為尺寸）
   *   block(c, r, id) 障礙物（原點在底部中心）、air 環境動畫種類、map 小地圖障礙物顏色 */
  const S = {
    meadow: {
      ground: '#e4edbd', patch: '#d3e1a0', map: '#7da558', air: 'butterfly',
      detail(c, n, z) {
        if (n < 0.45) { const g = '#a9c36e'; line(c, g, z * 0.16, [[-z * 0.5, -z * 0.5], [-z * 0.2, 0.2 * z]]); line(c, g, z * 0.16, [[0, -z * 0.8], [0, z * 0.2]]); line(c, g, z * 0.16, [[z * 0.5, -z * 0.5], [z * 0.2, z * 0.2]]); }
        else if (n < 0.88) flower(c, 0, 0, z * 0.42, ['#ffffff', '#f7a8c4', '#ffd65c', '#c9a5ea'][Math.floor(n * 97) % 4], n > 0.7 ? '#fff6d8' : '#f0a63a');
        else { ell(c, 0, z * 0.12, z * 1.15, z * 0.8, '#b3bfa0'); ell(c, 0, 0, z * 1.1, z * 0.75, '#dfe3d2'); }
      },
      block(c, r, id) {
        if (r > 0) {
          if (id % 3 === 0) { drum(c, r, r * 0.8, '#a5714b', '#e8bf8c'); c.strokeStyle = '#c4905e'; c.lineWidth = r * 0.07; for (const k of [0.3, 0.62]) { c.beginPath(); c.ellipse(0, -r * 0.8, r * k, r * k * FLAT, 0, 0, 7); c.stroke(); } ell(c, r * 0.75, r * 0.35, r * 0.24, r * 0.17, '#7fae55'); }
          else { dome(c, r, r * 1.45, '#6f9f4a', '#94c067'); ell(c, r * 0.4, -r * 0.35, r * 0.36, r * 0.28, '#7fb056'); for (const [x, y, k] of [[-0.5, -0.4, 0], [0.12, -0.85, 1], [0.52, -0.55, 2], [-0.05, -0.1, 3]]) flower(c, x * r, y * r, r * 0.1, ['#fff', '#f79cbd', '#ffd65c'][(k + id) % 3], '#f0a63a'); }
        }
      }
    },
    pebbles: {
      ground: '#f8e6b8', patch: '#f1d79c', map: '#c4925a', air: 'gull',
      detail(c, n, z) {
        if (n < 0.4) { for (const k of [0, 1]) { c.strokeStyle = '#e0c07f'; c.lineWidth = z * 0.14; c.lineCap = 'round'; c.beginPath(); c.moveTo(-z * 1.3, k * z * 0.5); c.quadraticCurveTo(-z * 0.65, k * z * 0.5 - z * 0.35, 0, k * z * 0.5); c.quadraticCurveTo(z * 0.65, k * z * 0.5 + z * 0.35, z * 1.3, k * z * 0.5); c.stroke(); } }
        else if (n < 0.66) { star(c, 0, z * 0.1, z * 0.95, '#c96f63', 5, 0.48); star(c, 0, 0, z * 0.95, '#f0948a', 5, 0.48); for (let i = 0; i < 5; i++) ell(c, Math.cos(i * 1.257 - 1.57) * z * 0.4, Math.sin(i * 1.257 - 1.57) * z * 0.36, z * 0.07, z * 0.06, '#ffe1d6'); }
        else { const w = z * 0.75; c.fillStyle = '#fff4e4'; c.beginPath(); c.moveTo(0, w * 0.6); c.lineTo(-w, -w * 0.1); c.quadraticCurveTo(0, -w * 1.3, w, -w * 0.1); c.closePath(); c.fill(); for (const x of [-0.5, 0, 0.5]) line(c, '#e9b7a0', z * 0.09, [[0, w * 0.45], [x * w, -w * 0.45]]); }
      },
      block(c, r, id) {
        if (r >= 0.9 * c.unit || id % 4 === 0) {              /* 沙堡 */
          drum(c, r, r * 0.55, '#d3a25e', '#edc684');
          for (const [x, y] of [[-0.55, -0.62], [0.55, -0.62], [0, -0.4]]) { c.save(); c.translate(x * r, y * r); drum(c, r * 0.27, r * 0.55, '#c99653', '#e4b872'); c.fillStyle = '#d3a25e'; c.beginPath(); c.moveTo(-r * 0.3, -r * 0.55); c.lineTo(0, -r * 1.02); c.lineTo(r * 0.3, -r * 0.55); c.fill(); c.restore(); }
          line(c, INK, r * 0.05, [[0, -r * 1.4], [0, -r * 1.85]]); c.fillStyle = '#e0486e'; c.beginPath(); c.moveTo(0, -r * 1.85); c.lineTo(r * 0.36, -r * 1.7); c.lineTo(0, -r * 1.55); c.fill();
          ell(c, 0, -r * 0.05, r * 0.16, r * 0.24, '#a97640');
        } else if (id % 4 === 1) {                           /* 海灘球 */
          const b = r * 0.98, y = -b * 0.62; c.save(); c.beginPath(); c.arc(0, y, b, 0, 7); c.clip(); c.fillStyle = '#fffaf0'; c.fillRect(-b, y - b, b * 2, b * 2);
          ['#e0486e', '#ffcf4a', '#5b8fd8'].forEach((col, i) => { c.fillStyle = col; c.beginPath(); c.moveTo(-b * 0.2, y - b * 0.55); c.arc(-b * 0.2, y - b * 0.55, b * 2, i * 2.09 + 0.3, i * 2.09 + 1.35); c.fill(); });
          c.restore(); ell(c, -b * 0.2, y - b * 0.55, b * 0.15, b * 0.12, '#fffaf0'); ell(c, -b * 0.45, y - b * 0.2, b * 0.13, b * 0.24, 'rgba(255,255,255,.55)', 0.4);
        } else { dome(c, r, r * 1.05, '#a48d8a', '#c3b0ab'); ell(c, r * 0.35, r * 0.05, r * 0.42, r * 0.4, '#927b7a'); ell(c, r * 0.28, -r * 0.05, r * 0.32, r * 0.25, '#b39d99'); }
      }
    },
    ridges: {
      ground: '#edf3fb', patch: '#dbe6f4', map: '#7f9bb8', air: 'snow',
      detail(c, n, z) {
        if (n < 0.5) for (let i = 0; i < 3; i++) { const a = i * 1.047, x = Math.cos(a) * z * 0.7, y = Math.sin(a) * z * 0.6; line(c, '#b9cde4', z * 0.13, [[-x, -y], [x, y]]); }
        else if (n < 0.8) for (let i = 0; i < 3; i++) { ell(c, (i - 1) * z * 0.9, (i % 2 ? -1 : 1) * z * 0.22, z * 0.26, z * 0.18, '#c5d5e8', 0.3); }
        else { c.strokeStyle = '#c9d8ea'; c.lineWidth = z * 0.2; c.lineCap = 'round'; c.beginPath(); c.ellipse(0, 0, z * 1.5, z * 0.55, 0, 3.4, 6); c.stroke(); }
      },
      block(c, r, id) {
        if (id % 3 === 0) {                                  /* 積雪的樹 */
          drum(c, r * 0.3, r * 0.5, '#7a5548', '#8d6656');
          for (let i = 0; i < 3; i++) { const w = r * (1.02 - i * 0.24), y = -r * (0.3 + i * 0.58); c.fillStyle = ['#3f7a6d', '#4b8a7b', '#5a9b8a'][i]; c.beginPath(); c.moveTo(0, y - r * 1.05); c.quadraticCurveTo(w * 0.5, y - r * 0.25, w, y); c.quadraticCurveTo(0, y + r * 0.34, -w, y); c.quadraticCurveTo(-w * 0.5, y - r * 0.25, 0, y - r * 1.05); c.fill(); c.fillStyle = '#fbfdff'; c.beginPath(); c.moveTo(0, y - r * 1.07); c.lineTo(w * 0.42, y - r * 0.45); c.quadraticCurveTo(w * 0.15, y - r * 0.56, 0, y - r * 0.34); c.quadraticCurveTo(-w * 0.18, y - r * 0.6, -w * 0.42, y - r * 0.45); c.fill(); }
        } else if (id % 3 === 1) {                           /* 雪人 */
          ell(c, 0, -r * 0.3, r * 0.98, r * 0.88, '#d3e0ef'); ell(c, -r * 0.05, -r * 0.38, r * 0.9, r * 0.78, '#fff'); ell(c, 0, -r * 1.25, r * 0.6, r * 0.56, '#dbe6f3'); ell(c, -r * 0.03, -r * 1.29, r * 0.55, r * 0.5, '#fff');
          ell(c, -r * 0.2, -r * 1.36, r * 0.07, r * 0.09, INK); ell(c, r * 0.2, -r * 1.36, r * 0.07, r * 0.09, INK); c.fillStyle = '#f0862f'; c.beginPath(); c.moveTo(0, -r * 1.28); c.lineTo(r * 0.38, -r * 1.16); c.lineTo(0, -r * 1.12); c.fill();
          c.strokeStyle = '#d2476b'; c.lineWidth = r * 0.17; c.lineCap = 'round'; c.beginPath(); c.ellipse(0, -r * 0.92, r * 0.5, r * 0.15, 0, 0.1, 3.05); c.stroke(); line(c, '#d2476b', r * 0.16, [[r * 0.32, -r * 0.8], [r * 0.38, -r * 0.42]]);
        } else { dome(c, r, r * 0.95, '#a9bed6', '#c4d4e6'); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(-r * 0.86, -r * 0.42); c.bezierCurveTo(-r * 0.7, -r * 1.16, r * 0.7, -r * 1.16, r * 0.86, -r * 0.42); c.quadraticCurveTo(r * 0.5, -r * 0.2, r * 0.25, -r * 0.46); c.quadraticCurveTo(-r * 0.1, -r * 0.1, -r * 0.35, -r * 0.44); c.quadraticCurveTo(-r * 0.6, -r * 0.2, -r * 0.86, -r * 0.42); c.fill(); }
      }
    },
    candy: {
      ground: '#ffe9ef', patch: '#ffd7e3', map: '#c7679a', air: 'sparkle',
      detail(c, n, z) {
        const col = ['#f28bb1', '#9b8be0', '#ffcb52', '#7cc4ee'][Math.floor(n * 89) % 4];
        if (n < 0.65) for (let i = 0; i < 4; i++) { c.save(); c.translate(((i * 7) % 4 - 1.5) * z * 0.7, ((i * 5) % 3 - 1) * z * 0.6); c.rotate(n * 40 + i * 1.7); c.fillStyle = ['#f28bb1', '#9b8be0', '#ffcb52', '#7cc4ee'][(i + Math.floor(n * 50)) % 4]; c.beginPath(); c.roundRect(-z * 0.3, -z * 0.09, z * 0.6, z * 0.18, z * 0.09); c.fill(); c.restore(); }
        else { c.fillStyle = col; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * z * 0.4, 0); c.lineTo(s * z * 1.1, -z * 0.42); c.lineTo(s * z * 1.1, z * 0.42); c.fill(); } ell(c, 0, 0, z * 0.58, z * 0.5, col); ell(c, -z * 0.15, -z * 0.17, z * 0.2, z * 0.12, 'rgba(255,255,255,.7)'); }
      },
      block(c, r, id) {
        if (id % 3 === 0) {                                  /* 棒棒糖 */
          drum(c, r, r * 0.28, '#d9799f', '#f7a9c5'); line(c, '#fff8ee', r * 0.2, [[0, -r * 0.3], [0, -r * 1.2]]);
          const y = -r * 1.72, q = r * 0.82; ell(c, 0, y + r * 0.08, q, q, '#b84a86'); ell(c, 0, y, q, q, '#ef6fa6'); c.strokeStyle = '#fff'; c.lineWidth = q * 0.2; c.lineCap = 'round'; c.beginPath(); for (let a = 0; a < 13; a += 0.3) c.lineTo(Math.cos(a) * a * q * 0.062, y + Math.sin(a) * a * q * 0.062); c.stroke();
        } else if (id % 3 === 1) {                           /* 杯子蛋糕 */
          c.fillStyle = '#7d6bcb'; c.beginPath(); c.ellipse(0, 0, r * 0.8, r * 0.6, 0, 0, Math.PI); c.lineTo(-r, -r * 0.75); c.lineTo(r, -r * 0.75); c.closePath(); c.fill(); for (const x of [-0.55, -0.18, 0.18, 0.55]) line(c, '#a497e4', r * 0.08, [[x * r * 0.95, r * 0.42], [x * r * 1.2, -r * 0.6]]);
          ell(c, 0, -r * 0.78, r * 1.05, r * 0.5, '#fff1d9'); ell(c, 0, -r * 1.12, r * 0.78, r * 0.42, '#fff8ea'); ell(c, 0, -r * 1.42, r * 0.46, r * 0.3, '#fffdf6'); ell(c, 0, -r * 1.72, r * 0.2, r * 0.2, '#e0486e');
          [['#f28bb1', -0.6, -0.8], ['#7cc4ee', 0.1, -0.68], ['#ffcb52', 0.6, -0.92], ['#9b8be0', -0.25, -1.15]].forEach(([k, x, y]) => ell(c, x * r, y * r, r * 0.09, r * 0.05, k, x * 3));
        } else { const k = id % 2 ? ['#ffb52e', '#ffd982'] : ['#a26fd6', '#cba6ee']; dome(c, r, r * 1.35, k[0], k[1]); for (let i = 0; i < 9; i++) ell(c, Math.cos(i * 2.4) * r * (0.2 + i * 0.07), -r * 0.45 + Math.sin(i * 2.4) * r * (0.12 + i * 0.05), r * 0.05, r * 0.04, 'rgba(255,255,255,.75)'); }
      }
    },
    night: {
      ground: '#4b4672', patch: '#565082', map: '#a99be0', air: 'firefly', dark: true,
      detail(c, n, z) {
        if (n < 0.45) star(c, 0, 0, z * 0.5, n < 0.2 ? '#ffe08a' : '#a79fd6', 4, 0.32);
        else if (n < 0.8) { ell(c, 0, 0, z * 1.25, z * 0.95, '#3f3a63'); ell(c, 0, z * 0.16, z * 1.08, z * 0.72, '#5f598d'); }
        else for (let i = 0; i < 3; i++) ell(c, (i - 1) * z * 0.6, (i % 2) * z * 0.4, z * 0.18, z * 0.14, '#7a73ac');
      },
      block(c, r, id) {
        if (id % 3 === 0) {                                  /* 水晶 */
          drum(c, r, r * 0.18, '#37325a', '#625b93');
          for (const [x, w, h, a, b] of [[-0.42, 0.28, 1.25, '#c98af0', '#e8c4ff'], [0.45, 0.26, 1.05, '#8f7bea', '#c5baff'], [0, 0.36, 1.9, '#b06fe6', '#ecd2ff']]) { c.fillStyle = a; c.beginPath(); c.moveTo((x - w) * r, -r * 0.1); c.lineTo((x - w * 0.9) * r, -h * r * 0.7); c.lineTo(x * r, -h * r); c.lineTo((x + w * 0.9) * r, -h * r * 0.7); c.lineTo((x + w) * r, -r * 0.1); c.closePath(); c.fill(); c.fillStyle = b; c.beginPath(); c.moveTo((x - w * 0.9) * r, -h * r * 0.7); c.lineTo(x * r, -h * r); c.lineTo((x - w * 0.1) * r, -h * r * 0.6); c.lineTo((x - w * 0.25) * r, -r * 0.1); c.lineTo((x - w) * r, -r * 0.1); c.fill(); }
        } else if (id % 3 === 1) {                           /* 發光蘑菇 */
          drum(c, r * 0.42, r * 0.8, '#cfc3e8', '#eee6ff'); c.fillStyle = '#e0608f'; c.beginPath(); c.moveTo(-r, -r * 0.7); c.bezierCurveTo(-r * 0.9, -r * 2.1, r * 0.9, -r * 2.1, r, -r * 0.7); c.quadraticCurveTo(0, -r * 0.25, -r, -r * 0.7); c.fill(); for (const [x, y, k] of [[-0.45, -1.05, 0.17], [0.15, -1.35, 0.2], [0.55, -0.9, 0.14], [-0.02, -0.8, 0.12]]) ell(c, x * r, y * r, k * r, k * r * 0.8, '#ffe9a6');
        } else { dome(c, r, r * 1.1, '#716a9f', '#928bc2'); ell(c, r * 0.3, -r * 0.45, r * 0.22, r * 0.15, '#5a5486'); ell(c, -r * 0.2, -r * 0.12, r * 0.16, r * 0.1, '#5a5486'); }
      }
    }
  };
  const get = id => S[id] || S.meadow;

  function noise(x, y) { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

  /** 地面：色塊與小物。v 提供 sx/sy 與可見範圍 */
  function ground(c, id, v, small) {
    const s = get(id), { sx, sy, ts, x0, x1, y0, y1 } = v;
    c.fillStyle = s.patch; c.beginPath();
    for (let y = Math.floor(y0 / 7) - 1; y <= Math.floor(y1 / 7) + 1; y++) for (let x = Math.floor(x0 / 7) - 1; x <= Math.floor(x1 / 7) + 1; x++) {
      const n = noise(x * 3 + 11, y * 5 + 7); if (n < 0.4) continue;
      const X = sx(x * 7 + noise(x, y) * 7), Y = sy(y * 7 + noise(y, x + 4) * 7), r = (1.2 + n * 2) * ts;
      for (const [a, b, k] of [[0, 0, 1], [0.8, 0.25, 0.7], [-0.7, 0.35, 0.62]]) { c.moveTo(X + a * r + r * k, Y + b * r); c.ellipse(X + a * r, Y + b * r, r * k, r * k * (small ? 1 : 0.62), 0, 0, 7); }
    }
    c.fill();
    if (small) return;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const n = noise(x, y); if (n < 0.78) continue;
      c.save(); c.translate(sx(x + noise(y, x)), sy(y + noise(x + 9, y))); s.detail(c, (n - 0.78) / 0.22, ts * (0.18 + noise(x + 3, y + 8) * 0.07)); c.restore();
    }
  }
  /** 障礙物，(X,Y) 為底部中心、r 為像素半徑 */
  function block(c, id, X, Y, r, seed, ts) {
    const f = r * FLAT;
    ell(c, X + ts * 0.12, Y + ts * 0.1, r * 1.08, f * 1.05, 'rgba(40,24,48,.2)');
    c.save(); c.translate(X, Y); c.unit = ts; get(id).block(c, r, seed); c.restore();
  }
  /** 環境小動畫：固定在世界上飄動，畫在最上層、半透明又小，不擋操作 */
  function air(c, id, t, W, H, cam, ts) {
    const kind = get(id).air, n = kind === 'snow' ? 34 : kind === 'gull' ? 2 : kind === 'butterfly' ? 5 : 16;
    const wrap = (v, m) => ((v % m) + m) % m, M = 60;
    for (let i = 0; i < n; i++) {
      const a = noise(i, 71), b = noise(i, 37), p = a * 6.3;
      let wx = a * 900, wy = b * 900;
      if (kind === 'snow') { wx += Math.sin(t * 0.7 + p) * 24; wy += t * (34 + b * 30); }
      else if (kind === 'gull') { wx += t * 60; wy += t * 14; }
      else { wx += Math.sin(t * 0.5 + p) * 60; wy += Math.cos(t * 0.43 + p * 2) * 40; }
      const x = wrap(wx * (W + M) / 900 - cam.x * ts, W + M) - M / 2, y = wrap(wy * (H + M) / 900 - cam.y * ts * FLAT, H + M) - M / 2;
      if (kind === 'snow') ell(c, x, y, 2 + b * 2.4, 2 + b * 2.4, 'rgba(255,255,255,.95)');
      else if (kind === 'gull') { const w = 26 + Math.sin(t * 5 + p) * 6; c.strokeStyle = 'rgba(70,50,60,.16)'; c.lineWidth = 8; c.lineCap = 'round'; c.beginPath(); c.moveTo(x - w, y - 8); c.quadraticCurveTo(x - w / 2, y - 16, x, y); c.quadraticCurveTo(x + w / 2, y - 16, x + w, y - 8); c.stroke(); }
      else if (kind === 'butterfly') { const w = Math.abs(Math.sin(t * 9 + p)) * 6 + 2, col = ['#f2699b', '#ffffff', '#8e78d8'][i % 3]; ell(c, x - w * 0.7, y, w, 5.5, col, 0.4); ell(c, x + w * 0.7, y, w, 5.5, col, -0.4); line(c, INK, 2, [[x, y - 4], [x, y + 4]]); }
      else { const q = 0.35 + 0.65 * Math.abs(Math.sin(t * 1.6 + p)); c.globalAlpha = q; if (kind === 'firefly') { ell(c, x, y, 8, 8, 'rgba(255,226,120,.25)'); ell(c, x, y, 3, 3, '#ffe88f'); } else star(c, x, y, 5 + b * 4, '#fff', 4, 0.3); c.globalAlpha = 1; }
    }
  }
  /** 選單用的小圖 */
  const thumb = id => root.Art.canvas(44, (c, s) => {
    c.beginPath(); c.roundRect(0, 0, s, s, 12); c.clip(); c.fillStyle = get(id).ground; c.fillRect(0, 0, s, s); ell(c, s * 0.3, s * 0.9, s * 0.6, s * 0.28, get(id).patch);
    c.save(); c.translate(s * 0.82, s * 0.84); get(id).detail(c, 0.6, 5); c.restore();
    block(c, id, s * 0.46, s * 0.74, s * 0.25, { pebbles: 0, night: 1, ridges: 1 }[id] == null ? (id === 'meadow' ? 1 : 0) : { pebbles: 4, night: 4, ridges: 4 }[id], s * 0.25);
  }, 'art thumb');

  root.Scene = { get, ground, block, air, thumb, IDS: Object.keys(S) };
})(typeof self !== 'undefined' ? self : this);
