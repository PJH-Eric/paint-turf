'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const at = f => path.join(__dirname, '..', 'public', f);
const size = f => { const b = fs.readFileSync(at(f)); assert.equal(b.toString('ascii', 1, 4), 'PNG', f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

test('圖示與分享圖尺寸正確', () => {
  for (const [f, w, h] of [['favicon-96.png', 96, 96], ['apple-touch-icon.png', 180, 180], ['icon-192.png', 192, 192], ['icon-512.png', 512, 512], ['og-image.png', 1200, 630]]) assert.deepEqual(size(f), [w, h], f);
  assert.equal(fs.readFileSync(at('favicon.ico')).readUInt16LE(4), 3);
});

test('首頁與 manifest 引用的本機檔案都存在', () => {
  const html = fs.readFileSync(at('index.html'), 'utf8'), manifest = JSON.parse(fs.readFileSync(at('manifest.webmanifest'), 'utf8'));
  const refs = [...html.matchAll(/(?:href|src)="(?!https?:)([^"]+)"/g)].map(m => m[1]).concat(manifest.icons.map(i => i.src));
  const image = html.match(/og:image" content="([^"]+)"/)[1];
  assert.ok(image.startsWith('https://'));
  refs.push(image.split('/').pop());
  for (const f of refs) assert.ok(fs.existsSync(at(f)), f);
});
