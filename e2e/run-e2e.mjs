// ──────────────────────────────────────────────
// 端到端驗收測試＋關鍵畫面截圖
// 用法：npm run build && npm run e2e
// 需要 Playwright（本機若無：npm i -D playwright && npx playwright install chromium）
// 結果輸出：docs/test-results.md、docs/screenshots/*.png、docs/sample-report.pdf
// ──────────────────────────────────────────────
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = path.join(ROOT, 'docs/screenshots');
mkdirSync(SHOTS, { recursive: true });
const PORT = 4173;
const BASE = process.env.BASE_URL ?? `http://localhost:${PORT}/`;

// ── 簡易測試框架 ──
const results = [];
let current = null;
async function scenario(name, fn) {
  current = { name, checks: [], ok: true, error: '' };
  const t0 = Date.now();
  try {
    await fn();
  } catch (e) {
    current.ok = false;
    current.error = String(e?.message ?? e).split('\n')[0];
  }
  current.ms = Date.now() - t0;
  results.push(current);
  console.log(`${current.ok ? '✅' : '❌'} ${name}${current.error ? ' — ' + current.error : ''}`);
}
function check(desc, cond) {
  current.checks.push({ desc, ok: !!cond });
  if (!cond) throw new Error('檢查失敗：' + desc);
}

// ── 啟動預覽伺服器（若尚未啟動）──
async function up() {
  try {
    const r = await fetch(BASE);
    return r.ok;
  } catch {
    return false;
  }
}
let server = null;
if (!(await up())) {
  server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { cwd: ROOT, stdio: 'ignore' });
  for (let i = 0; i < 50 && !(await up()); i++) await new Promise((r) => setTimeout(r, 200));
}

const browser = await chromium.launch();
async function freshPage(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 2, ...opts });
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  await page.goto(BASE + '#/');
  return page;
}
const shot = async (page, name, full = false) => {
  // 截圖時固定頂部列、隱藏提示訊息，避免整頁截圖中出現浮動元素
  await page.addStyleTag({ content: '.topbar,.report-toolbar{position:static!important}.toast{display:none!important}' });
  await page.screenshot({ path: path.join(SHOTS, name), fullPage: full });
};
const tid = (page, id) => page.locator(`[data-testid="${id}"]`);
const status = (page) => page.locator('.case-header .status').innerText();
const chip = (page, group, text) => page.locator(`[data-testid="${group}"] button`, { hasText: text });
const ALL_SCOPES = ['scope', 'price', 'compat', 'aftercare', 'operation'];

const techStatus = (page) => page.locator('h1 .status').innerText();
const money = (n) => 'NT$ ' + n.toLocaleString('en-US');
const credit = (n) => '−NT$ ' + n.toLocaleString('en-US');
// 林女士示範案件 Level 2 依集中價目表計算的預期金額（捲簾 6,800＋閱讀燈 2,980＋定時插座 690；安裝 1,500＋500）
const LIN_L2 = { hardware: 6800 + 2980 + 690, install: 1500 + 500 };
LIN_L2.total = 1800 + 5800 - 1000 + LIN_L2.hardware + LIN_L2.install;

