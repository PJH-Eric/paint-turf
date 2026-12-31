/* ===== server.js — 靜態檔案＋房間伺服器（零依賴，只用 Node 內建模組） =====
 * 環境變數：PORT（預設 3140）、GAME_ALLOWED_ORIGIN（允許的前端來源，逗號分隔；預設 *）
 */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const ws = require('./lib/ws.js');
const { createHub } = require('./lib/rooms.js');

const ROOT = path.join(__dirname, 'public');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.txt': 'text/plain', '.xml': 'application/xml', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

function createServer(opt) {
  opt = opt || {};
  const allow = String(opt.allowOrigin || process.env.GAME_ALLOWED_ORIGIN || '*').split(',').map(s => s.trim().replace(/\/+$/, '')).filter(Boolean);
  const any = allow.includes('*');
  const okOrigin = (o, host) => any || !o || allow.includes(o.replace(/\/+$/, '')) || o.replace(/^https?:\/\//, '') === host;
  const sockets = new Map();
  const hub = createHub(Object.assign({ emit(key, msg) { const s = sockets.get(key); if (s && s.alive) s.sendJSON(msg); } }, opt.hub));

  const server = http.createServer((req, res) => {
    let p;
    try { p = decodeURIComponent((req.url || '/').split('?')[0]); } catch (e) { p = '\0'; }
    if (p.includes('\0')) { res.writeHead(400); res.end(); return; }
    if (p === '/health') {
      const o = req.headers.origin;
      if (o && okOrigin(o, req.headers.host)) res.setHeader('Access-Control-Allow-Origin', any ? '*' : o);
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Vary: 'Origin' });
      res.end(JSON.stringify({ ok: true, game: 'paint-turf' })); return;
    }
    const file = path.normalize(path.join(ROOT, p === '/' ? 'index.html' : p));
    if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403); res.end(); return; }
    fs.readFile(file, (e, buf) => {
      if (e) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Not found'); return; }
      const type = MIME[path.extname(file)] || 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': type + (/^text|json|xml|svg/.test(type) ? '; charset=utf-8' : ''), 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
      res.end(buf);
    });
  });

  ws.attach(server, {
    path: '/ws',
    verify: req => okOrigin(req.headers.origin, req.headers.host),
    onConnection(sock) {
      let key = null, budget = 120, at = Date.now();
      const wait = setTimeout(() => { if (!key) sock.close(); }, 5000);
      sock.on('message', text => {
        /* 每條連線每秒最多約 60 則、可短暫累積；超量直接忽略 */
        const t = Date.now(); budget = Math.min(120, budget + (t - at) * 0.06); at = t;
        if (budget < 1 || text.length > 2000) return;
        budget--;
        let m; try { m = JSON.parse(text); } catch (e) { return; }
        if (!m || typeof m.type !== 'string') return;
        if (!key) {
          if (m.type !== 'hello' || typeof m.key !== 'string' || !/^[\w-]{16,64}$/.test(m.key)) return;
          key = m.key; clearTimeout(wait);
          const old = sockets.get(key);
          sockets.set(key, sock);
          if (old) { old.sendJSON({ type: 'replaced' }); old.close(); }
          hub.connect(key, m);
          return;
        }
        if (sockets.get(key) === sock) hub.handle(key, m);
      });
      sock.on('close', () => { clearTimeout(wait); if (key && sockets.get(key) === sock) { sockets.delete(key); hub.disconnect(key); } });
    }
  });

  const loop = setInterval(() => hub.tick(), 16);
  const beat = setInterval(() => { const t = Date.now(); sockets.forEach(s => { if (t - s.lastSeen > 20000) s.close(); else s.ping(); }); }, 5000);
  server.on('close', () => { clearInterval(loop); clearInterval(beat); });
  return { server, hub, sockets };
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3140, { server } = createServer();
  server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? '埠號 ' + port + ' 已被使用，請改用其他 PORT。' : '伺服器啟動失敗：' + e.message); process.exit(1); });
  server.listen(port, () => {
    console.log('顏料搶地盤：http://localhost:' + port);
    for (const l of Object.values(os.networkInterfaces())) for (const i of l || []) if (i.family === 'IPv4' && !i.internal) console.log('同一個 Wi-Fi：http://' + i.address + ':' + port);
  });
  process.on('SIGTERM', () => { server.close(); setTimeout(() => process.exit(0), 500); });
}
module.exports = { createServer };
