'use strict';
const test = require('node:test'), assert = require('node:assert'), net = require('net');
const { createServer } = require('../server.js');
const up = o => new Promise(r => { const s = createServer(o); s.server.listen(0, () => r(Object.assign(s, { port: s.server.address().port }))); });
const down = s => { s.sockets.forEach(k => k.raw.destroy()); s.server.close(); s.server.closeAllConnections(); };
function client(port, key) {
  const ws = new WebSocket('ws://localhost:' + port + '/ws'), got = [], c = { ws, got, send: m => ws.send(JSON.stringify(m)), wait: async (f, ms) => { const end = Date.now() + (ms || 6000); for (;;) { const m = got.find(f); if (m) return m; if (Date.now() > end) throw new Error('逾時 ' + f); await new Promise(r => setTimeout(r, 10)); } } };
  ws.onmessage = e => got.push(JSON.parse(e.data));
  return new Promise((ok, no) => { ws.onopen = () => { c.send({ type: 'hello', key: key.padEnd(20, '0'), name: key }); ok(c); }; ws.onerror = no; });
}
test('靜態檔、健康檢查、路徑穿越', async () => {
  const s = await up(), u = 'http://localhost:' + s.port;
  assert.equal((await (await fetch(u + '/health')).json()).ok, true); assert.match(await (await fetch(u)).text(), /顏料搶地盤/);
  for (const p of ['/..%2fserver.js', '/%2e%2e/package.json', '/js/..%5c..%5cserver.js', '/nope']) assert.ok((await fetch(u + p)).status >= 400, p);
  assert.equal((await fetch(u + '/%00')).status, 400); assert.equal((await fetch(u + '/%E0%A4%A')).status, 400); down(s);
});
test('兩位玩家加觀戰，經真的 WebSocket 打完一局', async () => {
  const s = await up({ hub: { quick: { count: 0.2, time: 2 } } }), [a, b, c] = await Promise.all(['alpha', 'bravo', 'carol'].map(k => client(s.port, k)));
  await b.wait(m => m.type === 'welcome'); a.send({ type: 'create' }); const id = (await a.wait(m => m.type === 'room')).room.id;
  b.send({ type: 'join', room: id }); c.send({ type: 'join', room: id, as: 'spectator' }); await b.wait(m => m.type === 'room'); await c.wait(m => m.type === 'room');
  b.send({ type: 'ready', on: true }); await a.wait(m => m.type === 'room' && !m.room.block); a.send({ type: 'start' });
  await a.wait(m => m.type === 'start'); a.send({ type: 'input', x: 1, y: 0 });
  const r = await Promise.all([a, b, c].map(k => k.wait(m => m.type === 'result'))); assert.deepEqual(r[0], r[1]); assert.deepEqual(r[0], r[2]); assert.equal(r[0].result.winner, 0); down(s);
});
test('壞訊息、錯誤來源與亂碼封包都不會弄垮伺服器', async () => {
  const s = await up({ allowOrigin: 'https://good.example' });
  const a = await client(s.port, 'alpha'); await a.wait(m => m.type === 'welcome');
  for (const t of ['', '{', 'null', '[]', '"x"', '{"type":1}', '{"type":"constructor"}', 'x'.repeat(5000), '{"type":"create","name":{"a":1},"roomName":["<b>"]}']) a.ws.send(t);
  for (let i = 0; i < 300; i++) a.send({ type: 'rooms' });
  for (let i = 0; i < 12; i++) await new Promise(r => { const k = net.connect(s.port, 'localhost', () => { k.write('GET /ws HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n'); k.write(Buffer.from(Array.from({ length: 200 }, (_, j) => (j * 37 + i * 91) & 255))); setTimeout(() => { k.destroy(); r(); }, 20); }); k.on('error', () => {}); });
  const refused = await new Promise(r => { const k = net.connect(s.port, 'localhost', () => k.write('GET /ws HTTP/1.1\r\nHost: x\r\nOrigin: https://evil.example\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n')); let d = ''; k.on('data', x => { d += x; }); k.on('close', () => r(d)); k.on('error', () => {}); setTimeout(() => k.destroy(), 400); });
  assert.ok(!/ 101 /.test(refused), refused); assert.equal((await fetch('http://localhost:' + s.port + '/health')).status, 200);
  const b = await client(s.port, 'bravo'); assert.ok(await b.wait(m => m.type === 'welcome')); down(s);
});
