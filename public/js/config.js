/* ===== config.js — 全站唯一的 server URL 設定入口 =====
 * 線上模式一律從這裡拿伺服器位置，
 * app.js、online.js、測試都不可以自己寫死網址，也不做 localhost 回退。
 *
 * 解析優先序：
 *   1. 網址參數 ?server=https://example.com
 *   2. 建置時注入（scripts/inject-server-url.js 會改寫下面 INJECTED 那一行）
 *   3. 頁面本身就是伺服器發出來的 → 用同源
 *   4. 都不是 → null，代表只能玩單機
 * 主要伺服器（Render）連不上時，net.js 會改連 standbyUrl（Cloudflare 備援）。
 */
(function (root) {
  'use strict';

  /* GAME_SERVER_URL:BEGIN 這一行由 scripts/inject-server-url.js 改寫，請勿更動格式 */
  var INJECTED = '';
  /* GAME_SERVER_URL:END */

  /* GAME_STANDBY_URL:BEGIN 備援後端，同樣由 scripts/inject-server-url.js 改寫 */
  var STANDBY = '';
  /* GAME_STANDBY_URL:END */

  function resolve(injected, queryValue, pageProtocol, pageOrigin) {
    var raw = String(queryValue || injected || '').trim();
    var source = queryValue ? 'query' : 'injected';

    if (!raw) {
      if (/\.github\.io$/i.test(String(pageOrigin || ''))) return { url: null, source: 'none', status: 'unset', error: null };   /* Pages 只有靜態檔，沒注入就是沒有伺服器 */
      if ((pageProtocol === 'http:' || pageProtocol === 'https:') && pageOrigin) {
        return { url: String(pageOrigin).replace(/\/+$/, ''), source: 'same-origin', status: 'ok', error: null };
      }
      return { url: null, source: 'none', status: 'unset', error: null };
    }
    if (!/^https?:\/\//i.test(raw)) {
      return { url: null, source: source, status: 'invalid', error: 'server URL 必須是 http/https 開頭的絕對網址' };
    }
    if (pageProtocol === 'https:' && /^http:\/\//i.test(raw)) {
      return { url: null, source: source, status: 'invalid', error: '頁面走 https 時不接受 http 的 server URL（瀏覽器會擋混合內容）' };
    }
    return { url: raw.replace(/\/+$/, ''), source: source, status: 'ok', error: null };
  }

  var query = '', query2 = '';
  try {
    var params = new URLSearchParams(root.location ? root.location.search : '');
    query = params.get('server') || '';
    query2 = params.get('standby') || '';   /* 只給本機測試備援切換用 */
  } catch (e) { query = ''; query2 = ''; }

  var result = root.location
    ? resolve(INJECTED, query, root.location.protocol, root.location.origin)
    : resolve(INJECTED, '', '', '');

  /* 備援只搭配建置時注入的正式伺服器；指定 ?server= 時就直連那一台 */
  var spare = query2 || (result.source === 'injected' ? STANDBY : '');
  if (spare && root.location) spare = resolve('', spare, root.location.protocol, '').url;

  root.Config = {
    serverUrl: result.url,
    standbyUrl: result.url && spare && spare !== result.url ? spare : null,
    source: result.source,
    status: result.status,
    error: result.error,
    hubUrl: 'https://pjh-eric.github.io/game-lobby/',   /* 系列作的遊戲大廳 */
    resolve: resolve
  };
})(typeof self !== 'undefined' ? self : this);
