# 寶石方塊 Gem Blocks

<p align="center">
  <img src="public/assets/gem-blocks-logo.png" alt="寶石方塊遊戲 Logo" width="460">
</p>

<p align="center">
  一款為手機直式畫面打造的網頁寶石消除遊戲。滑動寶石、製造連鎖消除，在有限步數內完成每一關的目標，沿著冒險地圖一路闖關。
</p>

<p align="center">
  <a href="https://gem-blocks.pages.dev/"><strong>立即線上遊玩</strong></a>
  ·
  <a href="#遊戲玩法">遊戲玩法</a>
</p>

<p align="center">
  <img alt="License: All rights reserved" src="https://img.shields.io/badge/License-All%20rights%20reserved-d6b25e">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.9-3178c6">
  <img alt="Phaser" src="https://img.shields.io/badge/Phaser-3.90-8b5cf6">
  <img alt="Vite" src="https://img.shields.io/badge/Vite-7-646cff">
</p>

## 遊戲畫面

<p align="center">
  <a href="https://gem-blocks.pages.dev/">
    <img src="public/assets/gem-blocks-start-screen.png" alt="寶石方塊手機版開始畫面" width="360">
  </a>
</p>

## 遊戲特色

- 手機優先的直式遊戲介面，也支援桌面瀏覽器。
- 冒險地圖分 4 個地區、共 60 關，每關可拿 1 到 3 顆星。
- 每個地區有自己的分層背景、棋盤框和按鈕顏色。圖層由 `scripts/scenes/paint.js` 畫成，改完後用 `node scripts/scenes/render.mjs` 重新輸出，再由 `src/scenery.ts` 疊合並加上動態。
- 限時衝分：90 秒搶高分，每引爆一顆特殊寶石加 3 秒。
- 每日一題：每天一個新盤面，同一天所有人都一樣，還會記錄連續完成天數。
- 悠閒玩：不計時、不限步數，也不會輸。
- 多種目標：收集指定寶石、拿到分數、清除障礙，也會混合出現。
- 四種障礙：冰塊、鎖鏈、木箱，以及會蔓延的藤蔓。
- 直向 10 格、橫向 8 格的寶石棋盤。
- 支援點選交換與滑動相鄰寶石。
- 三連以上完整消除、重力掉落、連鎖反應與連鎖加分。
- 四種特殊寶石：橫向閃電、直向閃電、炸彈與星鑽。
- 兩顆特殊寶石互相交換，會合成更大範圍的爆發。
- 四位夥伴各有技能：小狗、小龍、魔法師、企鵝，隨冒險進度加入。
- 圖解教學與遊戲中的夥伴提示。
- 具備寶石碎裂、閃電、粒子、掉落與碰撞動畫。
- 內建背景音樂及選取、交換、消除、洗牌與關卡音效。
- 會看關卡目標的提示、每關 3 次洗牌、暫停與音樂開關。
- 進度自動保存，關閉後可從同一關、同一盤面接著玩。
- 可安裝到主畫面，載入過一次後可離線遊玩。

## 遊戲玩法

1. 點選兩顆相鄰寶石，或在寶石上向相鄰方向滑動。
2. 排成橫向或直向 3 顆以上相同寶石即可消除。
3. 每次成功交換或引爆算一步，步數用完前完成目標就過關；剩下的步數會換成分數。
4. 被蓋住的寶石不能移動：冰塊和藤蔓在旁邊消除一次就會清掉，木箱要兩次，鎖鏈要把鎖住的寶石排成一線。
   藤蔓只要有一步沒清到，就會多長一格。
5. 消除 60 顆寶石就能請夥伴出招，不扣步數；冒險出發前可以換夥伴，其他玩法有固定的夥伴。
6. 分數越高星星越多；過關的關卡可以從地圖重玩。
7. 四種玩法的進度分開保存，可以隨時切換。

### 特殊寶石

