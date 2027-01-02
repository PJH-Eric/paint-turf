'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const { check, inject } = require('../scripts/inject-server-url.js');

const read = f => fs.readFileSync(path.join(__dirname, '..', 'public', 'js', f), 'utf8');

/** 用假的時鐘與 WebSocket 執行 net.js */
function net(config, stored, fetchImpl) {
  const sockets = [], timers = [];
  let now = 1000;
  class WS {
    constructor(u) { this.url = String(u); this.readyState = 0; sockets.push(this); }
    send() {}
    close() { this.readyState = 3; }
    open() { this.readyState = 1; this.onopen(); }
    fail() { this.readyState = 3; this.onclose(); }
  }
  const mem = new Map(Object.entries(stored || {}));
  const ctx = {
    Config: Object.assign({ status: 'ok' }, config), WebSocket: WS, URL, crypto: require('crypto').webcrypto,
    sessionStorage: { getItem: k => mem.get(k) || null, setItem: (k, v) => mem.set(k, v) },
    document: { hidden: false }, performance: { now: () => now }, Date: { now: () => now },
    fetch: fetchImpl || (() => Promise.resolve({ ok: true })),
    setTimeout: (fn, ms) => { timers.push({ fn, at: now + ms }); return timers.length; }, clearTimeout: id => { if (timers[id - 1]) timers[id - 1].fn = null; },
    setInterval: () => 0, clearInterval: () => {}
  };
  ctx.self = ctx;
  vm.runInNewContext(read('net.js'), ctx);
  const advance = ms => {
    const end = now + ms;
    for (;;) {
      const t = timers.filter(x => x.fn && x.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!t) break;
      now = t.at; const fn = t.fn; t.fn = null; fn();
    }
    now = end;
  };
  return { Net: ctx.Net, sockets, advance, last: () => sockets[sockets.length - 1], mem };
}
const both = { serverUrl: 'https://main.example', standbyUrl: 'https://spare.example' };

test('主要伺服器連不上就改連備援，再不行輪回主要', async () => {
  const n = net(both);
  n.Net.open({}); await null; await null;
  assert.equal(n.last().url, 'wss://main.example/ws');
  n.last().fail(); n.advance(1000);
  assert.equal(n.last().url, 'wss://spare.example/ws');
  assert.equal(n.Net.backend, 'cloudflare');
  n.last().fail(); n.advance(1000);
  assert.equal(n.last().url, 'wss://main.example/ws');
});

test('主要伺服器一直沒回應，25 秒後切換', async () => {
  const n = net(both);
  n.Net.open({}); await null; await null;
  n.advance(24000);
  assert.equal(n.sockets.length, 1);
  n.advance(3000);
  assert.equal(n.last().url, 'wss://spare.example/ws');
});

test('連上之後斷線，30 秒內只重連同一台', async () => {
  const n = net(both);
  n.Net.open({}); await null; await null;
  n.last().open();
  n.last().fail();
  for (let i = 0; i < 3; i++) { n.advance(8000); assert.equal(n.last().url, 'wss://main.example/ws'); n.last().fail(); }
  n.advance(9000); n.last().fail(); n.advance(9000);
  assert.ok(n.sockets.some(s => s.url === 'wss://spare.example/ws'));
});

test('主伺服器冷啟動 45 秒內健康就連主伺服器，不切備援', async () => {
  let calls = 0;
  const n = net(both, null, () => Promise.resolve({ ok: ++calls >= 6 }));
  n.Net.open({});
  for (let i = 0; i < 8 && !n.sockets.length; i++) { await null; await null; n.advance(2500); }
  await null; await null;
  assert.equal(n.last().url, 'wss://main.example/ws');
  assert.equal(n.Net.backend, 'render');
  assert.ok(calls >= 6);
});

test('主伺服器健康檢查一直失敗，45 秒逾時才改連備援', async () => {
  let calls = 0;
  const n = net(both, null, () => { calls++; return Promise.resolve({ ok: false }); });
  n.Net.open({});
  for (let i = 0; i < 16; i++) { await null; await null; n.advance(2500); }
  await null; await null;
  assert.equal(n.sockets.length, 0, '40 秒時還在等主伺服器');
  n.advance(6000); await null; await null;
  assert.equal(n.last().url, 'wss://spare.example/ws');
  assert.equal(n.Net.backend, 'cloudflare');
  assert.ok(calls >= 10 && calls <= 20, '探測有重試但不猛打：' + calls);
});

test('主伺服器健康檢查沒回應（冷啟動掛著），45 秒後改連備援', async () => {
  const n = net(both, null, () => new Promise(() => {}));
  n.Net.open({}); await null;
  assert.equal(n.sockets.length, 0);
  n.advance(44000);
  assert.equal(n.sockets.length, 0, '44 秒還沒切備援');
  n.advance(2000);
  assert.equal(n.last().url, 'wss://spare.example/ws');
});

test('探測重試間隔約 2.5 秒，不連續猛打', async () => {
  let calls = 0;
  const n = net(both, null, () => { calls++; return Promise.resolve({ ok: false }); });
  n.Net.open({});
  for (let i = 0; i < 4; i++) { await null; await null; n.advance(2500); }
  await null; await null;
  assert.ok(calls >= 4 && calls <= 6, '10 秒內探測次數合理：' + calls);
  n.Net.close();
});

test('邀請指定備援時直接連備援，且第一次失敗不換台', () => {
  const n = net(both);
  n.Net.open({}, 'cloudflare');
  assert.equal(n.last().url, 'wss://spare.example/ws');
  n.last().fail(); n.advance(1000);
  assert.equal(n.last().url, 'wss://spare.example/ws');
});

test('沒有備援時只重試原本那台', () => {
  const n = net({ serverUrl: 'https://main.example', standbyUrl: null });
  n.Net.open({}, 'cloudflare');
  n.last().fail(); n.advance(1000);
  assert.equal(n.last().url, 'wss://main.example/ws');
});

test('config：只有注入的正式網址才搭配備援，?server= 直連', () => {
  let src = read('config.js');
  src = inject(src, 'GAME_SERVER_URL', 'INJECTED', 'https://main.example');
  src = inject(src, 'GAME_STANDBY_URL', 'STANDBY', 'https://spare.example');
  const load = search => {
    const ctx = { URLSearchParams, location: { search, protocol: 'https:', origin: 'https://x.github.io' } };
    ctx.self = ctx; vm.runInNewContext(src, ctx); return ctx.Config;
  };
  assert.equal(load('').serverUrl, 'https://main.example');
  assert.equal(load('').standbyUrl, 'https://spare.example');
  assert.equal(load('?server=https://other.example').standbyUrl, null);
  assert.equal(load('?server=https://a.example&standby=https://b.example').standbyUrl, 'https://b.example');
  assert.equal(load('?standby=javascript:alert(1)').standbyUrl, null);
});

test('注入腳本拒絕 localhost 與非 http 網址', () => {
  assert.throws(() => check('X', 'http://localhost:3000'));
  assert.throws(() => check('X', 'ftp://a'));
  assert.equal(check('X', ''), '');
});
