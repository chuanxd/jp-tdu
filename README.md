# 左行練習所

用桌面 Chrome 或 Edge 開啟 [index.html](index.html)。選擇路線、模式、天候及輸入裝置即可開始。主介面與教材可離線使用，查閱官方法源連結需要網路。

- **駕駛訓練**涵蓋八條路線。從基礎起步與煞停，進入住宅區前後測、山路與平交道、高速匝道、不同道路類型的速限，以及雪地管制與改道。定點煞停課會從 30 km/h 開始，並疊加前次乾地或壓實雪的油門、煞車與車速。
- **講評與回放**可跳到事件前三秒、從回放位置重練，以及匯出或開啟同版回放 JSON。紀錄保存時間步進輸入、畫格狀態、情境設定、判定時的速限及規則版本。
- **教材與編審**提供 [交通規則手冊](rules.html)、[互動判例](situations.html) 和 [法規編審工作台](audit.html)。待審解說、案例、版本和人員確認可在本機保存，也可用 JSON 在審查者之間交換。
- **驗收工作台**可執行 1080p 雪夜效能量測、開啟兩條住宅區測驗、匯入匿名學習結果。見 [validation.html](validation.html)。

## 操作

預設以 W／S 控制油門與煞車，A／D 轉向。拖曳擋風玻璃可左右轉頭，V 回正視線。Z／X 打方向燈，C 取消。R 切雨刷，L 切車燈，K 切遠近燈，Esc 暫停。課前設定可改鍵，類比控制器可選裝置、通道、端點、轉向中心與死區。

教學模式在接近事件時提示距離或重點，測驗模式行駛時隱藏提示和儀表的速限輔助。路側標誌與號誌可從座艙觀察。

## 重跑驗證

- `node --test simulation.test.cjs` 驗證固定步長、典型違規與速限狀況、雪鏈改道、不同抓地力下的煞距、全路線可完課與回放一致性。
- `node tests/browser-smoke.mjs <port>` 使用已啟動的隔離 Chrome 或 Edge 測試工作階段。傳入該工作階段在 loopback 監聽的 DevTools 埠號。測試會導覽該工作階段的第一個分頁。
- `python3 check-laws.py --date 2026-11-28` 向 e-Gov 核對教材法規版次。回傳碼 0 表示相符，1 表示有修訂需審，2 表示查核失敗。每月更新前先匯出審查檔並比對修訂公告，保存依法規版次命名的教材及受影響回放案例。
- `python3 extract-law-material.py --output /path/to/national-material.new.js` 依 `rules.js` 固定版次重建附則與附件索引。

## 交付狀態

[驗收紀錄](evidence/STATUS.md)保留實際通過的軟體檢查和正式版待驗證項目。渲染採可直接離線開啟的 Canvas 2D 透視場景，車身尺寸使用日規 Toyota Yaris 官方規格，駕駛眼點、鏡面與踏板參數採模擬值。[Toyota 諸元表](https://toyota.jp/pages/contents/yaris/001_p_001/pdf/yaris_spec_202611.pdf) · [實拍柏油來源與授權](assets/LICENSE.md)
