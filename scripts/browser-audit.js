/* ===== scripts/browser-audit.js — 全畫面巡檢：畫面 × 尺寸 × 語言，外加單機與三人線上流程 =====
 * 用法：node scripts/browser-audit.js [只跑的項目 screens|solo|online|touch]；截圖在 shots/
 */
'use strict';
const fs = require('fs'), path = require('path'), { launch, sleep } = require('./browser.js'), { createServer } = require('../server.js');
const OUT = path.join(__dirname, '../shots'); fs.mkdirSync(OUT, { recursive: true });
const SIZES = [[280, 560, 1], [320, 568, 1], [360, 740, 1], [375, 812, 1], [412, 915, 1], [844, 390, 1], [812, 375, 1], [768, 1024, 1], [1024, 1366, 1], [1024, 768, 1], [1366, 768, 0], [1440, 900, 0], [1920, 1080, 0]], LANGS = ['zh-Hant', 'zh-Hans', 'en'];
const bad = []; const check = (ok, what) => { if (!ok) bad.push(what); };

/* 在頁面裡執行：找出溢出、被裁切、被蓋住或太小的控制項 */
function inspect() {
  const out = [], W = innerWidth, H = innerHeight, name = e => (e.className || e.tagName) + '「' + (e.textContent.trim() || e.getAttribute('aria-label') || '').slice(0, 18) + '」';
  if (document.documentElement.scrollWidth > W + 1) out.push('整頁水平溢出');
  const top = document.querySelector('.mask:last-child'), scope = top || document.getElementById('app');
  for (const e of scope.querySelectorAll('.page,.dialog,.dialog-body,.side,.score,.home-in')) if (e.scrollWidth > e.clientWidth + 2) out.push('水平溢出 ' + e.className);
  for (const e of [...scope.querySelectorAll('button,a.btn,input,[role=slider]'), ...document.querySelectorAll('#tools button')]) {
    if (!e.getClientRects().length || e.closest('[hidden]')) continue;
    if (!e.closest('#tools')) e.scrollIntoView({ block: 'center' });
    const r = e.getBoundingClientRect();
    if (r.left < -1 || r.right > W + 1 || r.top < -1 || r.bottom > H + 1) out.push('超出畫面 ' + name(e));
    if (r.height < 37 || r.width < 37) out.push('太小 ' + name(e) + Math.round(r.width) + 'x' + Math.round(r.height));
    if (e.scrollWidth > e.clientWidth + 2 && e.tagName !== 'INPUT') out.push('文字被裁 ' + name(e));
    const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (at !== e && !e.contains(at) && !(top && e.closest('#tools'))) out.push('被蓋住 ' + name(e) + ' ← ' + (at ? at.className || at.tagName : '無'));
  }
  /* 計分條與名牌不能超出畫面，也不能壓到小地圖和按鈕 */
  const rects = q => [...document.querySelectorAll(q)].map(e => e.getBoundingClientRect()).filter(r => r.width);
  for (const r of rects('.score,.rk')) { if (r.left < 0 || r.right > W) out.push('計分排名超出畫面'); for (const m of rects('.minimap,.hud-tl,.zoom,#tools')) if (r.left < m.right && r.right > m.left && r.top < m.bottom && r.bottom > m.top) out.push('計分排名壓到其他元件'); }
  for (const e of document.querySelectorAll('.sc,.res-share span,.res-list .who')) if (e.scrollWidth > e.clientWidth + 1) out.push('分數被裁 ' + e.textContent);
  /* 英文單字被從中間斷開 */
  for (const e of scope.querySelectorAll('h1 span,h2,h3,button span,button[data-t],b[data-t],small[data-t],p[data-t]')) {
    const n = e.firstChild; if (!n || n.nodeType !== 3 || !e.getClientRects().length) continue;
    for (const m of n.data.matchAll(/[A-Za-z]+/g)) { const g = document.createRange(); g.setStart(n, m.index); g.setEnd(n, m.index + m[0].length); const q = [...g.getClientRects()]; if (q.length > 1 && q[q.length - 1].top > q[0].top + 4) { out.push('單字斷行 ' + m[0]); break; } }
  }
  const t = document.getElementById('tools').getBoundingClientRect(), hit = q => { const r = q.getBoundingClientRect(); return r.width && r.left < t.right && r.right > t.left && r.top < t.bottom - 3 && r.bottom > t.top; };
  for (const e of document.querySelectorAll('.bar h1 span,.score,.hud-tl,.home-in,.dialog,.minimap')) if (!e.closest('.page') || e.closest('.page').scrollTop === 0 || e.closest('.dialog')) if ((!top || e.closest('.mask')) && hit(e)) out.push('撞到工具列 ' + e.className);
  const lc = document.querySelector('.lc-bubble,.lc-panel'); if (App.screen !== 'lobby' && lc && lc.getClientRects().length) out.push('大廳聊天出現在 ' + App.screen);
  for (const e of document.querySelectorAll('select,input[type=checkbox],input[type=range]')) out.push('原生控制項 ' + e.tagName);
  scope.querySelectorAll('.page').forEach(e => { e.scrollTop = 0; });
  return out;
}

