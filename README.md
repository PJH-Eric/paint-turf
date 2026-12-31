# 顏料搶地盤

操控黏土小怪獸在沒有邊界的大畫布上邊走邊塗色，時間到時，顏料佔比最高的隊伍獲勝。

![3 對 3 對局畫面](docs/game.png)

## 玩法

- 單人對電腦（三段難度）或線上對戰，都是最多 4 隊、8 人；各隊人數不限，1v1、3 隊、1v7 或 1v1v2v4 都可以，線上空位可以加電腦。
- 拖曳畫面任何地方移動，360 度任意方向；電腦用方向鍵或 WASD，空白鍵使用道具，Esc 暫停，＋／－或滑鼠滾輪放大縮小。
- 五個場景：花園、海灘、雪地、糖果、星空，障礙物與佈局各不相同。
- 16 隻角色可以選（首頁、單人設定、線上大廳與房間都能換），能力都一樣，線上可以和別人選同一隻
- 道具走過就撿，一次一個：油漆炸彈（潑一大片並讓對手停住）、滾筒衝刺（3 秒內跑更快，塗色寬度不變）、冰凍（附近對手不能動）、泡泡陷阱（放在地上，對手踩到會被包住飄走，每人最多 3 顆）、巨大化（5 秒內塗色加倍寬）、換色彈（往面對的方向拋出，會飛越障礙物，把落點整圈塗成自己的顏色，空地和對手的顏料都算；不會讓對手停住）、彈跳球（往面對的方向丟出 3 秒，碰到障礙物或對手會反彈，沿路塗色，不會讓對手停住）、空襲（稀有，出現率約為其他道具的三分之一；自己四周隨機 6 個警示圈，約 1 秒後依序落下油漆彈並讓圈內對手停住）。被打中只會停一下，不會淘汰。
- 繁中、簡中、英文；紀錄與成就只存在瀏覽器。

## 在自己的電腦啟動

需要 Node.js 22 到 26，沒有任何套件要安裝。Windows 可以直接點兩下「啟動遊戲.bat」，或執行：

    node server.js

然後開 http://localhost:3280 。同一個 Wi-Fi 的手機可以開 `http://這台電腦的區網 IP:3280` 一起玩。

## 測試

    npm test                           # 規則、電腦強度、房間、連線、紀錄、翻譯、GA4 與 SEO
    node scripts/browser-audit.js      # 用系統的 Chrome／Edge 巡檢所有畫面，截圖在 shots/
    node scripts/failover-check.js     # 備援切換實測（要先開 wrangler dev，見下方）

## 程式結構

| 檔案 | 內容 |
| --- | --- |
| `public/js/rules.js` | 唯一的一份規則，瀏覽器和伺服器共用；畫布是連續筆觸，不是格子 |
| `public/js/ai.js` | 三段電腦 |
| `public/js/render.js`、`art.js`、`scene.js` | 2.5D 畫布、小怪獸與道具，全部由程式繪製 |
| `public/js/game.js` | 對局畫面、操作與結算 |
| `public/js/online.js`、`net.js` | 線上大廳、房間與連線 |
| `scripts/make-art.js` | 產生 favicon、PWA 圖示與分享圖（改了小怪獸美術再跑一次） |
| `lib/rooms.js`、`lib/gate.js` | 伺服器權威的房間與對局、連線限速；用戶端只送移動方向和使用道具 |
| `server.js`、`cloudflare/worker.mjs` | Render（主要）與 Cloudflare（備援）兩個入口，共用 `lib/` |

## 部署（前端 GitHub Pages、後端 Render＋Cloudflare 備援）

1. 在 Render 用 `render.yaml` 建立服務，`GAME_ALLOWED_ORIGIN` 填前端網址（只填網域，不含路徑）。
2. 在 GitHub repo 的 Actions variables 新增 `GAME_SERVER_URL`，值是 Render 的 https 網址。
3. Pages 的來源選 GitHub Actions，推送 `main` 就會測試並部署。

4. Cloudflare 備援：在專案根目錄執行 `npx wrangler deploy`（`wrangler.toml`，Worker 名稱 `paint-turf-backup`）。網址和預設不同時，另外設定 Actions variable `GAME_STANDBY_URL`。前端網域不是 `pjh-eric.github.io` 時，要改 `wrangler.toml` 的 `GAME_ALLOWED_ORIGIN`。

本機測試備援：先 `npx wrangler dev --port 8787 --var GAME_ALLOWED_ORIGIN:*`，再開 `http://localhost:3280/?server=http://127.0.0.1:9&standby=http://127.0.0.1:8787`。

### 備援怎麼切換

- 進線上模式先連 Render，25 秒內連不上就改連 Cloudflare，之後兩台輪流重試。
- 對局或房間中斷線，前 30 秒只重連原本那台，席位才找得回來。
- 邀請連結帶 `backend=`，受邀的人會連到房主所在的那一台。
- 兩台的房間、大廳聊天與在線人數是分開的。Render 剛從休眠醒來超過 25 秒時，先到的人可能被分到備援。

GA4 與 SEO：部署時 `scripts/inject-seo.js` 依 `seo.config.json` 寫入搜尋與分享資訊；統計只在正式網址載入，不送暱稱、房號或邀請碼。`inject-seo.js`、`analytics.js`、`tests/seo.js`、`tests/analytics.js` 是全系列共用檔，請從 `game-lobby/scripts/seo` 同步，不要單獨修改。

房間只存在伺服器記憶體，重新部署或免費方案休眠時會消失。每一邊都只開一個實例。
