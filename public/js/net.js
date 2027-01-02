/* ===== net.js — 連線層：只有進入線上模式才會 open()；斷線自動重連，離開即關閉並停止所有計時器 ===== */
(function (root) {
  'use strict';
  const KEY = 'paint-turf:session', PIN = 'paint-turf:backend';
  /* Render 免費主機冷啟動要數十秒，給久一點；HOLD 內斷線只重連同一台，房間和席位才找得回來 */
  const WAIT = { render: 25000, cloudflare: 10000 }, HOLD = 30000;
  /* 進線上先探測主伺服器 /health：等 Render 冷啟動最久 45 秒，期間每 2.5 秒重試（單次 3 秒逾時），健康就連它，45 秒逾時才改連備援 */
  const PROBE = 45000, PROBE_EVERY = 2500, PROBE_ONCE = 3000;
  let at = 0, since = 0;
  let ws = null, want = false, status = 'idle', retry = 0, timer = 0, pinger = 0, heard = 0, rtt = 0, hello = {}, memKey = '', probeSeq = 0;
  const on_ = {}, watchers = [];

  /* 存在 sessionStorage：重新整理可回到原席位，不同分頁是不同人 */
  function key() {
    let k = memKey; try { k = sessionStorage.getItem(KEY) || k; } catch (e) { /* 無痕 */ }
    if (!k) { const a = new Uint8Array(18); crypto.getRandomValues(a); k = Array.from(a, b => b.toString(16).padStart(2, '0')).join(''); }
    memKey = k; try { sessionStorage.setItem(KEY, k); } catch (e) { /* 無痕 */ }
    return k;
  }
  function set(s) { if (status === s) return; status = s; if (root.ServerOutage) root.ServerOutage.state(s === 'idle' ? 'idle' : s); watchers.forEach(f => f(s)); }

  function ends() {
    const c = root.Config, list = [{ id: 'render', url: c.serverUrl }];
    if (c.standbyUrl) list.push({ id: 'cloudflare', url: c.standbyUrl });
    return list;
  }
  /** pin：邀請連結或重新整理前所在的後端（'render'／'cloudflare'） */
  function open(profile, pin) {
    if (profile) hello = profile;
    if (want) return;
    const i = ends().findIndex(e => e.id === pin);
    at = Math.max(0, i); since = i < 0 ? 0 : Date.now();
    want = true; retry = 0;
    /* 指定後端（邀請／重新整理回房）或沒有備援：直接連，不探測 */
    if (i >= 0 || ends().length < 2 || typeof root.fetch !== 'function') { connect(); return; }
    /* 先探測主伺服器：等冷啟動最久 45 秒，健康就連它，逾時才連備援（探測本身也會把冷啟動的主伺服器叫醒） */
    set('connecting');
    const seq = ++probeSeq; let done = false, pt = 0, rt = 0;
    const finish = ok => { if (done || seq !== probeSeq || !want) return; done = true; clearTimeout(pt); clearTimeout(rt); at = ok ? 0 : 1; since = 0; connect(); };
    const deadline = Date.now() + PROBE;
    pt = setTimeout(() => finish(false), PROBE);
    const attempt = () => {
      if (done || seq !== probeSeq || !want) return;
      let settled = false;
      const retry = () => { if (settled || done) return; settled = true; if (Date.now() + PROBE_EVERY >= deadline) return; rt = setTimeout(attempt, PROBE_EVERY); };
      let ctrl = null, ot = 0;
      try { if (typeof root.AbortController === 'function') ctrl = new root.AbortController(); } catch (e) { ctrl = null; }
      if (ctrl) ot = setTimeout(() => { try { ctrl.abort(); } catch (e) { /* 已結束 */ } retry(); }, PROBE_ONCE);
      const opts = { cache: 'no-store' }; if (ctrl) opts.signal = ctrl.signal;
      try {
        root.fetch(ends()[0].url + '/health', opts).then(r => { clearTimeout(ot); if (r && r.ok) finish(true); else retry(); }, () => { clearTimeout(ot); retry(); });
      } catch (e) { clearTimeout(ot); retry(); }
    };
    attempt();
  }
  /** 這一台連不上：超過保留時間就換另一台 */
  function lost() {
    const n = ends().length;
    if (n > 1 && (!since || Date.now() - since > HOLD)) { at = (at + 1) % n; since = 0; retry = 0; }
    again();
  }
  function connect() {
    clearTimeout(timer);
    if (!want || ws) return;
    const cfg = root.Config;
    if (cfg.status !== 'ok' || !cfg.serverUrl) { set('unset'); return; }
    set(retry ? 'retrying' : 'connecting');
    const end = ends()[at] || ends()[0];
    const u = new URL(end.url); u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:'; u.pathname = u.pathname.replace(/\/+$/, '') + '/ws';
    let me; try { me = ws = new WebSocket(u); } catch (e) { lost(); return; }
    const slow = setTimeout(() => { if (ws === me && me.readyState === 0) { ws = null; me.close(); lost(); } }, WAIT[end.id]);
    me.onopen = () => {
      clearTimeout(slow);
      if (ws !== me) { me.close(); return; }
      retry = 0; heard = Date.now(); since = 0;
      try { sessionStorage.setItem(PIN, end.id); } catch (e) { /* 無痕 */ }
      me.send(JSON.stringify(Object.assign({ type: 'hello', key: key() }, hello)));
      const beat = () => { if (Date.now() - heard > 9000 && !document.hidden) { ws = null; clearInterval(pinger); me.close(); since = Date.now(); again(); return; } send({ type: 'ping', t: performance.now() }); };
      clearInterval(pinger); pinger = setInterval(beat, 2000); beat();
      set('open');
    };
    me.onmessage = e => {
      if (ws !== me) return;
      heard = Date.now();
      let m; try { m = JSON.parse(e.data); } catch (err) { return; }
      if (m.type === 'pong') { const r = performance.now() - m.t; if (r >= 0 && r < 9000) rtt = rtt ? rtt * 0.7 + r * 0.3 : r; }
      if (m.type === 'replaced') { close(); }
      (on_[m.type] || []).forEach(f => f(m));
    };
    me.onclose = () => {
      clearTimeout(slow); if (ws !== me) return; ws = null; clearInterval(pinger);
      if (status === 'open') { since = Date.now(); again(); } else lost();
    };
  }
  function again() { if (!want) { set('idle'); return; } retry++; rtt = 0; set('retrying'); clearTimeout(timer); timer = setTimeout(connect, Math.min(8000, 500 * Math.pow(1.6, retry))); }
  function close() { want = false; probeSeq++; clearTimeout(timer); clearInterval(pinger); rtt = 0; const w = ws; ws = null; if (w) try { w.close(); } catch (e) { /* 已關 */ } set('idle'); }
  function send(m) { if (!ws || ws.readyState !== 1) return false; ws.send(JSON.stringify(m)); return true; }

  root.Net = { open, close, send, on(t, f) { (on_[t] = on_[t] || []).push(f); }, watch(f) { watchers.push(f); }, profile(p) { hello = p; }, get backend() { return (ends()[at] || ends()[0]).id; },
    get pinned() { try { return sessionStorage.getItem(PIN); } catch (e) { return null; } }, get status() { return status; }, get rtt() { return rtt; } };
})(typeof self !== 'undefined' ? self : this);