async function screens(b, url, w, h, touch, lang) {
  const tag = w + 'x' + h + '-' + lang, p = await b.page({ w, h, touch }), look = async n => { await sleep(180); for (const x of await p.eval(inspect)) bad.push(tag + ' ' + n + '：' + x); if (lang === 'zh-Hant' || w < 400 || n === 'room') await p.shot(path.join(OUT, n + '-' + tag + '.png')); };
  await p.init('window.PT_FAST=1.8;');
  await p.goto(url + '/?lang=' + lang); await look('home'); await p.tap('home.look'); await look('looks'); await p.press('Escape');
  await p.tap('home.how'); await look('how'); await p.press('Escape'); await p.tap('settings'); await look('settings'); await p.press('Escape');
  await p.tap('home.solo'); await look('solo'); await p.eval("Store.solo.teams="+(w<500?'[1,1,2,4]':'[2,2,2,2]')+";Store.solo.map=" + JSON.stringify(['meadow', 'pebbles', 'ridges', 'candy', 'night', 'candy'][SIZES.findIndex(s => s[0] === w)])); await p.tap('solo.start'); await sleep(250);
  await p.eval("document.querySelector('.side').hidden&&document.querySelector('.panel-btn').offsetParent&&document.querySelector('.panel-btn').click()"); await look('game'); await p.eval("Store.settings.useLeft=true;Game.applySettings();Game.session.view.players[0].item='bomb'"); await look('game-left'); for (const k of ['trap', 'giant', 'shot', 'raid', 'ball']) { await p.eval("Game.session.view.players[0].item='" + k + "'"); await look('game-' + k); }
  await p.until("!!document.querySelector('.dialog.res')"); await look('result');
  check(await p.eval("[...document.querySelectorAll('.res-share b')].reduce((a,b)=>a+parseFloat(b.textContent),0).toFixed(1)==='100.0'"), tag + ' 結算數字不符');
  await p.tap('res.share'); await p.until("!document.querySelector('.share-img').hidden"); await look('share'); await p.press('Escape'); await p.tap('res.home'); await p.tap('home.rec'); await look('records'); await p.tap('back');
  check(!p.requests.some(u => /^ws|health/.test(u)), tag + ' 單機流程出現後端連線');
  await p.tap('home.online'); await p.until("Net.status==='open'"); await sleep(300); await look('lobby'); await p.eval("Object.defineProperty(Net,'backend',{get:()=>'cloudflare',configurable:true});Online.relabel()"); check(await p.eval("document.querySelector('.spare').getClientRects().length>0"), '備援提示沒顯示'); await look('lobby-spare'); await p.eval("Object.defineProperty(Net,'backend',{get:()=>'render',configurable:true});Online.relabel()");
  await p.tap('lobby.private'); await p.until("App.screen==='room'");
  await p.eval("for(let i=0;i<7;i++)Net.send({type:'addai',level:'hard',team:i%4})"); await p.until("Online.room.seats.every(s=>s.kind!=='empty')"); await look('room'); await p.eval("document.querySelector('.seat.t1 button').click()"); await look('aiset'); await p.press('Escape');
  await p.tap('inv.player'); await p.until("!!document.querySelector('.link')"); await look('invite'); await p.press('Escape');
  p.errors.forEach(e => bad.push(tag + ' JS：' + e)); await p.close();
}

