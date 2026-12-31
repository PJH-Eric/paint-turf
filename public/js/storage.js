/* ===== storage.js — 設定、對局紀錄、統計、個人最佳與成就（只存在這台裝置） ===== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(null);
  else root.Store = factory(root);
})(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';
  const K = 'paint-turf:v1:', KEEP = 100, SEEN = 400;
  const SETTINGS = { sfx: 0.8, bgm: 0.4, vibrate: true, reduce: false, useLeft: false, lobbyChat: true, zoom: 1 };
  const SOLO = { level: 'normal', map: 'meadow', time: 120, items: true };     /* teams 是各隊人數，見 soloOf */
  /** 舊版存的是 size（2 代表 2v2），換成各隊人數 */
  const soloOf = s => { if (!Array.isArray(s.teams)) { const n = s.size >= 1 && s.size <= 4 ? s.size : 2; s.teams = [n, n, 0, 0]; } delete s.size; return s; };
  const PROFILE = { name: '', look: 'bean' };

  /* 成就：value(紀錄彙總, 這一局) 回傳目前進度，達到 goal 就解鎖一次 */
  const ACH = [
    { id: 'first', goal: 1, value: s => s.games },
    { id: 'win1', goal: 1, value: s => s.wins },
    { id: 'win10', goal: 10, value: s => s.wins },
    { id: 'games30', goal: 30, value: s => s.games },
    { id: 'area250', goal: 250, value: s => s.topArea },
    { id: 'hits6', goal: 6, value: s => s.topHits },
    { id: 'share70', goal: 70, value: s => s.topShare },
    { id: 'hard', goal: 1, value: s => s.hardWins },
    { id: 'online', goal: 1, value: s => s.online }
  ];
  const TOTAL = { games: 0, wins: 0, topArea: 0, topHits: 0, topShare: 0, hardWins: 0, online: 0 };

  function create(storage) {
    let failed = false;
    const read = (k, d) => { try { const v = JSON.parse(storage.getItem(K + k)); return v && typeof v === 'object' ? Object.assign({}, d, v) : Object.assign({}, d); } catch (e) { return Object.assign({}, d); } };
    const write = (k, v) => { try { storage.setItem(K + k, JSON.stringify(v)); failed = false; return true; } catch (e) { failed = true; return false; } };
    const blank = () => ({ schema: 1, recent: [], seen: [], total: Object.assign({}, TOTAL), stats: {}, ach: {} });
    function records() {
      const r = read('records', blank());
      if (!Array.isArray(r.recent) || !Array.isArray(r.seen) || !r.total || !r.stats || !r.ach) {
        /* 壞資料先備份再重建，不直接丟掉 */
        try { storage.setItem(K + 'records:broken', JSON.stringify(r)); } catch (e) { /* 存不下就算了 */ }
        return blank();
      }
      r.total = Object.assign({}, TOTAL, r.total);
      return r;
    }
    /**
     * 記一局。g: { id, mode:'solo'|'online', level, map, time, outcome:'win'|'lose'|'draw', area, hits, share, at }
     * 每次都重讀儲存再寫回，多分頁不會互相蓋掉；同一個 id 只算一次。
     */
    function record(g) {
      const r = records();
      if (r.seen.includes(g.id)) return { dup: true, best: false, unlocked: [] };
      r.seen.push(g.id); if (r.seen.length > SEEN) r.seen.splice(0, r.seen.length - SEEN);
      r.recent.unshift(g); r.recent.length = Math.min(r.recent.length, KEEP);
      const key = [g.mode, g.mode === 'solo' ? g.level : 'all', g.time].join('|');
      const s = r.stats[key] || (r.stats[key] = { games: 0, wins: 0, draws: 0, best: 0 });
      s.games++; if (g.outcome === 'win') s.wins++; if (g.outcome === 'draw') s.draws++;
      const best = g.area > s.best && s.games > 1; s.best = Math.max(s.best, g.area);
      const t = r.total;
      t.games++; if (g.outcome === 'win') t.wins++;
      t.topArea = Math.max(t.topArea, g.area); t.topHits = Math.max(t.topHits, g.hits);
      if (g.outcome === 'win') t.topShare = Math.max(t.topShare, Math.floor(g.share * 100));
      if (g.mode === 'solo' && g.level === 'hard' && g.outcome === 'win') t.hardWins++;
      if (g.mode === 'online') t.online++;
      const unlocked = ACH.filter(a => !r.ach[a.id] && a.value(t) >= a.goal).map(a => { r.ach[a.id] = g.at; return a.id; });
      const saved = write('records', r);
      return { dup: false, best, unlocked, saved };
    }
    return {
      settings: read('settings', SETTINGS), solo: soloOf(read('solo', SOLO)), profile: read('profile', PROFILE),
      save(k) { return write(k, this[k]); },
      resetSettings() { Object.assign(this.settings, SETTINGS); return write('settings', this.settings); },
      records, record,
      clearRecords() { return write('records', Object.assign(blank(), { seen: records().seen })); },   /* 保留去重清單，舊分頁補送也不會復活 */
      flag(k, v) { try { if (v === undefined) return storage.getItem(K + k); storage.setItem(K + k, v); } catch (e) { return null; } return v; },
      get failed() { return failed; }
    };
  }

  let ls = null;
  if (root) { try { ls = root.localStorage; ls.getItem('x'); } catch (e) { ls = null; } }
  const mem = {}, fallback = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); } };
  const api = create(ls || fallback);
  api.create = create; api.ACH = ACH; api.KEEP = KEEP;
  return api;
});
