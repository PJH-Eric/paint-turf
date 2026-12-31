/* ===== locales.js — 頁面標題與搜尋說明的三語文字；繁中必須和 seo.config.json 一致（tests/seo.js 會檢查） ===== */
(function (root) {
  'use strict';
  root.I18N.register('zh-Hant', {
    'doc.title': '顏料搶地盤｜免費線上塗色對戰',
    'doc.desc': '免費線上玩顏料搶地盤，操控黏土小怪獸在沒有邊界的畫布上塗色，善用油漆炸彈、滾筒衝刺與冰凍道具，比隊伍佔地比例。可挑戰三段電腦或 2–16 人開房對戰與觀戰，手機平板免下載。'
  });
  root.I18N.register('zh-Hans', {
    'doc.title': '颜料抢地盘｜免费在线涂色对战',
    'doc.desc': '免费在线玩颜料抢地盘，操控黏土小怪兽在没有边界的画布上涂色，善用油漆炸弹、滚筒冲刺与冰冻道具，比队伍占地比例。可挑战三段电脑或 2–16 人开房对战与观战，手机平板免下载。'
  });
  root.I18N.register('en', {
    'doc.title': 'Paint Turf | Free Online Painting Battle',
    'doc.desc': 'Play Paint Turf free online: steer clay monsters across an endless canvas, use paint bombs, roller dashes and freezes, and cover more ground than your rivals. Three computer levels or 2–16 player rooms.'
  });
})(typeof self !== 'undefined' ? self : this);
