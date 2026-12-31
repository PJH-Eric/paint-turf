/* ===== scripts/browser.js — 零依賴的瀏覽器操作工具（直接用 Chrome DevTools Protocol） =====
 * 瀏覽器位置：環境變數 CHROME_PATH → 系統安裝的 Chrome／Edge（一律用暫存設定檔，不碰使用者資料）
 */
'use strict';
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');

function find() {
  const list = [process.env.CHROME_PATH];
  for (const r of [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA]) if (r) list.push(path.join(r, 'Google/Chrome/Application/chrome.exe'), path.join(r, 'Microsoft/Edge/Application/msedge.exe'));
  list.push('/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
  const f = list.find(p => p && fs.existsSync(p));
  if (!f) throw new Error('找不到 Chrome，請設定 CHROME_PATH');
  return f;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function launch() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-audit-'));
  const proc = spawn(find(), ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + dir, '--no-first-run', '--mute-audio', '--hide-scrollbars=false', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const url = await new Promise((ok, no) => { let s = ''; proc.stderr.on('data', d => { s += d; const m = s.match(/ws:\/\/\S+/); if (m) ok(m[0]); }); proc.on('exit', () => no(new Error('瀏覽器啟動失敗 ' + s))); setTimeout(() => no(new Error('瀏覽器啟動逾時')), 20000).unref(); });
  const ws = new WebSocket(url); await new Promise(r => { ws.onopen = r; });
  let id = 0; const wait = new Map(), subs = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { const w = wait.get(m.id); wait.delete(m.id); m.error ? w[1](new Error(m.error.message)) : w[0](m.result); } else (subs.get(m.sessionId) || (() => {}))(m); };
  const cmd = (method, params, sessionId) => new Promise((a, b) => { wait.set(++id, [a, b]); ws.send(JSON.stringify({ id, method, params, sessionId })); });

  /** 每一頁用獨立的瀏覽情境（儲存互不相通），等同不同裝置的玩家 */
  async function page(o) {
    const { browserContextId } = await cmd('Target.createBrowserContext', {});
    const { targetId } = await cmd('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId } = await cmd('Target.attachToTarget', { targetId, flatten: true });
    const c = (m, p) => cmd(m, p || {}, sessionId), errors = [], requests = [];
    subs.set(sessionId, m => {
      if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails; errors.push((d.exception && d.exception.description || d.text).split('\n').slice(0, 3).join(' ')); }
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.value || a.description).join(' '));
      if (m.method === 'Network.requestWillBeSent') requests.push(m.params.request.url);
      if (m.method === 'Network.webSocketCreated') requests.push(m.params.url);
    });
    for (const d of ['Page', 'Runtime', 'Network']) await c(d + '.enable');
    const P = {
      errors, requests, cmd: c,
      size: (w, h, touch) => c('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: !!touch }).then(() => c('Emulation.setTouchEmulationEnabled', { enabled: !!touch })),
      init: source => c('Page.addScriptToEvaluateOnNewDocument', { source }),
      async goto(u) { await c('Page.navigate', { url: u }); await P.until("document.readyState==='complete'&&!!window.App&&!!App.screen"); },
      async eval(x) { const r = await c('Runtime.evaluate', { expression: typeof x === 'function' ? '(' + x + ')()' : x, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception ? r.exceptionDetails.exception.description : r.exceptionDetails.text); return r.result.value; },
      async until(x, ms) { const end = Date.now() + (ms || 10000); for (;;) { try { if (await P.eval(x)) return; } catch (e) { if (Date.now() > end) throw e; } if (Date.now() > end) throw new Error('等待逾時：' + x); await sleep(50); } },
      async rect(sel) { const r = await P.eval('(()=>{const e=document.querySelector(' + JSON.stringify(sel) + ');if(!e)return null;e.scrollIntoView({block:"nearest"});const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2,w:r.width}})()'); if (!r || !r.w) throw new Error('找不到 ' + sel); return r; },
      async click(sel) { const r = await P.rect(sel); await P.mouse('mousePressed', r.x, r.y); await P.mouse('mouseReleased', r.x, r.y); },
      mouse: (type, x, y) => c('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 }),
      /** 用翻譯 key 找按鈕，跟語言無關 */
      tap: key => P.click('.mask:last-child [data-t="' + key + '"], .mask:last-child [data-ta="' + key + '"], #screen [data-t="' + key + '"]:not([inert] *), #tools [data-ta="' + key + '"], #screen [data-ta="' + key + '"]:not([inert] *)'),
      key: (type, code, key, vk) => c('Input.dispatchKeyEvent', { type, code, key: key || code, windowsVirtualKeyCode: vk || { Escape: 27, Tab: 9, Enter: 13, ArrowDown: 40, ArrowRight: 39, ArrowLeft: 37, ArrowUp: 38, Space: 32 }[code] }),
      async press(code) { await P.key('keyDown', code); await P.key('keyUp', code); },
      type: text => c('Input.insertText', { text }),
      async shot(file) { const r = await c('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); },
      close: () => cmd('Target.disposeBrowserContext', { browserContextId })
    };
    if (o) await P.size(o.w, o.h, o.touch);
    return P;
  }
  return { page, async close() { try { await Promise.race([cmd('Browser.close'), sleep(1500)]); } catch (e) { /* 已關 */ } for (let i = 0; i < 30 && proc.exitCode === null; i++) await sleep(100); if (proc.exitCode === null) proc.kill(); await sleep(500); try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch (e) { /* 暫存檔被占用就留給系統清 */ } } };
}
module.exports = { launch, sleep };