async function confirmPlan(page, caseId, level, sign = '林女士') {
  await page.goto(`${BASE}#/case/${caseId}/confirm?level=${level}`);
  await tid(page, `pick-${level}`).click();
  for (const k of ALL_SCOPES) await tid(page, `scope-${k}`).check();
  await tid(page, 'customer-sign').fill(sign);
  await tid(page, 'confirm-plan').click();
}
async function generateLin(page) {
  await page.goto(`${BASE}#/case/LC-2026-0001/plans`);
  await tid(page, 'generate-plans').click();
}
async function setLinAC(page, condition, age) {
  await page.goto(`${BASE}#/case/LC-2026-0001/inventory`);
  const row = tid(page, 'device-row').filter({ has: page.locator('select', { hasText: '冷氣' }) }).first();
  await row.locator('select').nth(1).selectOption(condition);
  if (age !== undefined) await row.locator('input[type=number]').fill(String(age));
}
async function fillBaseline(page, customer = '林女士') {
  await tid(page, 'baseline-customer').fill(customer);
  await tid(page, 'baseline-situation').fill('午後窗邊很熱、書頁反光，冷氣開 22°C 仍覺得悶（測試紀錄）');
  await tid(page, 'save-baseline').click();
}
async function confirmAllCritical(page) {
  const rows = tid(page, 'critical-row').filter({ has: tid(page, 'critical-name') });
  while ((await rows.count()) > 0) {
    const r = rows.first();
    await r.locator('[data-testid=critical-name]').fill('示範技師 B');
    await r.locator('[data-testid=critical-confirm]').click();
  }
}
async function startBuildAndFinishTasks(page, caseId) {
  await page.goto(`${BASE}#/tech/${caseId}`);
  await fillBaseline(page);
  await tid(page, 'start-build').click();
  await confirmAllCritical(page);
  await tid(page, 'all-tasks-done').click();
}
async function judgeAll(page, result) {
  const rows = tid(page, 'acc-row');
  const n = await rows.count();
  for (let i = 0; i < n; i++) await rows.nth(i).getByRole('button', { name: result, exact: true }).click();
  return n;
}
async function assess(page, { comfort = '4', improve = 'clear', autonomy = 'with_aid' } = {}) {
  await tid(page, 'acc-comfort').selectOption(comfort);
  await tid(page, `acc-improve-${improve}`).click();
  await tid(page, 'acc-observation').fill('14:30 閱讀椅書頁無直射陽光（現場觀察）');
  await tid(page, `autonomy-${autonomy}`).check();
}
async function passAcceptanceAndComplete(page) {
  await judgeAll(page, '通過');
  await assess(page);
  await tid(page, 'submit-acceptance').click();
  await tid(page, 'complete-case').click();
}
async function addFollow(page, { checkpoint, using = 'yes', operate = 'with_aid', pain = 'no', summary, next = 'none', remedy, needs, date }) {
  await tid(page, 'fu-checkpoint').selectOption(checkpoint);
  if (date) await tid(page, 'fu-date').fill(date);
  await tid(page, 'fu-using').locator(`[data-value=${using}]`).click();
  await tid(page, 'fu-operate').locator(`[data-value=${operate}]`).click();
  await tid(page, 'fu-pain').locator(`[data-value=${pain}]`).click();
  await tid(page, 'fu-summary').fill(summary);
  await tid(page, 'fu-next').locator(`[data-value=${next}]`).click();
  if (remedy) await tid(page, 'fu-remedy').locator(`[data-value=${remedy}]`).click();
  if (needs) await tid(page, 'fu-needs').fill(needs);
  await tid(page, 'fu-save').click();
}
async function exportPdf(page, file) {
  await page.emulateMedia({ media: 'print' });
  const pdfPath = path.join(ROOT, 'docs', file);
  await page.pdf({ path: pdfPath, format: 'A4', printBackground: true, preferCSSPageSize: true });
  await page.emulateMedia({ media: 'screen' });
  const pdf = readFileSync(pdfPath).toString('latin1');
  return (pdf.match(/\/Type\s*\/Page[^s]/g) || []).length;
}

