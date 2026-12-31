/* ===== scripts/inject-server-url.js — 建置時把伺服器網址注入 config.js =====
 * 用法：GAME_SERVER_URL=https://xxx.onrender.com GAME_STANDBY_URL=https://yyy.workers.dev node scripts/inject-server-url.js
 * GAME_STANDBY_URL（Cloudflare 備援）可省略。GitHub Actions 部署 Pages 時會跑這一支。
 */
'use strict';

const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, '..', 'public', 'js', 'config.js');

function check(name, raw) {
  const url = String(raw || '').trim().replace(/\/+$/, '');
  if (!url) return '';
  if (!/^https?:\/\//i.test(url)) throw new Error(name + ' 必須是 http/https 開頭的絕對網址，收到的是：' + url);
  if (/^http:\/\/(localhost|127\.)/i.test(url)) throw new Error('正式建置不可以用 localhost：' + url);
  return url;
}
function inject(source, name, variable, url) {
  const marker = new RegExp('(/\\* ' + name + ':BEGIN[\\s\\S]*?\\*/\\r?\\n)([\\s\\S]*?)(\\r?\\n\\s*/\\* ' + name + ':END)');
  if (!marker.test(source)) throw new Error('config.js 裡找不到 ' + name + ' 的注入標記，請確認格式沒有被改動。');
  return source.replace(marker, (m, begin, body, end) => begin + '  var ' + variable + " = '" + url.replace(/'/g, '%27') + "';" + end);
}

if (require.main === module) {
  try {
    const main = check('GAME_SERVER_URL', process.env.GAME_SERVER_URL), spare = check('GAME_STANDBY_URL', process.env.GAME_STANDBY_URL);
    if (!main) throw new Error('沒有設定 GAME_SERVER_URL，這樣前端只會有單機模式。請在 repo 的 Variables 加上它。');
    let out = inject(fs.readFileSync(file, 'utf8'), 'GAME_SERVER_URL', 'INJECTED', main);
    out = inject(out, 'GAME_STANDBY_URL', 'STANDBY', spare);
    fs.writeFileSync(file, out, 'utf8');
    console.log('已注入 config.js：主要 ' + main + (spare ? '，備援 ' + spare : '（未設定備援）'));
  } catch (e) { console.error(e.message); process.exit(1); }
}
module.exports = { check, inject };