async function solo(b, url) {
  const p = await b.page({ w: 1024, h: 768 }), F = "Game.session.view"; await p.init('window.PT_FAST=14;'); await p.goto(url + '/?lang=zh-Hant');
  await p.tap('home.solo'); await p.eval("Store.solo.teams=[1,1,0,0];Store.solo.level='easy'"); await p.tap('solo.start');
  check(await p.eval("!!document.querySelector('.count span')"), 'solo 沒有倒數'); await p.until(F + ".phase==='playing'");
  const x = await p.eval(F + '.players[0].x'); await p.key('keyDown', 'ArrowDown'); await sleep(700); await p.key('keyUp', 'ArrowDown'); check(await p.eval(F + '.players[0].y>1'), 'solo 鍵盤不能動');
  const Z = 'Store.settings.zoom'; await p.key('keyDown', 'Equal', '+', 187); await p.key('keyUp', 'Equal', '+', 187); check(await p.eval(Z) === 1.2, '＋鍵不能放大'); await p.tap('game.zoomout'); await p.tap('game.zoomout'); check(await p.eval(Z + '<0.9&&' + Z + '>0.8'), '－按鈕不能縮小');
  for (let i = 0; i < 8; i++) await p.cmd('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 600, y: 400, deltaX: 0, deltaY: 100 }); await sleep(150); check(await p.eval(Z + "===0.5&&document.querySelector('[data-ta=\"game.zoomout\"]').disabled"), '滾輪或縮小下限不對'); await sleep(500); await p.shot(path.join(OUT, 'zoom-out.png')); await p.eval(Z + '=1;Game.applySettings()');
  await p.mouse('mousePressed', 600, 400);
  for (const deg of [20, 75, 130, 200, 290, 340]) { const a = deg * Math.PI / 180; await p.mouse('mouseMoved', 600 + Math.cos(a) * 55, 400 + Math.sin(a) * 55); await sleep(120); const got = await p.eval('(()=>{const q=' + F + '.players[0];return Math.atan2(q.vy,q.vx)*180/Math.PI})()'); check(Math.abs(Math.sin((got - deg) * Math.PI / 180)) < 0.04, '拖曳角度 ' + deg + ' 實得 ' + got); }
  await p.mouse('mouseReleased', 600, 400); await sleep(60);
  await p.mouse('mousePressed', 500, 500); await p.mouse('mouseMoved', 400, 500); await sleep(600); check(await p.eval(F + '.players[0].vx<-4'), 'solo 拖曳不能動'); await p.mouse('mouseReleased', 400, 500);
  await p.eval(F + ".players[0].item='bomb'"); await sleep(150); check(await p.eval("!document.querySelector('.use-tip').hidden"), '拿到道具沒有說明'); await p.press('Space'); await sleep(150); check(await p.eval(F + '.players[0].item===null'), 'solo 空白鍵不能用道具'); await sleep(150); check(await p.eval("document.querySelector('.use-tip').hidden"), '用掉道具後說明沒收起');
  const space = async () => { await p.cmd('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Space', key: ' ', text: ' ', windowsVirtualKeyCode: 32 }); await p.cmd('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Space', key: ' ', windowsVirtualKeyCode: 32 }); };
  for (const k of ['game.zoomin', 'game.zoomout', 'settings']) { await p.tap(k); await sleep(120); if (k === 'settings') { await p.press('Escape'); await sleep(200); } await p.eval(F + ".players[0].item='bomb'"); const z = await p.eval(Z); await space(); await sleep(150); check(await p.eval(F + ".players[0].item===null&&!document.querySelector('.mask')&&" + Z + '===' + z), '按過 ' + k + ' 後空白鍵不只用道具'); }
  await p.eval(Z + '=1;Game.applySettings()');
  const order = "[...document.querySelectorAll('.rk:not([hidden])')].sort((a,b)=>a.getBoundingClientRect().left-b.getBoundingClientRect().left).map(c=>c.classList.contains('me')+c.querySelector('b').textContent).join()";
  for (const [mine, want] of [[90000, 'true1,false2'], [0, 'false1,true2']]) { await p.eval(F + '.players[0].painted=' + mine + ';' + F + '.players[1].painted=40000'); await sleep(450); const got = await p.eval(order); check(got === want, '上方排名沒有即時變動：' + got); }
  await p.eval(F + '.players[0].painted=' + F + '.players[1].painted=100');
  await p.eval(F + ".players[0].item='dash'"); await sleep(150); await p.click('.use'); await sleep(100); check(await p.eval(F + '.players[0].dash>0'), 'solo 道具鈕無效');
  await p.press('Escape'); await sleep(100); const t = await p.eval(F + '.timeLeft'); await sleep(500); check(await p.eval(F + '.timeLeft') === t, 'solo 暫停沒停');
  await p.press('Escape'); await sleep(300); check(await p.eval(F + '.timeLeft') < t, 'solo Esc 沒恢復');
  await p.tap('settings'); await sleep(80); const t2 = await p.eval(F + '.timeLeft'); await p.tap('language'); await p.click('.lang-o[lang=en]'); await sleep(300); check(await p.eval(F + ".timeLeft===" + t2 + "&&document.querySelector('.dialog h2').textContent==='Settings'"), 'solo 設定中切語言或暫停失敗');
  await p.press('Escape'); await sleep(150); const here = await p.eval('location.href'); await p.tap('settings'); await sleep(150); await p.eval('history.back()'); await sleep(250); check(await p.eval("!document.querySelector('.mask')&&!Game.session.paused&&location.href===" + JSON.stringify(here)), 'solo 上一頁沒有關掉設定');
  await p.key('keyDown', 'ArrowDown'); await sleep(200); const mv = await p.eval("(async()=>{const e=document.querySelector('.minimap');let last='',n=0;for(let i=0;i<30;i++){await new Promise(requestAnimationFrame);const h=e.toDataURL();if(h!==last)n++;last=h}return n})()"); await p.key('keyUp', 'ArrowDown'); check(mv > 24, '小地圖移動不連續 ' + mv + '/30');
  await p.tap('game.leave'); await sleep(100); await p.tap('cancel'); await sleep(250); check(await p.eval('!Game.session.paused'), 'solo 取消離開後沒恢復');
  await p.until("!!document.querySelector('.dialog.res')", 20000); const id = await p.eval('Game.session.matchId'); check(await p.eval('Store.records().total.games') === 1, 'solo 紀錄沒存');
  const end = await p.eval(F + '.players[0].x'); await p.key('keyDown', 'ArrowRight'); await sleep(300); await p.key('keyUp', 'ArrowRight'); check(await p.eval(F + '.players[0].x') === end && await p.eval("document.getElementById('app').inert"), 'solo 結算後還能操作');
  for (let i = 0; i < 8; i++) await p.press('Tab'); check(await p.eval("!!document.activeElement.closest('.dialog')"), 'solo 焦點跑出結算');
  await p.eval("window.__sh=null;navigator.canShare=()=>true;navigator.share=d=>{window.__sh=d;return Promise.reject(Object.assign(new Error,{name:'AbortError'}))}");
  await p.tap('res.share'); await p.until("!document.querySelector('.share-img').hidden"); await p.tap('share.image'); await sleep(80); check(await p.eval("Object.keys(__sh).join()==='files'&&__sh.files[0].type==='image/png'&&__sh.files[0].size>20000"), '分享內容不對'); await p.press('Escape');
  await p.tap('res.again'); await sleep(150); check(await p.eval("Game.session.matchId!==" + JSON.stringify(id) + "&&" + F + ".phase==='countdown'&&!document.querySelector('.mask')"), 'solo 再來一局沒有重新倒數');
  await p.goto(url); check(await p.eval("Store.records().total.games===1&&I18N.lang==='en'"), '重新整理後紀錄或語言沒保留'); await sleep(200); check(!(await p.eval('Sound.debug().running')), '離開後音樂還在');
  for (const [q, want] of [['?lobby=javascript:alert(1)', 'pjh-eric'], ['?lobby=/hub/', '/hub/']]) { await p.goto(url + '/' + q); check((await p.eval('App.hubUrl()') || '').includes(want), '大廳網址 ' + q); }
  p.errors.forEach(e => bad.push('solo JS：' + e));
}