// ════════════════════════════════════════════
await scenario('E2E-1 主流程（L2）：建立案件 → 需求 → 盤點 → 比較 → 確認 → 生活改善單 → 建置前紀錄 → 關鍵條件 → 建置 → 雙重驗收 → 完成 → 回訪', async () => {
  const page = await freshPage();
  await shot(page, '01-case-list.png');
  check('案件列表顯示林女士示範案件', await tid(page, 'case-LC-2026-0001').isVisible());

  await tid(page, 'new-case').click();
  await tid(page, 'nc-name').fill('張女士（測試）');
  await tid(page, 'nc-age').fill('66');
  await tid(page, 'nc-household').fill('與配偶同住');
  await shot(page, '02-new-case.png');
  await tid(page, 'nc-submit').click();
  await page.waitForURL(/case\/LC-2026-0004\/needs/);
  check('建立案件後進入需求診斷，狀態為「需求診斷中」', (await status(page)) === '需求診斷中');
  check('需求頁說明「初步需求篩選免費」與診斷費', (await tid(page, 'fee-notice').innerText()).includes('初步需求篩選免費'));
  check('需求未填完時無法前往下一步', await tid(page, 'needs-next').isDisabled());

  await tid(page, 'fill-demo-needs').click();
  await chip(page, 'goals', '控制電費支出').click();
  check('引導式需求填寫完成後可前往盤點', await tid(page, 'needs-next').isEnabled());
  await shot(page, '03-needs.png', true);
  await page.reload();
  check('重新整理後需求內容仍保留（已勾選「控制電費支出」）', (await chip(page, 'goals', '控制電費支出').getAttribute('aria-pressed')) === 'true');
  await tid(page, 'needs-next').click();
  check('完成需求後狀態變為「居家盤點中」', (await status(page)) === '居家盤點中');

  check('未記錄設備時無法前往方案', await tid(page, 'inventory-next').isDisabled());
  await tid(page, 'fill-demo-inventory').click();
  const c1 = await tid(page, 'vcount-confirmed').locator('.n').innerText();
  const c2 = await tid(page, 'vcount-pending').locator('.n').innerText();
  const c3 = await tid(page, 'vcount-specialist').locator('.n').innerText();
  check(`盤點區分已確認(${c1})／待確認(${c2})／需專員處理(${c3})`, Number(c1) > 0 && Number(c2) > 0 && Number(c3) > 0);
  await shot(page, '04-inventory.png', true);
  await tid(page, 'inventory-next').click();
  check('完成盤點後狀態變為「方案規劃中」', (await status(page)) === '方案規劃中');

  await tid(page, 'generate-plans').click();
  for (const l of [1, 2, 3]) check(`顯示 Level ${l} 方案`, await tid(page, `plan-${l}`).isVisible());
  check('Level 1 標示「不需增購設備」', (await tid(page, 'plan-1').innerText()).includes('不需增購設備'));
  check('每個層級顯示「適用原因」', (await tid(page, 'plan-1-fit').isVisible()) && (await tid(page, 'plan-2-fit').isVisible()));
  check('價格標示為含稅測試價格', /含稅[\s\S]*測試價格|測試價格[\s\S]*含稅/.test(await page.locator('.price-flag').innerText()));
  check('Level 3 顯示「目前不建議更新設備」', await tid(page, 'plan-3-not-recommended').isVisible());
  check('Level 2 列出關鍵條件（捲簾鑽孔／定時插座電源）', (await tid(page, 'plan-2-critical').innerText()).includes('鑽孔'));
  await shot(page, '05-plans-compare.png', true);

  const before = await tid(page, 'plan-2-fee-total').innerText();
  await tid(page, 'edit-plan-2').click();
  await shot(page, '06-plan-editor.png');
  await tid(page, 'plan-editor').locator('button[aria-label="移除 定時插座（實體按鍵型）"]').click();
  await tid(page, 'save-plan').click();
  const after = await tid(page, 'plan-2-fee-total').innerText();
  check(`顧問可修改方案，Level 2 總金額 ${before} → ${after}`, before === money(LIN_L2.total) && after === money(LIN_L2.total - 690));
  check('修改後顯示「顧問已修改」', (await tid(page, 'plan-2').innerText()).includes('顧問已修改'));

  await tid(page, 'choose-plan-2').click();
  check('未完成服務範圍確認時不可送出', await tid(page, 'confirm-plan').isDisabled());
  check('確認頁顯示收費方式與選定方案費用', (await tid(page, 'confirm-fee-total').innerText()) === after);
  for (const k of ALL_SCOPES) await tid(page, `scope-${k}`).check();
  await tid(page, 'customer-sign').fill('張女士');
  await shot(page, '07-confirm.png', true);
  await tid(page, 'confirm-plan').click();
  check('標準方案確認後狀態為「已確認・待建置」', (await status(page)) === '已確認・待建置');
  await page.reload();
  check('重新整理後確認結果仍保留', await tid(page, 'confirmed-summary').isVisible());

  await tid(page, 'open-report').click();
  const report = await tid(page, 'report').innerText();
  for (const sec of ['您想要的生活', '家裡現在的情況', '三種改善方式比較', '收費方式', '您確認的方案', '生活診斷與規劃費', '情境建置服務費', '診斷費折抵建置服務費', '硬體費', '標準安裝費', '最終總金額', '服務範圍包含', '需要專業人員先確認', '驗收目標', '後續服務'])
    check(`生活改善單包含「${sec}」`, report.includes(sec));
  check('生活改善單不含免費到府或無限制調整的承諾', !/到府微調|無限/.test(report));
  await shot(page, '08-report.png', true);
  await page.evaluate(() => {
    window.__printed = 0;
    window.print = () => window.__printed++;
  });
  await tid(page, 'print-report').click();
  check('按下「列印／輸出 PDF」會呼叫瀏覽器列印', (await page.evaluate(() => window.__printed)) === 1);

  // 技師視圖：建置前紀錄 → 開始建置 → 關鍵條件
  await page.goto(`${BASE}#/tech/LC-2026-0004`);
  const handoff = await tid(page, 'handoff').innerText();
  check('交接單區分一般待確認與關鍵條件', handoff.includes('一般待確認') && (await tid(page, 'handoff-critical').innerText()).includes('鑽孔'));
  check('未完成建置前紀錄時不可開始建置', await tid(page, 'start-build').isDisabled());
  await shot(page, '18-baseline-form.png', true);
  await fillBaseline(page, '張女士');
  check('建置前紀錄已保存（生活困擾＋共同確認目標）', (await tid(page, 'baseline-summary').innerText()).includes('共同確認的生活改善目標'));
  await tid(page, 'start-build').click();
  check('開始建置後狀態為「情境建置中」', (await techStatus(page)) === '情境建置中');
  const taskCount = await tid(page, 'build-tasks').locator('.task').count();
  check(`依方案自動產生 ${taskCount} 項建置工作`, taskCount > 5);
  await tid(page, 'log-text').fill('窗戶實際尺寸 176×205 cm（測試紀錄）');
  await tid(page, 'add-log').click();
  await tid(page, 'all-tasks-done').click();
  check('捲簾安裝工作在關鍵條件確認前鎖定', (await tid(page, 'task-locked').count()) === 1);
  check('有未確認關鍵條件時不可結案', (await tid(page, 'complete-blockers').innerText()).includes('關鍵條件'));
  await shot(page, '19-critical-locked.png', true);
  await confirmAllCritical(page);
  check('專業人員確認後工作解鎖', (await tid(page, 'task-locked').count()) === 0);
  await tid(page, 'all-tasks-done').click();
  await shot(page, '09-tech-view.png', true);

  const n = await judgeAll(page, '通過');
  check(`驗收目標 ${n} 項（生活成果＋自主操作）`, n >= 4);
  check('尚未完成生活成果評估與自主操作程度時無法判定整體結果', (await tid(page, 'overall').innerText()).includes('尚未完成判定'));
  await assess(page);
  check('可使用大字操作卡完成操作，整體結果為「通過」', (await tid(page, 'overall').innerText()).includes('通過'));
  await shot(page, '20-acceptance-assessment.png', true);
  await tid(page, 'submit-acceptance').click();
  check('驗收紀錄保存建置前後舒適程度與自主操作程度', /2 不太舒服 → 4 舒適/.test(await tid(page, 'acc-round').innerText()));
  check('驗收通過後可標示完成', await tid(page, 'complete-case').isEnabled());
  await tid(page, 'complete-case').click();
  check('案件標示為已完成', await tid(page, 'case-completed').isVisible());
  await shot(page, '10-acceptance-pass.png', true);

  await page.goto(`${BASE}#/case/LC-2026-0004/follow`);
  check('追蹤頁顯示售後服務範圍（第 7／30 天＋30 天內一次遠端補救）', /第 7 天[\s\S]*第 30 天[\s\S]*一次約定範圍/.test(await tid(page, 'aftercare-policy').innerText()));
  await addFollow(page, { checkpoint: 'D7', summary: '第 7 天電話回訪：看操作卡可自行操作捲簾與閱讀燈（測試）' });
  check('新增回訪紀錄後狀態為「持續追蹤中」', (await status(page)) === '持續追蹤中');
  await addFollow(page, { checkpoint: 'D30', pain: 'partly', summary: '第 30 天回訪', next: 'update', needs: '冬天傍晚客廳偏暗' });
  await page.waitForURL(/LC-2026-0005\/needs/);
  check('回訪新需求可建立情境更新案件（LC-2026-0005）', (await page.locator('.case-header').innerText()).includes('張女士'));
  await page.goto(`${BASE}#/case/LC-2026-0004/follow`);
  await shot(page, '11-follow-up.png', true);

  await page.goto(`${BASE}#/report/LC-2026-0004`);
  const pages = await exportPdf(page, 'sample-report-L2.pdf');
  check(`L2 案件生活改善單輸出 A4 PDF 共 ${pages} 頁`, pages >= 2 && pages <= 8);
  check('過程無 JavaScript 錯誤', page.errors.length === 0);
});

