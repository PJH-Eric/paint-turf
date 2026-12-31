/* ===== gate.js — 連線入口：限速、hello 驗證、同一人重複連線的處理 =====
 * Node 版（server.js）與 Cloudflare 版（cloudflare/worker.mjs）共用這一份，兩邊行為不會漂移。
 */
'use strict';
const { createHub } = require('./rooms.js');

const MAX_TEXT = 2000;

function createGate(hubOpt) {
  const socks = new Map();   /* key → 目前這條連線 */
  /* 同一則訊息常要連續送給整個房間，只轉一次文字 */
  let last = null, text = '';
  const encode = msg => { if (msg !== last) { last = msg; text = JSON.stringify(msg); } return text; };
  const hub = createHub(Object.assign({ emit(key, msg) { const s = socks.get(key); if (s) s.send(encode(msg)); } }, hubOpt));
  /** conn: { send(text), close() }；回傳 { key, message(text), closed() } */
  function accept(conn) {
    let key = null, budget = 120, at = Date.now();
    return {
      get key() { return key; },
      message(text) {
        /* 每條連線每秒最多約 60 則、可短暫累積；超量直接忽略 */
        const t = Date.now(); budget = Math.min(120, budget + (t - at) * 0.06); at = t;
        if (budget < 1 || typeof text !== 'string' || text.length > MAX_TEXT) return;
        budget--;
        let m; try { m = JSON.parse(text); } catch (e) { return; }
        if (!m || typeof m.type !== 'string') return;
        if (!key) {
          if (m.type !== 'hello' || typeof m.key !== 'string' || !/^[\w-]{16,64}$/.test(m.key)) return;
          key = m.key;
          const old = socks.get(key);
          socks.set(key, conn);
          if (old) { old.send(encode({ type: 'replaced' })); old.close(); }
          hub.connect(key, m);
          return;
        }
        if (socks.get(key) === conn) hub.handle(key, m);
      },
      closed() { if (key && socks.get(key) === conn) { socks.delete(key); hub.disconnect(key); } }
    };
  }
  return { hub, accept };
}

module.exports = { createGate, MAX_TEXT };