/* 兩指同時操作：左手拖曳移動、右手按道具；以及 8 人長局的繪圖耗時 */
async function touch(b, url) {
  const p = await b.page({ w: 1024, h: 768, touch: 1 }), V = 'Game.session.view'; await p.goto(url + '/?lang=zh-Hant');
  await p.eval("Store.solo.teams=[2,2,2,2];Store.solo.level='hard';Store.solo.map='night';Store.solo.time=120"); await p.tap('home.solo'); await p.tap('solo.start'); await p.until(V + ".phase==='playing'", 8000);
  await p.eval(V + ".players[0].item='bomb'"); await sleep(120); const u = await p.rect('.use'), x = await p.eval(V + '.players[0].y'), t = (type, pts) => p.cmd('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  await t('touchStart', [[500, 400]]); await t('touchMove', [[500, 490]]); await sleep(200); await t('touchStart', [[500, 490], [u.x, u.y]]); await sleep(100); await t('touchEnd', [[500, 490]]); await sleep(500);
  check(await p.eval(V + '.players[0].item===null'), '觸控：移動時按不了道具'); check(await p.eval(V + '.players[0].y') > x + 1, '觸控：按道具後停下來了'); await t('touchEnd', []); await sleep(150); check(await p.eval(V + '.players[0].vx===0&&!document.querySelector(".stick")'), '觸控：放開後沒停下');
  const ms = await p.eval(`(async()=>{const s=Game.session,v=s.view,b=v.players.map((q,i)=>AI.createBrain('hard',i+1));let n=0;while(v.phase==='playing'&&v.timeLeft>8){const i={};v.players.forEach((q,k)=>{i[k]=AI.think(b[k],v,q,Rules.DT)});Rules.step(v,i,Rules.DT);if(++n%200===0)await new Promise(r=>setTimeout(r))}await new Promise(r=>setTimeout(r,1200));const cv=document.querySelector('.scene'),d=[];const rd=Render.create(cv);rd.opts.zoom=0.5;for(let i=0;i<70;i++){const t=performance.now();rd.draw(v,0,0,i/60,1/60,null);d.push(performance.now()-t)}return d.slice(10).sort((a,c)=>a-c)[54]})()`);
  console.log('8 人長局，每格繪圖 90% 在 ' + ms.toFixed(1) + ' ms 內'); check(ms < 12, '長局繪圖太慢 ' + ms); p.errors.forEach(e => bad.push('touch JS：' + e));
}

async function online(b, url) {
  const [a, c, s] = await Promise.all([b.page({ w: 1280, h: 800 }), b.page({ w: 375, h: 812, touch: 1 }), b.page({ w: 768, h: 1024, touch: 1 })]);
  await Promise.all([a, c, s].map((p, i) => p.goto(url + '/?lang=' + LANGS[i]))); await a.tap('home.online'); await a.until("Net.status==='open'"); await a.tap('lobby.create'); await a.until("App.screen==='room'");
  const link = async role => { await a.tap('inv.' + role); await a.until("!!document.querySelector('.link')"); const u = await a.eval("document.querySelector('.link').value"); await a.press('Escape'); await sleep(100); return u; };
  const u1 = await link('player'), u2 = await link('spec');
  await c.goto(u1); await c.until("!!document.querySelector('[data-t=\"inv.go\"]')"); check(await c.eval("App.screen==='lobby'&&!Online.room"), '邀請連結未停在大廳'); await c.eval("document.querySelector('.me-row input').value='<b>小明</b>'"); await c.tap('inv.go'); await c.until("App.screen==='room'"); check(await c.eval("Online.room.seats[1].name==='b小明/b'&&!location.search.includes('invite')"), '邀請加入的暱稱或網址不對');
  await s.goto(u2); await s.until("!!document.querySelector('[data-t=\"inv.go\"]')"); await s.tap('inv.go'); await s.until("App.screen==='room'"); check(await s.eval('Online.room.you.seat===-1'), '觀戰邀請變成玩家');
  await c.click('.chat-f input'); await c.type('<img src=x onerror=alert(1)>'); await c.press('Enter'); await c.eval("document.querySelector('.chat-f').requestSubmit()"); await a.until("document.querySelector('.chat-log').textContent.includes('<img')"); check(await a.eval("!document.querySelector('.chat-log img')"), '聊天出現 HTML');
  await c.tap('room.ready'); await a.until('!Online.room.block'); await a.tap('room.start'); await Promise.all([a, c, s].map(p => p.until("App.screen==='game'&&Game.session.view.phase==='playing'")));
  await a.key('keyDown', 'ArrowRight'); await sleep(900); await a.shot(path.join(OUT, 'online-host.png')); await c.shot(path.join(OUT, 'online-phone.png')); await s.shot(path.join(OUT, 'online-spec.png'));
  check(await s.eval("!document.querySelector('.use')&&!!document.querySelector('.rk.t0')"), '觀戰看到操作鈕'); await s.click('button.rk.t1');
  for (const x of await s.eval(inspect)) bad.push('觀戰畫面：' + x);
  await c.eval('location.reload()'); await sleep(300); await c.until("window.App&&App.screen==='game'&&Game.session.view.phase==='playing'"); await sleep(400); await a.key('keyUp', 'ArrowRight'); await sleep(400);
  const canvas = p => p.eval('Game.session.view.canvas.area.join()'); const [k1, k2, k3] = await Promise.all([a, c, s].map(canvas)); check(k1 === k2 && k1 === k3, '三端畫布不同 ' + [k1, k2, k3]);
  await Promise.all([a, c, s].map(p => p.until("!!document.querySelector('.dialog.res')", 15000))); const r = await Promise.all([a, c, s].map(p => p.eval("document.querySelector('.r0 b').textContent"))); check(new Set(r).size === 1, '三端結算不同 ' + r); await s.shot(path.join(OUT, 'online-spec-result.png'));
  await c.tap('res.again'); await c.until("App.screen==='room'"); await a.until('!Online.room.block'); await a.tap('res.again'); await Promise.all([a, c, s].map(p => p.until("App.screen==='game'&&Game.session.view.phase==='countdown'")));
  await c.tap('game.leave'); await sleep(80); await c.click('.mask .btn.danger'); await c.until("App.screen==='lobby'"); await a.until("!!document.querySelector('.dialog.res')"); await a.tap('res.home'); await s.until("App.screen==='lobby'"); check(await a.eval("App.screen==='home'&&Net.status==='idle'"), '回首頁後仍連線');
  const n = a.requests.length; await sleep(2500); check(a.requests.length === n, '離開線上後仍有連線');
  await c.tap('lobby.quick'); await c.until("App.screen==='room'"); check(await c.eval("document.querySelector('#toasts').textContent.length>0"), '快速加入沒有告知開了新房');
  for (const [i, p] of [a, c, s].entries()) p.errors.forEach(e => bad.push('online' + i + ' JS：' + e));
}

(async () => {
  const only = process.argv[2], t0 = Date.now(), mk = o => new Promise(r => { const s = createServer(o).server; s.listen(0, () => r('http://localhost:' + s.address().port)); });
  const [u1, u2] = await Promise.all([mk(), mk({ hub: { quick: { count: 0.6, time: 7 } } })]), b = await launch();
  const run = async (n, f) => { try { await f(); } catch (e) { bad.push(n + ' 中斷：' + e.message.slice(0, 300)); } };
  try {
    const jobs = [];
    if (!only || only === 'screens') for (const [w, h, t] of SIZES) for (const l of LANGS) jobs.push(() => run(w + 'x' + h + '-' + l, () => screens(b, u1, w, h, t, l)));
    if (!only || only === 'online') await run('online', () => online(b, u2));
    if (!only || only === 'solo') await run('solo', () => solo(b, u1));
    if (!only || only === 'touch') await run('touch', () => touch(b, u1));
    await Promise.all(Array.from({ length: 6 }, async () => { while (jobs.length) await jobs.shift()(); }));
  } finally { await b.close(); }
  const uniq = [...new Set(bad)]; console.log(uniq.length ? uniq.join('\n') : '全部通過'); console.log('花費 ' + Math.round((Date.now() - t0) / 1000) + ' 秒'); process.exit(uniq.length ? 1 : 0);
})();