await scenario('E2E-2 L1 無硬體購買的完整服務流程', async () => {
  const page = await freshPage();
  await generateLin(page);
  await confirmPlan(page, 'LC-2026-0001', 1);
  check('Level 1 為標準方案，直接確認（不需專員）', (await status(page)) === '已確認・待建置');
  await page.goto(`${BASE}#/tech/LC-2026-0001`);
  check('L1 沒有需專業人員確認的關鍵條件', (await tid(page, 'critical-panel').innerText()).includes('未涉及'));
  await startBuildAndFinishTasks(page, 'LC-2026-0001');
  const tasks = await tid(page, 'build-tasks').innerText();
  check('建置工作不含任何硬體安裝', !tasks.includes('安裝／設置'));
  check('所有建置工作皆可完成（無鎖定）', (await tid(page, 'task-locked').count()) === 0);
  await passAcceptanceAndComplete(page);
  check('L1 案件可完成', await tid(page, 'case-completed').isVisible());
  await page.goto(`${BASE}#/report/LC-2026-0001`);
  const chosen = await tid(page, 'report-chosen').innerText();
  check('生活改善單顯示硬體費 NT$ 0、標準安裝費 NT$ 0', (await tid(page, 'report-fee-hardware').innerText()) === money(0) && (await tid(page, 'report-fee-install').innerText()) === money(0));
  check('生活改善單顯示驗收前後比較', (await tid(page, 'report-acceptance').innerText()).includes('→'));
  check('L1 確認方案內容不含任何硬體品項', !chosen.includes('硬體：'));
  check('過程無 JavaScript 錯誤', page.errors.length === 0);
});

await scenario('E2E-3 診斷費、建置費、折抵與總費用顯示正確（測試價格）', async () => {
  const page = await freshPage();
  await generateLin(page);
  const fee = async (lv, k) => tid(page, `plan-${lv}-fee-${k}`).innerText();
  check('L1：診斷費 NT$ 1,800', (await fee(1, 'diagnosis')) === money(1800));
  check('L1：建置費 NT$ 3,200', (await fee(1, 'build')) === money(3200));
  check('L1：折抵 −NT$ 1,000', (await fee(1, 'credit')) === credit(1000));
  check('L1：總金額 NT$ 4,000', (await fee(1, 'total')) === money(4000));
  check('L2：建置費 NT$ 5,800', (await fee(2, 'build')) === money(5800));
  check(`L2：硬體費 ${money(LIN_L2.hardware)}、標準安裝費 ${money(LIN_L2.install)}`, (await fee(2, 'hardware')) === money(LIN_L2.hardware) && (await fee(2, 'install')) === money(LIN_L2.install));
  check(`L2：總金額 ${money(LIN_L2.total)}（1,800＋5,800−1,000＋硬體＋安裝）`, (await fee(2, 'total')) === money(LIN_L2.total));
  check('方案品項不重複計入建置服務（無「到府情境調整」「教學」品項）', !/到府生活情境調整|自主操作教學與大字操作卡 ×/.test(await tid(page, 'plan-2').innerText()));
  await confirmPlan(page, 'LC-2026-0001', 2);
  await page.goto(`${BASE}#/report/LC-2026-0001`);
  check('生活改善單：診斷費／建置費／折抵／硬體／安裝／總額皆正確',
    (await tid(page, 'report-fee-diagnosis').innerText()) === money(1800) &&
      (await tid(page, 'report-fee-build').innerText()) === money(5800) &&
      (await tid(page, 'report-fee-credit').innerText()) === credit(1000) &&
      (await tid(page, 'report-fee-hardware').innerText()) === money(LIN_L2.hardware) &&
      (await tid(page, 'report-fee-install').innerText()) === money(LIN_L2.install) &&
      (await tid(page, 'report-fee-total').innerText()) === money(LIN_L2.total));
  check('生活改善單標示為測試價格、非正式報價', (await tid(page, 'report').innerText()).includes('非正式報價'));
  check('生活改善單標示金額為含稅（費用明細、總金額、價目說明）', /費用明細（含稅/.test(await tid(page, 'report').innerText()) && (await tid(page, 'report').innerText()).includes('最終總金額（含稅') && (await tid(page, 'report').innerText()).includes('含稅對外顯示價'));
  check('三方案比較：L3 費用顯示「不適用（目前不建議）」', (await tid(page, 'report-total-3').innerText()).includes('不適用'));
  await shot(page, '21-report-fees.png', true);
});

