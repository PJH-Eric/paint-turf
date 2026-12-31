/* ===== audio.js — 合成音效與背景音樂（第一次手勢後才啟動；沒有外部音檔） ===== */
(function (root) {
  'use strict';
  let ctx = null, sfxGain, bgmGain, timer = 0, stepN = 0, nextAt = 0, want = false;
  const set = { sfx: 0.8, bgm: 0.4 };

  function ensure() {
    if (ctx) return true;
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return false;
    try { ctx = new AC(); } catch (e) { return false; }
    sfxGain = ctx.createGain(); bgmGain = ctx.createGain(); sfxGain.connect(ctx.destination); bgmGain.connect(ctx.destination);
    apply();
    return true;
  }
  function apply() { if (ctx) { sfxGain.gain.setTargetAtTime(set.sfx * 0.5, ctx.currentTime, 0.02); bgmGain.gain.setTargetAtTime(set.bgm * 0.16, ctx.currentTime, 0.08); } }
  function unlock() { if (ensure() && ctx.state === 'suspended' && !document.hidden) ctx.resume(); if (ctx && want) loop(); }

  function note(out, f, at, dur, type, vol, to) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, at); if (to) o.frequency.exponentialRampToValueAtTime(to, at + dur);
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol || 0.4, at + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g); g.connect(out); o.start(at); o.stop(at + dur + 0.02);
  }
  const FX = {
    tap: t => note(sfxGain, 420, t, 0.07, 'triangle', 0.3, 300),
    bad: t => note(sfxGain, 190, t, 0.16, 'square', 0.12, 120),
    pick: t => { note(sfxGain, 520, t, 0.09, 'triangle', 0.4, 700); note(sfxGain, 780, t + 0.07, 0.12, 'triangle', 0.4); },
    bomb: t => { note(sfxGain, 260, t, 0.28, 'sine', 0.9, 50); note(sfxGain, 900, t, 0.12, 'triangle', 0.25, 200); },
    dash: t => note(sfxGain, 240, t, 0.3, 'sawtooth', 0.16, 900),
    freeze: t => [1400, 1800, 2300].forEach((f, i) => note(sfxGain, f, t + i * 0.05, 0.18, 'sine', 0.25)),
    trap: t => [420, 560, 760].forEach((f, i) => note(sfxGain, f, t + i * 0.06, 0.12, 'sine', 0.35, f * 1.3)),
    raid: t => { note(sfxGain, 110, t, 1.3, 'sawtooth', 0.14, 190); note(sfxGain, 165, t + 0.1, 1.2, 'triangle', 0.25, 280); },
    blast: t => { note(sfxGain, 220, t, 0.24, 'sine', 0.7, 50); note(sfxGain, 800, t, 0.1, 'triangle', 0.18, 200); },
    ball: t => note(sfxGain, 300, t, 0.16, 'triangle', 0.5, 620),
    bounce: t => note(sfxGain, 520, t, 0.09, 'triangle', 0.35, 840),
    pop: t => { note(sfxGain, 640, t, 0.12, 'sine', 0.45, 160); note(sfxGain, 1100, t, 0.06, 'triangle', 0.18, 500); },
    shot: t => note(sfxGain, 720, t, 0.2, 'triangle', 0.45, 180),
    burst: t => { note(sfxGain, 320, t, 0.18, 'sine', 0.6, 90); note(sfxGain, 1000, t, 0.08, 'triangle', 0.2, 400); },
    giant: t => { note(sfxGain, 150, t, 0.4, 'triangle', 0.6, 420); note(sfxGain, 300, t + 0.12, 0.3, 'sine', 0.3, 640); },
    hurt: t => note(sfxGain, 380, t, 0.3, 'triangle', 0.5, 110),
    count: t => note(sfxGain, 440, t, 0.14, 'triangle', 0.5),
    go: t => { note(sfxGain, 660, t, 0.12, 'triangle', 0.5); note(sfxGain, 880, t + 0.1, 0.28, 'triangle', 0.5); },
    tick: t => note(sfxGain, 980, t, 0.05, 'square', 0.14),
    win: t => [523, 659, 784, 1047].forEach((f, i) => note(sfxGain, f, t + i * 0.12, 0.26, 'triangle', 0.5)),
    lose: t => [392, 349, 294].forEach((f, i) => note(sfxGain, f, t + i * 0.18, 0.3, 'triangle', 0.4))
  };
  function play(n) { if (ctx && ctx.state === 'running' && set.sfx > 0 && FX[n]) FX[n](ctx.currentTime); }

  /* 32 步的自製小曲，五聲音階、低干擾 */
  const MEL = [0, , 4, , 7, , 4, 9, , 7, , 4, 2, , 4, , 0, , 4, , 7, , 12, 9, , 7, 4, , 2, , 0, ,], BASS = [0, 0, -3, -3, -7, -7, -5, -5];
  function loop() {
    if (timer || !ctx) return;
    nextAt = ctx.currentTime + 0.1;
    timer = setInterval(() => {
      if (ctx.state !== 'running') return;
      if (nextAt < ctx.currentTime) nextAt = ctx.currentTime + 0.05;
      while (nextAt < ctx.currentTime + 0.4) {
        const i = stepN++ % 32, m = MEL[i];
        if (set.bgm > 0) { if (m !== undefined) note(bgmGain, 392 * Math.pow(2, m / 12), nextAt, 0.2, 'triangle', 0.5); if (i % 4 === 0) note(bgmGain, 130.8 * Math.pow(2, BASS[i >> 2] / 12), nextAt, 0.34, 'sine', 0.9); }
        nextAt += 0.19;
      }
    }, 120);
  }
  function bgm(on) { want = on; if (on) { if (ctx) loop(); } else { clearInterval(timer); timer = 0; } }
  function volumes(sfx, bg) { set.sfx = sfx; set.bgm = bg; apply(); }

  if (root.document) {
    ['pointerdown', 'keydown'].forEach(e => document.addEventListener(e, unlock, { capture: true, passive: true }));
    document.addEventListener('visibilitychange', () => { if (ctx) document.hidden ? ctx.suspend() : ctx.resume(); });
  }
  root.Sound = { play, bgm, volumes, debug: () => ({ running: !!timer }) };
})(typeof self !== 'undefined' ? self : this);
