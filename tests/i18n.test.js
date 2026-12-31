'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const I18N = require('../public/js/i18n.js'), { D, norm } = I18N;
require('vm').runInNewContext(fs.readFileSync(path.join(__dirname, '../public/js/locales.js'), 'utf8'), { self: { I18N } });
const dir = path.join(__dirname, '../public/js');
const src = ['app', 'game', 'online', 'share', 'ui'].map(f => fs.readFileSync(path.join(dir, f + '.js'), 'utf8')).join('\n');

test('三種語言都有字、參數一致、沒有混用', () => {
  for (const k in D) {
    assert.equal(D[k].length, 3, k); D[k].forEach(s => assert.ok(s && s.trim(), k));
    const p = s => [...new Set(s.match(/\{\w+\}/g) || [])].sort().join();
    assert.equal(p(D[k][0]), p(D[k][1]), k); assert.equal(p(D[k][0]), p(D[k][2]), k);
    assert.ok(!/[\u4e00-\u9fff]/.test(D[k][2]), k + ' 英文含中文');
    assert.ok(!/[隊對戰線電腦關閉設遊開單雙圖畫顏這請連選擇離觀聲樂]/.test(D[k][1]), k + ' 簡中含繁體：' + D[k][1]);
  }
});
test('程式用到的 key 都存在', () => {
  const used = new Set();
  for (const re of [/\bT\('([\w.]+)'/g, /\bt[ap]?: '([\w.]+)'/g, /(?:U\.btn|toast|U\.seg|U\.toggle|U\.slider|U\.dialog|setText|setLabel|U\.confirm)\((?:[\w.]+, )?'([\w.]+)'/g, /iconBtn\('\w+', '([\w.]+)'/g]) for (const m of src.matchAll(re)) if (!m[1].endsWith('.')) used.add(m[1]);
  assert.ok(used.size > 90, String(used.size));
  for (const k of used) assert.ok(D[k], '缺少 ' + k);
  const rooms = fs.readFileSync(path.join(__dirname, '../lib/rooms.js'), 'utf8');
  for (const m of rooms.matchAll(/err\((?:p\.)?key, '(\w+)'/g)) assert.ok(D['err.' + m[1]], 'err.' + m[1]);
  for (const m of rooms.matchAll(/sys\(r, '(\w+)'/g)) assert.ok(D['sys.' + m[1]], 'sys.' + m[1]);
});
test('語系正規化', () => { assert.equal(norm('zh-CN'), 'zh-Hans'); assert.equal(norm('zh-TW'), 'zh-Hant'); assert.equal(norm('zh-Hans-SG'), 'zh-Hans'); assert.equal(norm('en-US'), 'en'); assert.equal(norm('fr'), null); });