await scenario('E2E-4 不需要更新設備時，L3 無法直接進入建置', async () => {
  const page = await freshPage();
  await generateLin(page);
  check('L3 顯示「目前不建議」', await tid(page, 'plan-3-not-recommended').isVisible());
  check('L3 沒有「選擇此方案」按鈕', (await tid(page, 'choose-plan-3').count()) === 0);
  check('L3 未預設加入新冷氣', !(await tid(page, 'plan-3').innerText()).includes('變頻分離式冷氣'));
  await shot(page, '22-l3-not-recommended.png');
  await page.goto(`${BASE}#/case/LC-2026-0001/confirm?level=3`);
  check('確認頁 L3 選項停用', await tid(page, 'pick-3').isDisabled());
  for (const k of ALL_SCOPES) await tid(page, `scope-${k}`).check();
  await tid(page, 'customer-sign').fill('林女士');
  check('以網址直接指定 L3 也無法送出確認', await tid(page, 'confirm-plan').isDisabled());
  // 只有使用年數較長：仍不建議，只列為檢視項目
  await setLinAC(page, 'normal', 12);
  await page.goto(`${BASE}#/case/LC-2026-0001/plans`);
  await tid(page, 'regenerate-plans').click();
  const l3 = await tid(page, 'plan-3').innerText();
  check('冷氣 12 年但正常：L3 仍不建議，年數僅列為需要檢視的訊號', (await tid(page, 'plan-3-not-recommended').isVisible()) && l3.includes('不單獨構成更新理由'));
});

await scenario('E2E-5 非標準及關鍵條件未確認時，不能直接執行相關工作', async () => {
  const page = await freshPage();
  await setLinAC(page, 'abnormal');
  await generateLin(page);
  check('冷氣有異常時 L3 提供設備更新並標示非標準', await tid(page, 'plan-3').locator('[data-testid=nonstandard-badge]').isVisible());
  check('L3 適用原因說明「實際更新需求」', (await tid(page, 'plan-3-fit').innerText()).includes('實際更新需求'));
  await confirmPlan(page, 'LC-2026-0001', 3);
  check('選擇 L3 後狀態為「待專員確認」', (await status(page)) === '待專員確認');
  check('顯示待專員確認提示', await tid(page, 'specialist-pending').isVisible());
  await shot(page, '13-specialist-review.png', true);
  await page.goto(`${BASE}#/case/LC-2026-0001/build`);
  check('專員確認前不可開始建置', await tid(page, 'build-blocked').isVisible());
  await page.goto(`${BASE}#/case/LC-2026-0001/confirm`);
  await tid(page, 'specialist-approve').click();
  check('未填專員姓名不可確認', (await status(page)) === '待專員確認');
  await tid(page, 'specialist-name').fill('示範專員 D');
  await tid(page, 'specialist-note').fill('已到府確認冷氣壓縮機異常，維修不符成本');
  await tid(page, 'specialist-approve').click();
  check('專員確認後狀態為「已確認・待建置」', (await status(page)) === '已確認・待建置');

  await page.goto(`${BASE}#/tech/LC-2026-0001`);
  await fillBaseline(page);
  await tid(page, 'start-build').click();
  await tid(page, 'all-tasks-done').click();
  const locked = tid(page, 'task-locked');
  check(`關鍵條件未確認時，${await locked.count()} 項相關工作被鎖定（冷氣、捲簾、定時插座）`, (await locked.count()) === 3);
  check('鎖定工作的「完成」按鈕不可按', await locked.first().getByRole('button', { name: '完成', exact: true }).isDisabled());
  check('冷氣安裝須電源與管線確認', /電源|管線/.test(await locked.filter({ hasText: '冷氣' }).innerText()));
  check('有未確認關鍵條件時不可結案', (await tid(page, 'complete-blockers').innerText()).includes('關鍵條件'));
  await confirmAllCritical(page);
  check('專業人員確認後工作解鎖', (await locked.count()) === 0);

  // 顧問加入自訂品項
  const page2 = await freshPage();
  await generateLin(page2);
  await tid(page2, 'edit-plan-2').click();
  await tid(page2, 'custom-name').fill('訂製木作遮陽板');
  await tid(page2, 'custom-price').fill('9000');
  await tid(page2, 'add-custom').click();
  await tid(page2, 'save-plan').click();
  check('加入自訂品項後 Level 2 轉為非標準方案', await tid(page2, 'plan-2').locator('[data-testid=nonstandard-badge]').isVisible());
  check('自訂品項列為關鍵條件', (await tid(page2, 'plan-2-critical').innerText()).includes('訂製木作遮陽板'));
  await confirmPlan(page2, 'LC-2026-0001', 2);
  check('非標準 Level 2 確認後送專員', (await status(page2)) === '待專員確認');
});

