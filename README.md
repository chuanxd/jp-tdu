# 左行練習所

以繁體中文呈現的 3D 網頁駕駛模擬器，用來練習日本靠左通行、右駕座艙操作和冬季路況。可切換左右駕座位，從熟悉撥桿與視線操作開始，再練習路口判斷、雪地煞停和高速道路匯入。

- 九條路線涵蓋基礎操作、住宅區前後測、冬季市區、山路與平交道、高速匝道、道路速限、雪鏈管制改道及定點煞停。定點煞停課從 30 km/h 開始，可比對乾地與壓實雪的車速及踏板紀錄。
- 教學模式提供行駛提示。測驗模式會隱藏提示和儀表上的速限輔助，仍可透過座艙觀察路側標誌與號誌。
- 課後講評可跳到事件前三秒、從回放位置重練，並匯出或開啟相容版本的回放 JSON。
- 教材包括[交通規則手冊](pages/rules.html)與[互動判例](pages/situations.html)。[法規編審工作台](pages/audit.html)支援本機審查與 JSON 匯入匯出，[驗收工作台](pages/validation.html)提供前後測、雪地煞停紀錄與雪夜效能量測。

![課前選擇路線與設定的座艙畫面](docs/screenshots/cockpit-setup.png)

![右駕座艙的行駛畫面](docs/screenshots/cockpit-drive-right.png)

![座艙內開啟交通規則手冊](docs/screenshots/cockpit-handbook.png)

## 快速開始

建議使用 Node.js 22.12 以上的 22.x 版本，以及支援 WebGL 2 的桌面 Chrome 或 Edge。在專案根目錄執行以下指令，開啟終端機顯示的本機網址。

```sh
npm install
npm run dev
```

`npm test` 執行模擬核心測試。執行 `npm run build` 會將座艙、獨立頁面與法規資料輸出至 `dist/`。使用 `npm run preview` 可透過 HTTP 預覽建置結果。建置使用相對資源路徑，可放在 GitHub Pages 的專案子路徑。散布建置產物時，請一併附上[專案授權](LICENSE)與[第三方授權聲明](docs/THIRD_PARTY_NOTICES.md)。

## 操作方式

先選擇路線、模式、天候、駕駛座位與輸入裝置，再開始練習。

| 功能 | 方向鍵配置（預設） | WASD 配置 |
| --- | --- | --- |
| 油門／煞車 | ↑／↓ | W／S |
| 左轉向／右轉向 | ←／→ | A／D |
| 右駕方向燈（右手，左／取消／右） | I／O／P | ←／↓／→ |
| 右駕雨刷（左手） | W | R |
| 左駕方向燈（左手，左／取消／右） | Q／W／E | Q／E／R |
| 左駕雨刷（右手） | O | ↑ |
| 切換倒車檔 | R | X |

雨刷依序循環關閉、間歇、低速與高速。拖曳擋風玻璃可左右轉頭，按 V 回正視線。L 切換車燈，K 切換遠近燈，Esc 暫停，B 切換 B／D 檔，G 切換對齊參考線。車燈、遠近燈與回正視線可重新綁定。使用瀏覽器辨識的類比裝置時，可選擇通道並校正踏板端點、轉向中心和死區。

## 專案結構

| 路徑 | 用途 |
| --- | --- |
| [`index.html`](index.html)、[`pages/`](pages/) | 主座艙與獨立頁面的 Vite 入口 |
| [`src/core/`](src/core/) | 路線、車輛動態與規則判定 |
| [`src/render/`](src/render/)、[`src/assets/`](src/assets/) | Three.js 場景、座艙與貼圖 |
| [`src/input/`](src/input/)、[`src/audio/`](src/audio/) | 鍵盤、類比控制器與聲音合成 |
| [`src/pages/`](src/pages/)、[`src/handbook/`](src/handbook/)、[`src/styles/`](src/styles/) | 頁面程式、教材與樣式 |
| [`public/data/`](public/data/) | 按需載入的全國、地方與附則附件法規資料 |
| [`scripts/`](scripts/)、[`tests/`](tests/) | 法規維護工具、模擬測試與瀏覽器驗證 |
| [`docs/plans/`](docs/plans/)、[`docs/screenshots/`](docs/screenshots/) | 歷史開發計畫與展示截圖 |

## 法規資料維護與驗證

教材固定版次的核對基準日為 2026 年 11 月 28 日。更新前先從編審工作台匯出本機審查紀錄。以下指令需要連線至 e-Gov，核對新基準日時請替換日期。

```sh
python3 scripts/check-laws.py --date 2026-11-28
python3 scripts/extract-law-material.py --output public/data/national-material.js
```

版次查核回傳碼 0 表示相符，1 表示有修訂需審，2 表示查核失敗。第二條指令依 `public/data/rules.js` 的固定版次重建附則與附件資料，會覆寫指定輸出檔。

瀏覽器驗證使用已啟動的隔離 Chrome 或 Edge。先執行 `npm run preview`，再將該瀏覽器在 loopback 監聽的 DevTools 埠及預覽網址傳給測試。測試會導覽該工作階段的第一個分頁。

```sh
node tests/browser-smoke.mjs 9222 http://127.0.0.1:4173/
```

## 已知限制

車身長、寬與軸距參考日規 Toyota Yaris 公開諸元。駕駛眼點、鏡面、踏板反應及路面抓地力採模擬參數，尚待實車與輪胎量測校準。實體方向盤與踏板的相容性依裝置和瀏覽器而異。

教材收錄四部全國法令及 47 個都道府縣的官方來源，地方資料的收錄深度各異。實際駕駛請依當地最新法令、標誌、號誌及現場指示。本專案供自學與情境練習，無官方駕訓認證。教材尚待正式雙人審查，學習成效尚待實地驗證。

## 授權與致謝

專案程式採 MIT License。Three.js、Poly Haven 柏油貼圖、e-Gov 法規資料及 Toyota 公開諸元的來源與適用條款見第三方聲明。[MIT License](LICENSE) · [第三方授權聲明](docs/THIRD_PARTY_NOTICES.md)
