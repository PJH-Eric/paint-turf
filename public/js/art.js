/* ===== art.js — 黏土小怪獸、道具與圖示（全部程式繪製，沒有外部圖檔） ===== */
(function (root) {
  'use strict';

  /* flag：色塊與名牌的底色，和顏料同色系，上面配深色字 */
  const TEAM = [
    { main: '#f07f3c', flag: '#f07f3c', light: '#ffa765', dark: '#b9521c', deep: '#8a3a10' },
    { main: '#22a39b', flag: '#22a39b', light: '#58ccc2', dark: '#0f7570', deep: '#07524f' },
    { main: '#9166d9', flag: '#ab8aea', light: '#bd9bf3', dark: '#6440a6', deep: '#472a80' },
    { main: '#eebd2a', flag: '#eebd2a', light: '#ffdf77', dark: '#ae8110', deep: '#755200' }
  ];
  const LOOKS = ['bean', 'horn', 'antenna', 'spike', 'ears', 'leaf', 'cyclops', 'tuft',
    'cat', 'frog', 'panda', 'pig', 'penguin', 'unicorn', 'robot', 'mushroom'];
  /* 臉和基本款不同的角色 */
  const FACES = ['cyclops', 'cat', 'frog', 'panda', 'pig', 'penguin', 'robot', 'mushroom'];
  const CREAM = '#fff3dc', INK = '#3a2636';

  function ell(c, x, y, rx, ry, fill, rot) { c.beginPath(); c.ellipse(x, y, rx, ry, rot || 0, 0, Math.PI * 2); c.fillStyle = fill; c.fill(); }

  const blinking = (look, t) => ((t || 0) + LOOKS.indexOf(look) * 0.7) % 3.7 < 0.12;

  /** 身體與配件，原點在身體底部中央；W 是半寬、H 是身高 */
  function torso(c, s, W, H, look, col) {
    /* 身體後面的配件 */
    if (look === 'horn') for (const d of [-1, 1]) {
      c.beginPath(); c.moveTo(d * W * 0.35, -H * 0.88); c.quadraticCurveTo(d * W * 0.95, -H * 1.0, d * W * 0.85, -H * 1.24); c.quadraticCurveTo(d * W * 1.2, -H * 0.92, d * W * 0.72, -H * 0.72); c.fillStyle = CREAM; c.fill();
    }
    if (look === 'ears') for (const d of [-1, 1]) { ell(c, d * W * 0.52, -H * 1.08, W * 0.24, H * 0.24, col.dark, d * 0.25); ell(c, d * W * 0.52, -H * 1.06, W * 0.12, H * 0.15, CREAM, d * 0.25); }
    if (look === 'antenna') for (const d of [-1, 1]) {
      c.strokeStyle = col.dark; c.lineWidth = s * 0.045; c.lineCap = 'round';
      c.beginPath(); c.moveTo(d * W * 0.25, -H * 0.92); c.quadraticCurveTo(d * W * 0.3, -H * 1.2, d * W * 0.62, -H * 1.22); c.stroke();
      ell(c, d * W * 0.66, -H * 1.22, s * 0.055, s * 0.055, CREAM);
    }
    if (look === 'spike') for (let i = -2; i <= 2; i++) {
      const a = i * 0.42, bx = Math.sin(a) * W * 0.86, by = -H * 0.5 - Math.cos(a) * H * 0.46;
      c.save(); c.translate(bx, by); c.rotate(a); c.beginPath(); c.moveTo(-W * 0.2, 4); c.lineTo(0, -H * 0.2); c.lineTo(W * 0.2, 4); c.fillStyle = CREAM; c.fill(); c.restore();
    }
    if (look === 'leaf') {
      c.strokeStyle = '#5d8a3a'; c.lineWidth = s * 0.05; c.beginPath(); c.moveTo(0, -H * 0.9); c.lineTo(0, -H * 1.14); c.stroke();
      ell(c, -W * 0.3, -H * 1.18, W * 0.32, H * 0.09, '#7fb04d', 0.4); ell(c, W * 0.3, -H * 1.2, W * 0.32, H * 0.09, '#93c35c', -0.4);
    }
    if (look === 'tuft') for (let i = -1; i <= 1; i++) ell(c, i * W * 0.26, -H * (1.04 - Math.abs(i) * 0.03), W * 0.17, H * 0.17, col.dark, i * 0.4);

    if (look === 'cat') for (const d of [-1, 1]) {
      c.save(); c.scale(d, 1);
      for (const [k, fill] of [[1, col.dark], [0.55, '#ffb9b4']]) { c.save(); c.translate(W * 0.6, -H * 0.8); c.scale(k, k); c.beginPath(); c.moveTo(-W * 0.36, 0); c.quadraticCurveTo(W * 0.02, -H * 0.36, W * 0.18, -H * 0.46); c.quadraticCurveTo(W * 0.4, -H * 0.2, W * 0.36, H * 0.12); c.closePath(); c.fillStyle = fill; c.fill(); c.restore(); }
      c.restore();
    }
    if (look === 'frog') for (const d of [-1, 1]) ell(c, d * W * 0.48, -H * 0.94, W * 0.34, W * 0.34, col.main);
    if (look === 'panda') for (const d of [-1, 1]) { ell(c, d * W * 0.66, -H * 0.95, W * 0.29, W * 0.29, INK); ell(c, d * W * 0.64, -H * 0.93, W * 0.14, W * 0.14, '#75566f'); }
    if (look === 'pig') for (const d of [-1, 1]) { c.save(); c.translate(d * W * 0.6, -H * 0.9); c.rotate(d * 0.5); c.beginPath(); c.moveTo(-W * 0.26, H * 0.06); c.quadraticCurveTo(-W * 0.2, -H * 0.28, 0, -H * 0.26); c.quadraticCurveTo(W * 0.2, -H * 0.28, W * 0.26, H * 0.06); c.fillStyle = col.dark; c.fill(); ell(c, 0, -H * 0.06, W * 0.13, H * 0.1, '#ffb9b4'); c.restore(); }
    if (look === 'penguin') { for (const d of [-1, 1]) ell(c, d * W * 1.02, -H * 0.36, W * 0.2, H * 0.24, col.dark, -d * 0.35); for (const d of [-1, 0, 1]) ell(c, d * W * 0.1, -H * 1.04, W * 0.07, H * 0.1, col.dark, d * 0.5); }
    if (look === 'unicorn') {
      for (const d of [-1, 1]) ell(c, d * W * 0.62, -H * 0.98, W * 0.14, H * 0.16, col.dark, d * 0.4);
      c.beginPath(); c.moveTo(-W * 0.2, -H * 0.94); c.lineTo(W * 0.05, -H * 1.34); c.lineTo(W * 0.24, -H * 0.94); c.closePath(); c.fillStyle = '#ffd34d'; c.fill();
      c.strokeStyle = '#c98a12'; c.lineWidth = s * 0.022; c.beginPath(); c.moveTo(-W * 0.11, -H * 1.09); c.lineTo(W * 0.17, -H * 1.04); c.moveTo(-W * 0.04, -H * 1.23); c.lineTo(W * 0.12, -H * 1.19); c.stroke();
    }
    if (look === 'robot') {
      c.strokeStyle = '#8b8496'; c.lineWidth = s * 0.05; c.lineCap = 'round'; c.beginPath(); c.moveTo(0, -H * 0.95); c.lineTo(0, -H * 1.2); c.stroke(); ell(c, 0, -H * 1.25, W * 0.15, W * 0.15, '#ff6b6b'); ell(c, -W * 0.05, -H * 1.28, W * 0.05, W * 0.05, '#ffd9d3');
      c.fillStyle = '#8b8496'; for (const d of [-1, 1]) { c.beginPath(); c.roundRect(d * W * 1.06 - W * 0.15, -H * 0.64, W * 0.3, H * 0.28, W * 0.08); c.fill(); }
    }

    /* 身體：不對稱一點才像手捏的 */
    c.beginPath();
    c.moveTo(-W, -H * 0.28);
    c.bezierCurveTo(-W * 1.02, -H * 0.86, -W * 0.62, -H * 1.02, W * 0.04, -H);
    c.bezierCurveTo(W * 0.68, -H * 0.98, W * 0.98, -H * 0.76, W, -H * 0.3);
    c.bezierCurveTo(W * 1.02, H * 0.06, -W * 1.02, H * 0.06, -W, -H * 0.28);
    const g = c.createRadialGradient(-W * 0.35, -H * 0.72, W * 0.1, 0, -H * 0.45, W * 1.5);
    g.addColorStop(0, col.light); g.addColorStop(0.55, col.main); g.addColorStop(1, col.dark);
    c.fillStyle = g; c.fill();
    ell(c, -W * 0.45, -H * 0.8, W * 0.17, H * 0.06, 'rgba(255,255,255,.5)', -0.6);
    /* 身體前面的配件 */
    if (look === 'unicorn') [['#ff8fb5', -0.3, -0.98, 0.24], ['#ffd34d', -0.62, -0.86, 0.2], ['#7fd3f0', -0.88, -0.66, 0.18]].forEach(([k, x, y, r]) => ell(c, x * W, y * H, r * W, r * W, k));
    if (look === 'mushroom') {
      c.beginPath(); c.moveTo(-W * 1.24, -H * 0.74); c.bezierCurveTo(-W * 1.2, -H * 1.42, W * 1.2, -H * 1.42, W * 1.24, -H * 0.74); c.quadraticCurveTo(0, -H * 0.98, -W * 1.24, -H * 0.74); c.fillStyle = col.dark; c.fill();
      ell(c, -W * 0.1, -H * 1.1, W * 0.25, H * 0.09, CREAM); ell(c, -W * 0.8, -H * 0.93, W * 0.17, H * 0.075, CREAM, -0.5); ell(c, W * 0.66, -H * 0.99, W * 0.2, H * 0.08, CREAM, 0.4);
    }
    /* 指痕 */
    c.strokeStyle = 'rgba(58,38,54,.13)'; c.lineWidth = Math.max(1, s * 0.018);
    c.beginPath(); c.arc(W * 0.6, -H * 0.3, W * 0.2, -0.6, 1.2); c.stroke();
  }

  /** 肚子、眼睛與嘴巴 */
  function face(c, s, W, H, fx, look, o) {
    if (look !== 'penguin') ell(c, fx * W * 0.12, -H * 0.2, W * 0.55, H * 0.17, 'rgba(255,243,220,.32)');
    /* 臉 */
    const ex = fx * W * 0.24, ey = -H * (look === 'frog' ? 0.94 : look === 'mushroom' ? 0.54 : 0.6), up = (o.fy || 0) < -0.7;
    /* 會跟著朝向移動的臉部底色 */
    if (!up) {
      if (look === 'panda') for (const d of [-1, 1]) ell(c, ex + d * W * 0.34, ey + H * 0.02, W * 0.3, H * 0.17, INK, d * 0.5);
      if (look === 'penguin') { for (const d of [-1, 1]) ell(c, ex + d * W * 0.3, -H * 0.6, W * 0.4, H * 0.24, CREAM); ell(c, ex * 0.7, -H * 0.3, W * 0.66, H * 0.3, CREAM); }
      if (look === 'robot') { c.beginPath(); c.roundRect(ex - W * 0.68, -H * 0.8, W * 1.36, H * 0.5, W * 0.2); c.fillStyle = INK; c.fill(); }
    }
    if (o.stun) {
      c.strokeStyle = look === 'robot' ? '#7ff0e0' : look === 'panda' ? CREAM : INK; c.lineWidth = s * 0.035; c.lineCap = 'round';
      for (const d of [-1, 1]) for (const k of [-1, 1]) { c.beginPath(); c.moveTo(ex + d * W * 0.32 - W * 0.12, ey - k * W * 0.12); c.lineTo(ex + d * W * 0.32 + W * 0.12, ey + k * W * 0.12); c.stroke(); }
    } else if (!up) {
      const eyes = look === 'cyclops' ? [[0, W * 0.34]] : look === 'frog' ? [[-W * 0.48, W * 0.23], [W * 0.48, W * 0.23]] : [[-W * 0.31, W * 0.2], [W * 0.31, W * 0.2]];
      for (const [dx, r] of eyes) {
        if (look === 'robot') { c.fillStyle = '#7ff0e0'; c.beginPath(); c.roundRect(ex + dx + fx * W * 0.06 - r * 0.62, ey - (o.blink ? r * 0.12 : r * 0.75), r * 1.24, o.blink ? r * 0.24 : r * 1.4, r * 0.4); c.fill(); continue; }
        if (o.blink) { ell(c, ex + dx, ey, r, r * 0.16, INK); continue; }
        ell(c, ex + dx, ey, r, r * 1.12, '#fffaf0');
        ell(c, ex + dx + fx * r * 0.35, ey + r * 0.12, r * 0.56, r * 0.62, INK);
        ell(c, ex + dx + fx * r * 0.35 - r * 0.18, ey - r * 0.12, r * 0.18, r * 0.18, '#fff');
      }
    }
    if (!up) {
      const my = look === 'pig' ? -H * 0.32 : look === 'frog' ? -H * 0.6 : -H * 0.42;
      if (look === 'cat') { ell(c, ex, -H * 0.43, W * 0.09, H * 0.035, '#ff8f8a'); c.strokeStyle = 'rgba(58,38,54,.55)'; c.lineWidth = s * 0.018; c.beginPath(); for (const d of [-1, 1]) for (const k of [-1, 1]) { c.moveTo(ex + d * W * 0.46, -H * 0.4 + k * H * 0.02); c.lineTo(ex + d * W * 0.86, -H * 0.4 + k * H * 0.055); } c.stroke(); }
      if (look === 'pig') { ell(c, ex * 1.2, -H * 0.42, W * 0.27, H * 0.105, '#ffb9b4'); for (const d of [-1, 1]) ell(c, ex * 1.2 + d * W * 0.1, -H * 0.42, W * 0.05, H * 0.04, '#a8485a'); }
      if (look === 'panda') ell(c, ex, -H * 0.4, W * 0.09, H * 0.04, INK);
      if (look === 'penguin') { c.beginPath(); c.moveTo(ex - W * 0.2, -H * 0.48); c.quadraticCurveTo(ex, -H * 0.56, ex + W * 0.2, -H * 0.48); c.quadraticCurveTo(ex, -H * 0.28, ex - W * 0.2, -H * 0.48); c.fillStyle = '#ff9f2e'; c.fill(); return; }
      c.strokeStyle = look === 'robot' ? '#7ff0e0' : INK; c.lineWidth = s * 0.03; c.lineCap = 'round'; c.beginPath();
      if (look === 'cat' && !o.stun) { for (const d of [-1, 1]) { c.moveTo(ex, -H * 0.37); c.arc(ex + d * W * 0.1, -H * 0.37, W * 0.1, d > 0 ? Math.PI : 0, d > 0 ? 0.3 : Math.PI - 0.3, d > 0); } c.stroke(); return; }
      if (o.stun) c.arc(ex, my + H * 0.15, W * 0.13, Math.PI * 1.1, Math.PI * 1.9); else c.arc(ex, my, W * (look === 'frog' ? 0.42 : o.happy ? 0.24 : 0.17), 0.25, Math.PI - 0.25);
      c.stroke();
    }
  }

  /**
   * 腳底在 (x, y)，s 是身高（像素）。
   * o: { fx 朝向, walk 走路相位(0 表示站著), stun, frozen, immune, t 時間, happy }
   */
  function monster(c, x, y, s, look, team, o) {
    o = o || {};
    const col = TEAM[team] || TEAM[0];
    const w = s * 0.42, walk = o.walk || 0;
    const bob = walk ? Math.abs(Math.sin(walk)) * s * 0.07 : Math.sin((o.t || 0) * 2.4) * s * 0.012;
    const sq = walk ? 1 + Math.sin(walk * 2) * 0.04 : 1;
    const fx = Math.max(-1, Math.min(1, o.fx || 0));
    c.save();
    c.translate(x, y);
    ell(c, 0, 0, w * 0.95, w * 0.4, 'rgba(58,38,54,.26)');
    /* 腳 */
    for (const d of [-1, 1]) {
      const lift = walk ? Math.max(0, Math.sin(walk + (d > 0 ? Math.PI : 0))) * s * 0.1 : 0;
      ell(c, d * w * 0.45 + fx * 2, -s * 0.05 - lift, w * 0.32, s * 0.075, col.dark);
    }
    c.translate(0, -s * 0.07 - bob);
    if (o.stun) c.rotate(Math.sin((o.t || 0) * 16) * 0.12);
    const H = s * 0.8 * sq, W = w / sq;

    if (o.keep) {
      /* 身體與臉用存好的小圖，走路的擠壓用縮放表現；臉依左右朝向分 9 種 */
      const q = Math.round(fx * 4) / 4, up = (o.fy || 0) < -0.7, blink = !up && blinking(look, o.t), h0 = s * 0.8, k = look + team + '|' + s;
      o.keep('b' + k, c, s * 1.16, s * 1.24, s * 0.58, s * 1.12, 1 / sq, sq, g => torso(g, s, w, h0, look, col));
      o.keep((FACES.includes(look) ? look : 'e') + (up ? 'u' : blink ? 'k' : 'o') + q + '|' + s, c, s * 0.96, s * 1.02, s * 0.48, s, 1 / sq, sq, g => face(g, s, w, h0, q, look, { fy: o.fy, blink }));
    } else {
      torso(c, s, W, H, look, col);
      face(c, s, W, H, fx, look, { fy: o.fy, blink: blinking(look, o.t), stun: o.stun, happy: o.happy });
    }
    if (o.frozen) {
      c.fillStyle = 'rgba(190,230,255,.62)'; c.strokeStyle = '#fff'; c.lineWidth = 2;
      c.beginPath(); c.roundRect(-W * 1.25, -H * 1.18, W * 2.5, H * 1.3, s * 0.12); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(-W * 0.9, -H * 0.9); c.lineTo(-W * 0.4, -H * 1.05); c.stroke();
    }
    c.restore();
    if (o.immune) {
      c.save(); c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = Math.max(1.5, s * 0.035); c.setLineDash([s * 0.12, s * 0.09]); c.lineDashOffset = -(o.t || 0) * 24;
      c.beginPath(); c.ellipse(x, y - s * 0.42, s * 0.5, s * 0.56, 0, 0, Math.PI * 2); c.stroke(); c.restore();
    }
  }

  /** 半透明的泡泡，外圈是隊伍色 */
  function bubble(c, x, y, r, col) {
    c.save(); c.translate(x, y);
    const g = c.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r);
    g.addColorStop(0, 'rgba(255,255,255,.15)'); g.addColorStop(0.7, 'rgba(225,244,255,.3)'); g.addColorStop(1, 'rgba(255,255,255,.7)');
    ell(c, 0, 0, r, r, g); c.strokeStyle = col; c.lineWidth = Math.max(2, r * 0.13); c.stroke();
    ell(c, -r * 0.4, -r * 0.46, r * 0.2, r * 0.12, '#fff', -0.7); ell(c, r * 0.42, r * 0.42, r * 0.08, r * 0.08, 'rgba(255,255,255,.9)');
    c.restore();
  }

  /** 俯視的黏土飛機，機頭朝 rot 方向，s 是機身長 */
  function plane(c, x, y, s, team, rot) {
    const T = TEAM[team];
    c.save(); c.translate(x, y); c.rotate(rot || 0); c.lineJoin = 'round';
    c.fillStyle = T.dark; c.beginPath(); c.roundRect(-s * 0.1, -s * 0.46, s * 0.24, s * 0.92, s * 0.1); c.fill();
    c.beginPath(); c.roundRect(-s * 0.45, -s * 0.18, s * 0.13, s * 0.36, s * 0.06); c.fill();
    ell(c, 0, 0, s * 0.46, s * 0.13, T.main); ell(c, s * 0.02, -s * 0.05, s * 0.3, s * 0.03, 'rgba(255,255,255,.4)');
    ell(c, s * 0.2, 0, s * 0.1, s * 0.07, '#dff3ff'); ell(c, s * 0.46, 0, s * 0.03, s * 0.15, CREAM);
    c.restore();
  }

  /** 彈跳球：隊伍色加一道會轉的白條紋 */
  function ball(c, x, y, r, team, rot) {
    const T = TEAM[team];
    c.save(); c.translate(x, y); ell(c, 0, 0, r, r, T.main);
    c.save(); c.rotate(rot || 0); c.beginPath(); c.arc(0, 0, r, 0, 7); c.clip(); c.fillStyle = CREAM; c.fillRect(-r, -r * 0.26, r * 2, r * 0.52); c.restore();
    c.strokeStyle = T.deep; c.lineWidth = Math.max(1.5, r * 0.14); c.beginPath(); c.arc(0, 0, r, 0, 7); c.stroke();
    ell(c, -r * 0.36, -r * 0.44, r * 0.2, r * 0.13, 'rgba(255,255,255,.75)', -0.6);
    c.restore();
  }

  /** 道具：中心在 (x, y)，直徑約 s */
  function item(c, k, x, y, s) {
    c.save(); c.translate(x, y); c.lineCap = 'round'; c.lineJoin = 'round';
    if (k === 'bomb') {
      ell(c, 0, s * 0.06, s * 0.38, s * 0.38, '#8d4bb0'); ell(c, -s * 0.12, -s * 0.08, s * 0.11, s * 0.07, 'rgba(255,255,255,.55)', -0.6);
      ell(c, s * 0.08, s * 0.16, s * 0.1, s * 0.1, '#ffd34d'); ell(c, -s * 0.16, s * 0.2, s * 0.06, s * 0.06, CREAM);
      c.strokeStyle = INK; c.lineWidth = s * 0.07; c.beginPath(); c.moveTo(s * 0.12, -s * 0.28); c.quadraticCurveTo(s * 0.2, -s * 0.48, s * 0.36, -s * 0.4); c.stroke();
      ell(c, s * 0.38, -s * 0.4, s * 0.08, s * 0.08, '#ffd34d');
    } else if (k === 'dash') {
      c.rotate(-0.35);
      c.fillStyle = '#e0486e'; c.beginPath(); c.roundRect(-s * 0.42, -s * 0.36, s * 0.84, s * 0.32, s * 0.13); c.fill();
      c.fillStyle = 'rgba(255,255,255,.4)'; c.beginPath(); c.roundRect(-s * 0.34, -s * 0.31, s * 0.5, s * 0.08, s * 0.04); c.fill();
      c.strokeStyle = INK; c.lineWidth = s * 0.07; c.beginPath(); c.moveTo(0, -s * 0.04); c.lineTo(0, s * 0.12); c.stroke();
      c.fillStyle = '#ffd34d'; c.beginPath(); c.roundRect(-s * 0.08, s * 0.1, s * 0.16, s * 0.34, s * 0.06); c.fill();
    } else if (k === 'trap') {
      ell(c, 0, s * 0.36, s * 0.34, s * 0.1, '#c2588f');
      ell(c, 0, 0, s * 0.36, s * 0.36, '#f6b6d6'); bubble(c, 0, 0, s * 0.36, '#c2588f');
    } else if (k === 'shot') {
      c.rotate(-0.5);
      for (const [x, y, r] of [[-0.36, -0.14, 0.07], [-0.4, 0.08, 0.1], [-0.2, 0.2, 0.06]]) ell(c, s * x, s * y, s * r, s * r, TEAM[1].main);
      ell(c, s * 0.08, 0, s * 0.33, s * 0.33, TEAM[0].main); c.fillStyle = TEAM[1].main; c.beginPath(); c.arc(s * 0.08, 0, s * 0.33, Math.PI / 2, Math.PI * 1.5); c.fill();
      c.strokeStyle = '#fff'; c.lineWidth = s * 0.06; c.beginPath(); c.moveTo(s * 0.08, -s * 0.33); c.lineTo(s * 0.08, s * 0.33); c.stroke();
      ell(c, s * 0.2, -s * 0.16, s * 0.09, s * 0.05, 'rgba(255,255,255,.6)', 0.6);
    } else if (k === 'ball') {
      c.strokeStyle = '#8d4bb0'; c.lineWidth = s * 0.07; c.setLineDash([s * 0.02, s * 0.12]);
      c.beginPath(); c.moveTo(-s * 0.42, -s * 0.18); c.lineTo(-s * 0.2, s * 0.4); c.lineTo(s * 0.06, s * 0.04); c.stroke(); c.setLineDash([]);
      ball(c, s * 0.14, -s * 0.1, s * 0.29, 0, -0.5);
    } else if (k === 'raid') {
      ell(c, 0, 0, s * 0.44, s * 0.44, '#ffc93c'); ell(c, 0, 0, s * 0.36, s * 0.36, '#fff3c9');
      plane(c, 0, 0, s * 0.68, 0, -0.75);
    } else if (k === 'giant') {
      ell(c, 0, 0, s * 0.42, s * 0.42, '#4f9e58'); ell(c, -s * 0.17, -s * 0.24, s * 0.1, s * 0.06, 'rgba(255,255,255,.55)', -0.6);
      c.fillStyle = '#fff'; c.beginPath(); c.moveTo(0, -s * 0.3); c.lineTo(s * 0.25, -s * 0.02); c.lineTo(s * 0.1, -s * 0.02); c.lineTo(s * 0.1, s * 0.26); c.lineTo(-s * 0.1, s * 0.26); c.lineTo(-s * 0.1, -s * 0.02); c.lineTo(-s * 0.25, -s * 0.02); c.closePath(); c.fill();
    } else {
      ell(c, 0, 0, s * 0.4, s * 0.4, '#5aa7e8'); ell(c, -s * 0.14, -s * 0.18, s * 0.1, s * 0.06, 'rgba(255,255,255,.6)', -0.6);
      c.strokeStyle = '#fff'; c.lineWidth = s * 0.06;
      for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3 + Math.PI / 6; c.beginPath(); c.moveTo(Math.cos(a) * s * 0.26, Math.sin(a) * s * 0.26); c.lineTo(-Math.cos(a) * s * 0.26, -Math.sin(a) * s * 0.26); c.stroke(); }
    }
    c.restore();
  }

  /** 建立一張畫好的小 canvas（清單、按鈕用） */
  function canvas(size, draw, cls) {
    const el = document.createElement('canvas'), d = Math.min(3, root.devicePixelRatio || 1);
    el.width = el.height = Math.round(size * d); el.style.width = el.style.height = size + 'px'; el.className = cls || 'art'; el.setAttribute('aria-hidden', 'true');
    const c = el.getContext('2d'); c.scale(d, d); draw(c, size);
    return el;
  }
  const portrait = (look, team, size, o) => canvas(size, (c, s) => monster(c, s / 2, s * 0.94, s * 0.78, look, team, Object.assign({ t: 1 }, o)));
  const itemIcon = (k, size) => canvas(size, (c, s) => item(c, k, s / 2, s / 2, s * 0.92));

  const svg = d => '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
  const ICON = {
    gear: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M19.4 13a7.5 7.5 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-1.7-1L14.9 3h-4l-.4 2.6a7.6 7.6 0 0 0-1.7 1l-2.4-1-2 3.4L6.4 11a7.5 7.5 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 1.7 1l.4 2.6h4l.4-2.6a7.6 7.6 0 0 0 1.7-1l2.4 1 2-3.4zM12 15.5A3.5 3.5 0 1 1 12 8.5a3.5 3.5 0 0 1 0 7z"/></svg>',
    globe: svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>'),
    plus: svg('<path d="M12 5v14M5 12h14"/>'), minus: svg('<path d="M5 12h14"/>'),
    back: svg('<path d="M14.5 5l-7 7 7 7"/>'), close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
    chat: svg('<path d="M5 5h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-8l-4.5 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/><path d="M8 10.5h.01M12 10.5h.01M16 10.5h.01"/>'),
    pause: svg('<path d="M8.5 6v12M15.5 6v12"/>'), panel: svg('<rect x="3.5" y="5" width="17" height="14" rx="3"/><path d="M10 5v14"/>'),
    swap: svg('<path d="M5 9h13l-3.5-3.5M19 15H6l3.5 3.5"/>'), check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'), lock: svg('<rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8.5 11V8a3.5 3.5 0 017 0v3"/>'),
    eye: svg('<path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>'), send: svg('<path d="M4 12l16-7-6 15-3-6.5z"/>'),
    star: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M12 2.6l2.8 6 6.6.8-4.9 4.5 1.3 6.5L12 17.2l-5.8 3.2 1.3-6.5L2.6 9.4l6.6-.8z"/></svg>'
  };

  root.Art = { TEAM, LOOKS, INK, CREAM, monster, item, bubble, plane, ball, canvas, face: portrait, itemIcon, ICON };
})(typeof self !== 'undefined' ? self : this);