await scenario('E2E-6 驗收失敗不能結案', async () => {
  const page = await freshPage();
  await generateLin(page);
  await confirmPlan(page, 'LC-2026-0001', 2);
  await startBuildAndFinishTasks(page, 'LC-2026-0001');
  await judgeAll(page, '通過');
  await assess(page);
  await tid(page, 'acc-row').nth(0).getByRole('button', { name: '未通過', exact: true }).click();
  check('任一項未通過時整體結果為「未通過」', (await tid(page, 'overall').innerText()).includes('未通過'));
  await tid(page, 'submit-acceptance').click();
  check('未選擇未通過原因時不可送出', (await page.locator('[data-testid=acceptance] .error').innerText()).includes('未通過原因'));
  await chip(page, 'fail-reasons', '設備或安裝問題').click();
  await tid(page, 'submit-acceptance').click();
  check('未選擇後續處理時不可送出', (await page.locator('[data-testid=acceptance] .error').innerText()).includes('待調整'));
  await tid(page, 'fa-adjust').check();
  await tid(page, 'submit-acceptance').click();
  check('送出後狀態為「驗收待調整」', (await techStatus(page)) === '驗收待調整');
  check('「標示案件完成」按鈕不可按', await tid(page, 'complete-case').isDisabled());
  check('顯示不能完成的原因', (await tid(page, 'complete-blockers').innerText()).includes('未通過'));
  check('驗收紀錄保存未通過原因與後續處理', (await tid(page, 'acc-round').first().innerText()).includes('設備或安裝問題'));
  await shot(page, '14-acceptance-fail.png', true);

  // 全部項目通過，但顧客需要他人協助才能操作 → 部分通過，仍不可完成
  await judgeAll(page, '通過');
  await assess(page, { autonomy: 'needs_help' });
  check('需要他人協助操作時整體結果下修為「部分通過」', (await tid(page, 'overall').innerText()).includes('部分通過'));
  await chip(page, 'fail-reasons', '顧客無法自主操作').click();
  await tid(page, 'fa-specialist').check();
  await tid(page, 'submit-acceptance').click();
  check('部分通過時仍不可完成', await tid(page, 'complete-case').isDisabled());

  await page.goto(`${BASE}#/`);
  check('案件列表狀態為「驗收待調整」', (await tid(page, 'case-LC-2026-0001').innerText()).includes('驗收待調整'));

  await page.goto(`${BASE}#/tech/LC-2026-0001`);
  await judgeAll(page, '通過');
  await assess(page);
  await tid(page, 'submit-acceptance').click();
  check('重新驗收通過後才可完成', await tid(page, 'complete-case').isEnabled());
  check('驗收紀錄保留 3 個回合', (await tid(page, 'acc-round').count()) === 3);
});

await scenario('E2E-7 第 7 天及第 30 天回訪紀錄可正確保存', async () => {
  const page = await freshPage();
  await generateLin(page);
  await confirmPlan(page, 'LC-2026-0001', 1);
  await startBuildAndFinishTasks(page, 'LC-2026-0001');
  await passAcceptanceAndComplete(page);
  await page.goto(`${BASE}#/case/LC-2026-0001/follow`);
  await addFollow(page, { checkpoint: 'D7', summary: '第 7 天：每天午後都有使用', next: 'remedy', remedy: 'remote_included', needs: '電話協助重設冷氣定時' });
  await addFollow(page, { checkpoint: 'D30', using: 'partly', operate: 'independent', pain: 'partly', summary: '第 30 天：偶爾仍覺得窗邊熱', next: 'remedy', remedy: 'remote_included', needs: '再次遠端協助' });
  check('遠端補救已使用 1 次後，第 2 次會被擋下並提示改為另行報價或原服務未履行補救', (await page.locator('[data-testid=fu-form] .error').innerText()).includes('另行評估報價'));
  await tid(page, 'fu-remedy').locator('[data-value=service_gap]').click();
  await tid(page, 'fu-save').click();
  await page.reload();
  const items = tid(page, 'followup');
  check('重新整理後保存 2 筆回訪', (await items.count()) === 2);
  const d7 = await items.nth(0).innerText();
  const d30 = await items.nth(1).innerText();
  check('第 7 天紀錄：時間點、持續使用、自主操作、原困擾、補救類型', d7.includes('第 7 天追蹤') && d7.includes('仍持續使用') && d7.includes('大字操作卡') && d7.includes('已改善') && d7.includes('約定範圍內遠端補救'));
  check('第 30 天紀錄：偶爾使用、可獨立操作、部分仍存在、原服務未履行之補救', d30.includes('第 30 天追蹤') && d30.includes('偶爾使用') && d30.includes('可獨立操作') && d30.includes('部分仍存在') && d30.includes('不向顧客收費'));
  check('第 7 天／第 30 天狀態皆顯示已完成', (await tid(page, 'cp-D7').innerText()).includes('已完成') && (await tid(page, 'cp-D30').innerText()).includes('已完成'));
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('jiujujia-workbench/v2')).cases.find((c) => c.id === 'LC-2026-0001').followUps);
  check('localStorage 保存結構化欄位', stored[1].checkpoint === 'D30' && stored[1].stillUsing === 'partly' && stored[1].remedyType === 'service_gap');
  await shot(page, '23-follow-d7-d30.png', true);
});

