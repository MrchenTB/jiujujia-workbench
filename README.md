# 揪居家生活顧問工作台 Prototype

InnoConnect+ 2026｜Task 2.4-A 競賽展示原型。
協助一般門市人員以「**生活改善單**」為核心，完成顧問式服務：探索生活需求 → 確認居家條件 → 共創改善方案 → 情境建置 → 生活成果與自主操作驗收 → 持續追蹤。

> 本專案為**可操作的展示原型**，不是正式上線系統。所有顧客、門市與人員皆為虛構；價格皆為集中管理的**模擬價格**；方案為**規則式示範推薦**，未進行任何真實品牌相容性或環境診斷驗證。

---

## 1. 啟動方式

需求：Node.js 18 以上（開發時使用 Node 22）。

```bash
cd jiujujia-workbench
```

```bash
npm install
```

```bash
npm run dev
```

開啟終端機顯示的網址（預設 http://localhost:5173）。

其他指令：

| 指令 | 用途 |
| --- | --- |
| `npm run build` | 型別檢查＋建置靜態檔到 `dist/`（可放到任何靜態主機，或直接用 `npm run preview` 預覽） |
| `npm test` | 單元測試（Vitest，19 項：流程規則、方案引擎、本地保存） |
| `npm run e2e` | 端到端測試＋重新產生截圖與範例 PDF（需先 `npm run build`；需要 Playwright，若本機沒有：`npm i -D playwright && npx playwright install chromium`） |

- 不需資料庫、登入或伺服器。資料保存在瀏覽器 `localStorage`（key：`jiujujia-workbench/v1`），重新整理後保留。
- 右上角「還原示範資料」可清除本機資料、回到初始示範案件。
- 同一台裝置開兩個分頁（顧問工作台＋技師視圖）時，資料會自動同步。

## 2. 三分鐘展示腳本（建議）

1. **案件列表**：開啟「林女士（虛構）」，已預先完成需求訪談與盤點（階段 3／6）。
2. **需求診斷**：說明每一段都有「建議問法」，門市人員照著問就好；選項式紀錄讓不同門市記得一致。
3. **居家盤點**：每筆資訊標示「已確認／待確認／需專員處理」，不確定的不猜，自動轉入技師交接單。
4. **方案比較**：按「產生三層級改善方案」。說明 Level 1 不用買設備、Level 3 系統誠實寫出「目前沒有更新必要」，而且冷氣更新會自動標成「非標準・需專員確認」。
5. **修改方案**：在 Level 2 移除定時插座，金額即時更新（也可加自訂品項，方案會轉為非標準）。
6. **方案確認**：選 Level 1 或 Level 2，逐項勾選服務範圍，輸入顧客姓名確認。
7. **生活改善單**：開啟顧客版全頁（大字、生活語言、三方案比較表），按「列印／輸出 PDF」。
8. **技師視圖**：交接單（顧客偏好、到府待確認事項、服務範圍）→ 開始建置 → 勾選工作 → 驗收。
9. **驗收**：示範把一項設為「未通過」→ 必須選「待調整／需要專員處理」→ 「標示完成」按鈕無法按；重新驗收全數通過後才可結案。
10. **持續追蹤**：新增回訪；有新需求時「儲存並建立情境更新」，產生關聯的新案件。

若想從零示範，可「建立新案件」，在需求與盤點頁按「套用示範內容」快速帶入林女士情境。

## 3. 專案結構

```
src/
  domain/
    types.ts          生活改善單（ServiceCase）資料模型
    recommend.ts      規則式三層級方案推薦引擎
    caseLogic.ts      狀態轉換與防呆（確認、專員審核、建置、驗收、結案、回訪）
    caseLogic.test.ts 單元測試
  data/
    pricing.ts        ★ 集中管理的模擬價目表與售後條款（改價格只改這裡）
    options.ts        引導式問題選項、狀態名稱
    seed.ts           虛構示範案例
  state/
    store.ts          localStorage 保存＋跨分頁同步
    router.ts         hash 路由（重新整理仍停留同頁）
  pages/              案件列表、工作台各分頁、技師視圖、顧客版報告
  components/         共用 UI、建置與驗收
  styles/app.css      樣式（含平板與列印樣式）
e2e/run-e2e.mjs       端到端測試與截圖
docs/                 交付文件、測試結果、截圖、範例 PDF
```

技術：React 18、TypeScript（strict）、Vite 5、Vitest；無其他執行期相依套件。

## 4. 交付文件

- [docs/DELIVERY.md](docs/DELIVERY.md)：功能與流程完成清單、驗收條件對照、關鍵畫面、未完成事項與技術限制
- [docs/test-results.md](docs/test-results.md)：最近一次端到端測試結果（自動產生）
- [docs/sample-report.pdf](docs/sample-report.pdf)：生活改善單列印輸出範例
- [docs/screenshots/](docs/screenshots/)：關鍵畫面截圖