| 連線方式 | 產生效果 |
| --- | --- |
| 3 顆 | 消除相連寶石 |
| 橫向 4 顆 | 產生橫向閃電寶石，可清除所在橫排 |
| 直向 4 顆 | 產生直向閃電寶石，可清除所在直排 |
| L、T 或十字形 | 產生炸彈寶石，可炸開周圍一圈 |
| 5 顆以上 | 產生星鑽，與相鄰寶石交換可清除該顏色 |

閃電和炸彈點一下就會引爆。兩顆特殊寶石相鄰時，直接交換就能合成：

| 組合 | 效果 |
| --- | --- |
| 閃電＋閃電 | 十字：一橫排加一直排 |
| 閃電＋炸彈 | 超級十字：三橫排加三直排 |
| 炸彈＋炸彈 | 5×5 大爆炸 |
| 星鑽＋閃電 | 同色寶石全部變成閃電並引爆 |
| 星鑽＋炸彈 | 同色寶石全部變成炸彈並引爆 |
| 星鑽＋星鑽 | 清除整個棋盤 |

特殊寶石能觸發其他特殊寶石，形成連鎖清除效果。

## 手機遊玩

直接使用手機瀏覽器開啟：

**https://gem-blocks.pages.dev/**

遊戲已針對 iPhone 與 Android 直式畫面調整，並包含安全區域及瀏覽器底部工具列預留空間。支援 PWA 的瀏覽器也可將網站加入主畫面，以接近獨立 App 的方式啟動。

## 技術組成

- [Phaser 3](https://phaser.io/)：棋盤、寶石、輸入與動畫。
- [TypeScript](https://www.typescriptlang.org/)：遊戲邏輯與型別安全。
- [Vite](https://vite.dev/)：本機開發與正式版建置。
- [Vitest](https://vitest.dev/)：消除規則、特殊寶石、音效與 UI 合約測試。
- Web Audio API：即時背景音樂與遊戲音效。
- Local Storage：保存遊戲進度、最佳分數、最高關卡與音樂偏好。
- Service Worker：建置時自動產生離線檔案清單（`scripts/offline-plugin.mjs`）。

<details>
<summary><strong>開發者資訊（本機執行、測試與建置）</strong></summary>

### 環境需求

- Node.js 22.13 或更新版本
- pnpm 11.7.0

### 安裝與啟動

```bash
pnpm install
pnpm dev
```

### 測試與建置

```bash
pnpm test -- --run
pnpm build
```

正式建置結果會輸出至 `dist/`。

</details>

## 專案結構

```text
gem-blocks/
├─ public/                   # Logo、背景、寶石圖集與 PWA 設定
├─ src/
│  ├─ game/match3/          # 棋盤、消除規則、特效、音效與測試
│  ├─ main.ts               # HUD 與遊戲介面狀態同步
│  └─ style.css             # 手機優先的遊戲介面樣式
├─ tests/                    # UI 結構與合約測試
├─ index.html                # 遊戲頁面結構
└─ vite.config.ts            # Vite 與測試設定
```

## 部署

正式版本透過 Cloudflare Pages 發布。更新 `main` 分支後，Cloudflare 會自動建置並部署最新版本。

專案也保留 `.github/workflows/deploy-pages.yml`，可在 GitHub Actions 手動執行測試、建置及 GitHub Pages 部署。

## 授權

本專案**保留所有權利**：未經 Kuanyu Studio 書面同意，不得複製、修改、散布或商業使用程式碼與美術資產，詳見 [LICENSE](LICENSE)。2026-12-30 以前以 MIT License 公開的程式碼版本，仍適用當時的授權。

使用的第三方元件列在 [THIRD_PARTY_NOTICES.txt](public/THIRD_PARTY_NOTICES.txt)。

介面字型 `public/assets/fonts/gem-round.woff2` 為 Chiron GoRound TC 的子集，採用 SIL Open Font License 1.1（見同資料夾的 `OFL.txt`）。新增介面文字時，若測試提示缺字，請依 `scripts/ui-font-characters.txt` 重新產生子集。

遊戲名稱、Logo、寶石圖集、背景及其他視覺美術資產的詳細規範請參閱 [ASSET_LICENSE.md](ASSET_LICENSE.md)。

Copyright (c) 2026 Kuanyu Studio