await scenario('E2E-8 修改需求後可重新調整方案（回歸）', async () => {
  const page = await freshPage();
  await generateLin(page);
  check('Level 2 原本包含隔熱遮光捲簾', (await tid(page, 'plan-2').innerText()).includes('隔熱遮光捲簾'));
  await page.goto(`${BASE}#/case/LC-2026-0001/needs`);
  await chip(page, 'pains', '午後西曬').click();
  await chip(page, 'pains', '陽光刺眼').click();
  check('需求頁提示方案需重新調整', await tid(page, 'stale-notice').isVisible());
  await page.goto(`${BASE}#/case/LC-2026-0001/confirm?level=2`);
  check('方案過期時不可確認', await tid(page, 'confirm-blocked').isVisible());
  await page.goto(`${BASE}#/case/LC-2026-0001/plans`);
  check('方案頁顯示「需求或盤點已修改」', await tid(page, 'stale-plans').isVisible());
  await shot(page, '12-plans-stale.png');
  await tid(page, 'regenerate-plans').click();
  check('重新調整後提示消失', !(await tid(page, 'stale-plans').isVisible()));
  check('重新調整後 Level 2 不再建議遮光捲簾', !(await tid(page, 'plan-2').innerText()).includes('隔熱遮光捲簾'));
});

await scenario('E2E-9 重新整理頁面後主要案件資訊仍保留（回歸）', async () => {
  const page = await freshPage();
  await generateLin(page);
  await confirmPlan(page, 'LC-2026-0001', 2);
  await startBuildAndFinishTasks(page, 'LC-2026-0001');
  await page.reload();
  check('重新整理後仍在技師視圖且建置工作皆為完成', (await tid(page, 'build-tasks').locator('.progress-pill').innerText()).match(/(\d+)／\1/));
  check('重新整理後建置前紀錄與關鍵條件確認仍保留', (await tid(page, 'baseline-summary').isVisible()) && (await tid(page, 'critical-panel').innerText()).includes('全部已確認'));
  await page.goto(`${BASE}#/`);
  await page.reload();
  check('重新整理後案件列表狀態為「情境建置中」', (await tid(page, 'case-LC-2026-0001').innerText()).includes('情境建置中'));
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('jiujujia-workbench/v2')).cases.length);
  check(`localStorage 保存 ${stored} 筆案件`, stored >= 3);
});

await scenario('E2E-10 顧客版生活改善單可正常列印及輸出 PDF', async () => {
  const page = await freshPage();
  await page.goto(`${BASE}#/report/LC-2026-0002`);
  await page.emulateMedia({ media: 'print' });
  check('列印時隱藏工具列', !(await page.locator('.report-toolbar').isVisible()));
  check('列印時顯示報告內容', await tid(page, 'report').isVisible());
  const fontSize = await tid(page, 'report').evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  check(`列印字級 ${fontSize.toFixed(1)}px（約 12.5pt，熟齡易讀）`, fontSize >= 16);
  check('列印版包含完整費用明細（總額 NT$ 4,000）', (await tid(page, 'report-fee-total').innerText()) === money(4000));
  check('列印版包含第 7 天回訪紀錄', (await tid(page, 'report-followups').innerText()).includes('第 7 天'));
  await shot(page, '15-report-print-media.png', true);
  const pages = await exportPdf(page, 'sample-report.pdf');
  check(`輸出 A4 PDF 共 ${pages} 頁`, pages >= 2 && pages <= 8);
  check('過程無 JavaScript 錯誤', page.errors.length === 0);
});

