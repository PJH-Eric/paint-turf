/* ===== scripts/failover-check.js — 主要後端故意連不上，確認前端切到 Cloudflare 備援並能打完一局 =====
 * 先另開一個終端機：npx wrangler dev --port 8787 --var GAME_ALLOWED_ORIGIN:*
 * 用法：node scripts/failover-check.js [備援網址]
 */
'use strict';
const fs = require('fs'), path = require('path'), { launch, sleep } = require('./browser.js'), { createServer } = require('../server.js');
const spare = process.argv[2] || 'http://127.0.0.1:8787', OUT = path.join(__dirname, '..', 'shots');

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const site = createServer().server;
  await new Promise(r => site.listen(0, r));
  const url = 'http://localhost:' + site.address().port, b = await launch(), bad = [];
  const check = (ok, text) => { if (!ok) bad.push(text); };
  try {
    const host = await b.page({ w: 1024, h: 768 }), guest = await b.page({ w: 375, h: 812, touch: true });
    await host.goto(url + '/?lang=zh-Hant&server=http://127.0.0.1:18999&standby=' + encodeURIComponent(spare));
    await host.tap('home.online'); await host.until("Net.status==='open'", 40000);
    check(await host.eval("Net.backend") === 'cloudflare', '房主沒有切到備援');
    await host.until("!document.querySelector('.spare').hidden", 3000);
    await host.until("!document.querySelector('[data-t=\"lobby.loading\"]')", 8000);
    await sleep(2500);
    await host.shot(path.join(OUT, 'failover-lobby.png'));
    await host.tap('lobby.create'); await host.until("App.screen==='room'");
    await host.tap('inv.player'); await host.until("!!document.querySelector('.input.link')");
    const link = await host.eval("document.querySelector('.input.link').value");
    check(new URL(link).searchParams.get('backend') === 'cloudflare', '邀請連結沒有指定備援：' + link);
    await host.press('Escape');
    await guest.goto(link);
    await guest.until("!!document.querySelector('[data-t=\"inv.go\"]')", 20000);
    await guest.tap('inv.go'); await guest.until("App.screen==='room'");
    await guest.tap('room.ready'); await host.until("!document.querySelector('[data-t=\"room.start\"]').disabled");
    await host.tap('room.start');
    await Promise.all([host, guest].map(p => p.until("App.screen==='game'&&Game.session.view.phase==='playing'", 15000)));
    const x = await host.eval('Game.session.view.players[Game.session.me].x');
    await host.key('keyDown', 'ArrowRight'); await sleep(900); await host.key('keyUp', 'ArrowRight');
    check(await host.eval('Game.session.view.players[Game.session.me].x') > x + 1, '備援對局不能移動');
    /* 一直按著方向鍵，免得被閒置規則判棄權 */
    await host.key('keyDown', 'ArrowDown');
    await guest.shot(path.join(OUT, 'failover-guest.png'));
    /* 重新整理：要回到同一台備援的原房間 */
    await guest.goto(await guest.eval('location.href'));
    await guest.until("App.screen==='game'&&!!Game.session", 30000);
    await sleep(300); await guest.key('keyDown', 'ArrowUp');
    await Promise.all([host, guest].map(p => p.until("!!document.querySelector('.dialog.res')", 120000)));
    const r = await Promise.all([host, guest].map(p => p.eval("document.querySelector('.r0 b').textContent")));
    check(r[0] === r[1], '兩端結算不同 ' + r);
    for (const [i, p] of [host, guest].entries()) p.errors.filter(e => !/127\.0\.0\.1:18999/.test(e)).forEach(e => bad.push('玩家' + i + ' JS：' + e));
  } catch (e) { bad.push(e.message); }
  await b.close(); site.close(); site.closeAllConnections();
  console.log(bad.length ? 'FAIL\n' + bad.join('\n') : '備援切換、邀請、對局、重新整理回房、結算全部通過');
  process.exit(bad.length ? 1 : 0);
})();
