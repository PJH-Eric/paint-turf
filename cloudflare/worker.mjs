/* ===== cloudflare/worker.mjs — Cloudflare Workers 備援後端（Durable Object） =====
 * Render 是主要後端；連不上時前端改連這裡。規則、房間、限速全部沿用 lib/，不另寫一份。
 * 全站只有一個 Durable Object 持有所有房間（等同 Node 版的單一行程），指定亞太區。
 * 這裡只提供 /ws 與 /health，前端仍放在 GitHub Pages。
 *
 * 環境變數：GAME_ALLOWED_ORIGIN（允許的前端來源，逗號分隔；預設 *）
 */
import { DurableObject } from 'cloudflare:workers';
import gate from '../lib/gate.js';

const HELLO_MS = 5000;
/* Workers 沒有協定層 ping；用戶端每 2 秒送一次 ping，背景分頁可能被瀏覽器降到約每分鐘一次 */
const IDLE_MS = 75000;

function originOk(env, origin) {
  const list = String(env.GAME_ALLOWED_ORIGIN || '*').split(',').map(s => s.trim().replace(/\/+$/, '')).filter(Boolean);
  return list.includes('*') || !origin || list.includes(origin.replace(/\/+$/, ''));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url), origin = request.headers.get('Origin');
    if (url.pathname === '/health') {
      const headers = { 'Cache-Control': 'no-store', Vary: 'Origin' };
      if (origin && originOk(env, origin)) headers['Access-Control-Allow-Origin'] = origin;
      return Response.json({ ok: true, game: 'paint-turf', runtime: 'cloudflare' }, { headers });
    }
    if (url.pathname === '/ws') {
      if ((request.headers.get('Upgrade') || '').toLowerCase() !== 'websocket') return new Response('expected websocket', { status: 426 });
      if (!originOk(env, origin)) return new Response('forbidden', { status: 403 });
      return env.LOBBY.get(env.LOBBY.idFromName('lobby'), { locationHint: 'apac' }).fetch(request);
    }
    return new Response('not found', { status: 404 });
  }
};

export class GameLobby extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.gate = gate.createGate();
    this.conns = new Set();
    this.timer = 0;
  }

  /* 有連線或房間時才跑對局迴圈；都沒有就停掉，讓 Durable Object 休息 */
  run() {
    if (this.timer) return;
    this.timer = setInterval(() => {
      const hub = this.gate.hub, now = Date.now();
      hub.tick();
      for (const c of this.conns) if (now - c.seen > (c.peer.key ? IDLE_MS : HELLO_MS)) c.drop();
      if (!this.conns.size && !hub.rooms.size && !hub.persons.size) { clearInterval(this.timer); this.timer = 0; }
    }, 16);
  }

  async fetch() {
    const pair = new WebSocketPair(), client = pair[0], ws = pair[1];
    ws.accept();
    const c = { seen: Date.now() };
    c.drop = () => {
      if (!this.conns.delete(c)) return;
      try { ws.close(1000, ''); } catch (e) { /* 已斷 */ }
      c.peer.closed();
    };
    c.peer = this.gate.accept({ send: msg => { try { ws.send(JSON.stringify(msg)); } catch (e) { /* 已斷 */ } }, close: () => c.drop() });
    this.conns.add(c);
    this.run();
    ws.addEventListener('message', ev => { c.seen = Date.now(); c.peer.message(ev.data); });
    ws.addEventListener('close', () => c.drop());
    ws.addEventListener('error', () => c.drop());
    return new Response(null, { status: 101, webSocket: client });
  }
}