await scenario('E2E-11 門市平板（橫向）版面（回歸）', async () => {
  const page = await freshPage({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, hasTouch: true });
  await generateLin(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check('平板寬度無水平捲動', !overflow);
  await shot(page, '16-tablet-plans.png');
  await page.goto(`${BASE}#/case/LC-2026-0001/inventory`);
  await shot(page, '17-tablet-inventory.png');
  const small = await page.evaluate(() =>
    [...document.querySelectorAll('.btn:not(.sm), .chip, .tab')].filter((b) => b.getBoundingClientRect().height > 0 && b.getBoundingClientRect().height < 40).length,
  );
  check('主要按鈕觸控高度 ≥ 40px', small === 0);
});

await scenario('E2E-12 盤點項目可標記為阻擋條件；一般待確認資訊不阻擋', async () => {
  const page = await freshPage();
  // 顧問在居家盤點將冷氣標記為阻擋條件
  await page.goto(`${BASE}#/case/LC-2026-0001/inventory`);
  const ac = tid(page, 'device-row').first();
  await ac.locator('[data-testid=blocking-check]').check();
  await ac.locator('[data-testid=blocking-category]').selectOption('電源');
  await ac.locator('[data-testid=blocking-reason]').fill('冷氣插座有焦痕，需電工確認（測試）');
  await shot(page, '24-inventory-blocking.png');
  await generateLin(page);
  await confirmPlan(page, 'LC-2026-0001', 1);
  await page.goto(`${BASE}#/tech/LC-2026-0001`);
  check('交接單列出盤點阻擋條件', (await tid(page, 'handoff-critical').innerText()).includes('焦痕'));
  await fillBaseline(page);
  await tid(page, 'start-build').click();
  await tid(page, 'all-tasks-done').click();
  const locked = tid(page, 'task-locked');
  const n = await locked.count();
  check(`冷氣相關的 ${n} 項工作在確認前鎖定`, n >= 2 && (await locked.allInnerTexts()).every((t) => t.includes('冷氣')));
  check('一般待確認資訊（窗戶尺寸）不被阻擋', !(await locked.allInnerTexts()).some((t) => t.includes('窗戶尺寸')));
  check('有未確認的阻擋條件時不可結案', (await tid(page, 'complete-blockers').innerText()).includes('關鍵條件'));
  // 技師現場再標記一項環境條件
  await tid(page, 'mb-item').selectOption({ label: '環境：閱讀區附近插座' });
  await tid(page, 'mb-category').selectOption('安全');
  await tid(page, 'mb-reason').fill('延長線過載（測試）');
  await tid(page, 'mb-submit').click();
  await locked.filter({ hasText: '處理阻擋條件' }).first().waitFor({ timeout: 3000 }).catch(() => {});
  check('技師現場標記後新增「處理阻擋條件」工作並鎖定', (await locked.allInnerTexts()).some((t) => t.includes('處理阻擋條件：閱讀區附近插座')));
  await shot(page, '25-tech-mark-blocking.png', true);
  await confirmAllCritical(page);
  check('相關人員確認後工作全部解鎖', (await locked.count()) === 0);
  await tid(page, 'all-tasks-done').click();
  await passAcceptanceAndComplete(page);
  check('確認阻擋條件後案件可完成', await tid(page, 'case-completed').isVisible());
  check('過程無 JavaScript 錯誤', page.errors.length === 0);
});

await scenario('E2E-13 舊版資料不相容提醒', async () => {
  const page = await freshPage();
  check('一般情況不顯示舊版資料提醒', (await tid(page, 'legacy-notice').count()) === 0);
  await page.evaluate(() => localStorage.setItem('jiujujia-workbench/v1', JSON.stringify({ version: 1, cases: [] })));
  await page.reload();
  check('偵測到 v1.0 舊資料時顯示不相容提醒', (await tid(page, 'legacy-notice').innerText()).includes('不相容'));
  check('提醒說明已改為示範資料、不提供資料轉移', /示範資料[\s\S]*不提供資料轉移/.test(await tid(page, 'legacy-notice').innerText()));
  check('案件列表顯示示範資料', await tid(page, 'case-LC-2026-0001').isVisible());
  await shot(page, '26-legacy-notice.png');
  await tid(page, 'legacy-dismiss').click();
  await page.reload();
  check('按「我知道了」後不再顯示', (await tid(page, 'legacy-notice').count()) === 0);
  check('舊版資料未被刪除（不做轉移也不清除）', (await page.evaluate(() => localStorage.getItem('jiujujia-workbench/v1'))) !== null);
});

await browser.close();
server?.kill();

// ── 輸出報告 ──
const total = results.reduce((s, r) => s + r.checks.length, 0);
const passed = results.reduce((s, r) => s + r.checks.filter((c) => c.ok).length, 0);
const lines = [
  '# 端到端測試結果',
  '',
  `執行時間：${new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}（Chromium headless，Playwright）`,
  '',
  `情境：${results.filter((r) => r.ok).length}／${results.length} 通過；檢查點：${passed}／${total} 通過`,
  '',
];
for (const r of results) {
  lines.push(`## ${r.ok ? '✅' : '❌'} ${r.name}（${(r.ms / 1000).toFixed(1)} 秒）`, '');
  for (const c of r.checks) lines.push(`- ${c.ok ? '✅' : '❌'} ${c.desc}`);
  if (r.error) lines.push(`- ❌ ${r.error}`);
  lines.push('');
}
writeFileSync(path.join(ROOT, 'docs/test-results.md'), lines.join('\n'));
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} scenarios, ${passed}/${total} checks passed`);
process.exit(results.every((r) => r.ok) ? 0 : 1);
