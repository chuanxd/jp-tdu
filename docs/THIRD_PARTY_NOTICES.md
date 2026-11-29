# 第三方授權與資料來源

## Three.js

Three.js 透過 npm 管理，由 Vite 隨 3D 場景打包。[套件宣告](../package.json)與[鎖定檔](../package-lock.json)記錄依賴範圍及鎖定版本（目前為 0.187.0，r187）。Three.js 採 MIT License，安裝後的授權檔位於 `node_modules/three/LICENSE`。以下收錄鎖定版本的授權全文。[Three.js 專案](https://github.com/mrdoob/three.js) · [r187 原始授權](https://github.com/mrdoob/three.js/blob/r187/LICENSE)

```text
The MIT License

Copyright © 2010-2026 three.js authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.

```

## Poly Haven Asphalt 01

Asphalt 01 由 Charlotte Baglioni 攝影、Dario Barresi 處理，採 Creative Commons CC0 1.0 Universal 釋出。[官方素材頁](https://polyhaven.com/a/asphalt_01) · [Poly Haven 授權說明](https://polyhaven.com/license) · [CC0 1.0 法律文本](https://creativecommons.org/publicdomain/zero/1.0/legalcode)

原始素材於 2026 年 11 月 28 日依 Poly Haven 檔案清單取得，為 1024 × 1024 的 1K Diffuse JPG，大小 739,513 bytes，MD5 為 `43c88946c38109d77a24456686a376f9`。[原始 JPG](https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/asphalt_01/asphalt_01_diff_1k.jpg) · [官方檔案清單](https://api.polyhaven.com/files/asphalt_01)

衍生貼圖先將原圖縮小至 256 × 256，再依 sRGB 色彩通道的加權亮度轉為灰階。重構時將既有灰階資料無損轉存為 PNG。模擬器將貼圖的顆粒與磨損細節和日夜照明、路面顏色及積雪覆蓋量混合。展示截圖中的柏油路面也使用此衍生貼圖。[專案內的衍生貼圖](../src/assets/textures/asphalt-01.png)

## 日本法規資料

全國法規原文及附則附件資料取自日本 e-Gov 法令 API Version 2，固定版次核對基準日為 2026 年 11 月 28 日。來源包括道路交通法、道路交通法施行令、道路交通法施行規則，以及道路標識、区画線及び道路標示に関する命令。各法令的 ID、固定版次與來源可查閱資料檔。[e-Gov 法令 API v2](https://laws.e-gov.go.jp/api/2/swagger-ui) · [全國資料](../public/data/rules.js) · [附則與附件資料](../public/data/national-material.js)

地方資料引用各都道府縣公布的法規、修訂公報或官方說明，各筆資料保留來源。[地方資料](../public/data/regional-rules.js)

## Toyota Yaris 公開諸元

車輛模型參考 Toyota 日本官網 2026 年 11 月的《トヨタ ヤリス 主要諸元表》，採用車長 3,950 mm、車寬 1,695 mm、軸距 2,550 mm。座艙眼點、鏡面與車輛反應採本專案的模擬設定。[Toyota Yaris 主要諸元表（PDF）](https://toyota.jp/pages/contents/yaris/001_p_001/pdf/yaris_spec_202611.pdf)
