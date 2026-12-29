# Battle of Enfeil · STONE BURNER 登陸戰

單人第三人稱 3D 瀏覽器遊戲，一關玩到尾，順利嘅話五至六分鐘。由軌道降落行星 Enfeil，跟部隊搶灘，操作破盾炮試射失敗，再獨自拖住 Stone Burner 穿過護盾，喺懸浮武器 Okimora 底部引爆。

![Okimora 六個發射口同時開火，照亮雨中戰場](docs/screenshots/32-okimora-six-ports.webp)

[下載完整任務實機錄影](https://github.com/oscarqht/battle-of-enfeil/releases/download/v0.1.0/full-mission.mp4)（5 分 29 秒，720p、60 fps，連遊戲聲）

## 實機截圖

| 軌道降落 | 雨中搶灘 |
| --- | --- |
| ![登陸艇編隊飛過 Enfeil 上空](docs/screenshots/02-orbit.webp) | ![裝甲士兵冒住炮火登陸灘頭](docs/screenshots/07-beach-landing.webp) |
| **拖行 Stone Burner** | **慢行穿過護盾** |
| ![玩家拖住 Stone Burner 穿越殘骸](docs/screenshots/19-hauling.webp) | ![玩家由地面穿過 Okimora 護盾](docs/screenshots/21-crossing-shield.webp) |
| **停火後嘅炮口餘煙** | |
| ![Okimora 停火後，炮口餘煙喺大雨中散開](docs/screenshots/34-smoke-after-firing.webp) | |

## 開始玩

需要 Node 22.18 或以上，同埋支援 WebGL 2 嘅桌面瀏覽器。建議用 Chrome，成關喺 Chrome 測試過；Safari 引擎只係逐段試開過，Firefox 未驗證。

```bash
git clone https://github.com/oscarqht/battle-of-enfeil.git
cd battle-of-enfeil
npm ci
npm start
```

`npm start` 會 build 好再自動打開瀏覽器。開發用 `npm run dev`，網址係 http://localhost:5273。

## 操作

| 按鍵 | 動作 |
| --- | --- |
| W A S D | 移動 |
| 滑鼠 | 視角 |
| Shift | 衝刺，拖行時發力 |
| C | 蹲低或者企返起身 |
| Space | 飛撲 |
| E | 互動、拾起或者放低拖帶，撳實引爆 |
| 左鍵 | 開火，破盾炮撳實充能 |
| Esc | 暫停，畫質、亮度、音量、滑鼠靈敏度、無線電文字同語言喺呢度改 |

主炮充能嗰陣要匿喺岩石、殘骸或者登陸艇後面，畫面左下角會顯示「In cover」（中文介面係「有掩護」）。陣亡之後由最近檢查點重試。

畫質預設係「自動」：高密度螢幕會提高解像度，畫面慢落嚟就自動降低。

## 語言

遊戲有 English、繁體粵語、简体中文三種語言，預設英文。標題同暫停畫面右上角可以隨時轉，介面、任務提示、無線電對白同結局即刻跟住轉，下次開都記得。

全部文字喺 `src/game/i18n.ts`，每句三種語言並排。

## 測試

```bash
npm test                        # 全部，大約十一分鐘，要裝咗 Chrome
npx playwright test mechanics   # 淨係逐項機制
npx playwright test mission     # 真鍵鼠由降落玩到結局，結果寫入 outputs/mission-run.json
```

`SB_HEADED=1` 會開真視窗。`SB_SIZE=1920x1080` 同 `SB_QUALITY=high` 可以改任務測試嘅解像度同畫質。測試用 `?telemetry` 讀取遊戲狀態，動作全部係真鍵鼠事件。

## 自行擷取錄影、截圖同模型對照

先 `npm run build && npm run preview`，再喺另一個終端機行：

```bash
node tools/capture.mjs video                 # 完整任務錄影，連遊戲聲
node tools/capture.mjs shots                 # 各場景同任務狀態截圖，連暫停同陣亡畫面
node tools/capture.mjs extras                # 淨係補影暫停、陣亡、六炮齊射、餘煙同登陸艇被擊落
node tools/compare.mjs /path/to/battle.mov   # 三款模型同光彈對照，要裝 ffmpeg
```

## 結構

- `src/game`：任務流程、玩家、火控、鏡頭、介面、三種語言嘅文字
- `src/world`：地形、掩體碰撞同視線、地面痕跡
- `src/actors`：士兵、登陸艇、懸浮武器、破盾炮、拖行炸彈
- `src/render`、`src/fx`：渲染流程、灰霧、光彈、炮口火光同煙、護盾、雨同粒子
- `src/audio`：即時合成嘅戰場聲效
- `tools/models`、`tools/textures`：用 Python 生成模型同貼圖嘅程式

地面、岩石同鏽鐵材質來自 [Poly Haven](https://polyhaven.com)（CC0）。模型、介面同聲效都係呢個專案自己生成。
