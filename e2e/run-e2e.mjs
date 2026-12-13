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
async function startBuildAndFinishTasks(page, caseId) {
  await page.goto(`${BASE}#/tech/${caseId}`);
  await tid(page, 'start-build').click();
  await tid(page, 'all-tasks-done').click();
}
async function judgeAll(page, result) {
  const rows = tid(page, 'acc-row');
  const n = await rows.count();
  for (let i = 0; i < n; i++) await rows.nth(i).getByRole('button', { name: result, exact: true }).click();
  return n;
}

// ════════════════════════════════════════════
await scenario('E2E-1 主流程：建立案件 → 需求 → 盤點 → 比較 → 確認 → 生活改善單 → 建置 → 驗收 → 完成 → 回訪', async () => {
  const page = await freshPage();
  await shot(page, '01-case-list.png');
  check('案件列表顯示林女士示範案件', await tid(page, 'case-LC-2026-0001').isVisible());

  // 建立案件
  await tid(page, 'new-case').click();
  await tid(page, 'nc-name').fill('張女士（測試）');
  await tid(page, 'nc-age').fill('66');
  await tid(page, 'nc-household').fill('與配偶同住');
  await shot(page, '02-new-case.png');
  await tid(page, 'nc-submit').click();
  await page.waitForURL(/case\/LC-2026-0004\/needs/);
  check('建立案件後進入需求診斷，狀態為「需求診斷中」', (await status(page)) === '需求診斷中');
  check('需求未填完時無法前往下一步', await tid(page, 'needs-next').isDisabled());

  // 需求診斷：套用示範內容後再手動調整一項
  await tid(page, 'fill-demo-needs').click();
  await chip(page, 'goals', '控制電費支出').click();
  check('引導式需求填寫完成後可前往盤點', await tid(page, 'needs-next').isEnabled());
  await shot(page, '03-needs.png', true);

  // 重新整理：資料仍保留
  await page.reload();
  check('重新整理後需求內容仍保留（已勾選「控制電費支出」）', (await chip(page, 'goals', '控制電費支出').getAttribute('aria-pressed')) === 'true');
  await tid(page, 'needs-next').click();
  check('完成需求後狀態變為「居家盤點中」', (await status(page)) === '居家盤點中');

  // 盤點
  check('未記錄設備時無法前往方案', await tid(page, 'inventory-next').isDisabled());
  await tid(page, 'fill-demo-inventory').click();
  const c1 = await tid(page, 'vcount-confirmed').locator('.n').innerText();
  const c2 = await tid(page, 'vcount-pending').locator('.n').innerText();
  const c3 = await tid(page, 'vcount-specialist').locator('.n').innerText();
  check(`盤點區分已確認(${c1})／待確認(${c2})／需專員處理(${c3})`, Number(c1) > 0 && Number(c2) > 0 && Number(c3) > 0);
  await shot(page, '04-inventory.png', true);
  await tid(page, 'inventory-next').click();
  check('完成盤點後狀態變為「方案規劃中」', (await status(page)) === '方案規劃中');

  // 方案比較
  await tid(page, 'generate-plans').click();
  for (const l of [1, 2, 3]) check(`顯示 Level ${l} 方案`, await tid(page, `plan-${l}`).isVisible());
  check('Level 1 標示「不需增購設備」', (await tid(page, 'plan-1').innerText()).includes('不需增購設備'));
  check('價格標示為模擬價格', (await page.locator('.price-flag').innerText()).includes('模擬價格'));
  check('Level 3 標示非標準・需專員確認', await tid(page, 'plan-3').locator('[data-testid=nonstandard-badge]').isVisible());
  await shot(page, '05-plans-compare.png', true);

  // 顧問修改 Level 2：移除定時插座
  const before = await tid(page, 'plan-2-total').innerText();
  await tid(page, 'edit-plan-2').click();
  await shot(page, '06-plan-editor.png');
  await tid(page, 'plan-editor').locator('button[aria-label="移除 定時插座（實體按鍵型）"]').click();
  await tid(page, 'save-plan').click();
  const after = await tid(page, 'plan-2-total').innerText();
  check(`顧問可修改方案，Level 2 合計 ${before} → ${after}`, before !== after);
  check('修改後顯示「顧問已修改」', (await tid(page, 'plan-2').innerText()).includes('顧問已修改'));

  // 方案確認
  await tid(page, 'choose-plan-2').click();
  check('未完成服務範圍確認時不可送出', await tid(page, 'confirm-plan').isDisabled());
  for (const k of ALL_SCOPES) await tid(page, `scope-${k}`).check();
  await tid(page, 'customer-sign').fill('張女士');
  await shot(page, '07-confirm.png', true);
  await tid(page, 'confirm-plan').click();
  check('標準方案確認後狀態為「已確認・待建置」', (await status(page)) === '已確認・待建置');
  await page.reload();
  check('重新整理後確認結果仍保留', await tid(page, 'confirmed-summary').isVisible());

  // 生活改善單
  await tid(page, 'open-report').click();
  const report = await tid(page, 'report').innerText();
  for (const sec of ['您想要的生活', '家裡現在的情況', '三種改善方式比較', '您確認的方案', '硬體費用', '服務費用', '服務範圍包含', '驗收目標', '後續服務'])
    check(`生活改善單包含「${sec}」`, report.includes(sec));
  await shot(page, '08-report.png', true);
  await page.evaluate(() => {
    window.__printed = 0;
    window.print = () => window.__printed++;
  });
  await tid(page, 'print-report').click();
  check('按下「列印／輸出 PDF」會呼叫瀏覽器列印', (await page.evaluate(() => window.__printed)) === 1);

  // 技師視圖
  await page.goto(`${BASE}#/tech/LC-2026-0004`);
  const handoff = await tid(page, 'handoff').innerText();
  check('交接單帶入操作偏好與到府待確認事項', handoff.includes('實體按鍵') && handoff.includes('窗戶尺寸'));
  await tid(page, 'start-build').click();
  check('開始建置後狀態為「情境建置中」', (await page.locator('h1 .status').innerText()) === '情境建置中');
  const taskCount = await tid(page, 'build-tasks').locator('.task').count();
  check(`依方案自動產生 ${taskCount} 項建置工作`, taskCount > 5);
  await tid(page, 'log-text').fill('窗戶實際尺寸 176×205 cm，可鑽孔（測試紀錄）');
  await tid(page, 'add-log').click();
  await tid(page, 'all-tasks-done').click();
  await shot(page, '09-tech-view.png', true);

  // 驗收：全部通過
  const n = await judgeAll(page, '通過');
  check(`驗收目標 ${n} 項（生活成果＋自主操作）`, n >= 4);
  check('整體結果顯示「通過」', (await tid(page, 'overall').innerText()).includes('通過'));
  await tid(page, 'submit-acceptance').click();
  check('驗收通過後可標示完成', await tid(page, 'complete-case').isEnabled());
  await tid(page, 'complete-case').click();
  check('案件標示為已完成', await tid(page, 'case-completed').isVisible());
  await shot(page, '10-acceptance-pass.png', true);

  // 持續追蹤
  await page.goto(`${BASE}#/case/LC-2026-0004/follow`);
  await tid(page, 'fu-summary').fill('兩週後電話回訪：可自行操作捲簾與閱讀燈（測試）');
  await tid(page, 'fu-save').click();
  check('新增回訪紀錄後狀態為「持續追蹤中」', (await status(page)) === '持續追蹤中');
  await tid(page, 'fu-summary').fill('一個月後回訪');
  await tid(page, 'fu-needs').fill('冬天傍晚客廳偏暗');
  await tid(page, 'fu-update').click();
  await page.waitForURL(/LC-2026-0005\/needs/);
  check('回訪新需求可建立情境更新案件（LC-2026-0005）', (await page.locator('.case-header').innerText()).includes('張女士'));
  await page.goto(`${BASE}#/case/LC-2026-0004/follow`);
  await shot(page, '11-follow-up.png', true);
  check('過程無 JavaScript 錯誤', page.errors.length === 0);
});

await scenario('E2E-2 不購買新設備（Level 1）可完成整個流程', async () => {
  const page = await freshPage();
  await generateLin(page);
  await confirmPlan(page, 'LC-2026-0001', 1);
  check('Level 1 為標準方案，直接確認（不需專員）', (await status(page)) === '已確認・待建置');
  await page.goto(`${BASE}#/report/LC-2026-0001`);
  const chosen = await tid(page, 'report-chosen').innerText();
  check('生活改善單顯示硬體費用 NT$ 0', /硬體費用\s*NT\$ 0/.test(chosen));
  await startBuildAndFinishTasks(page, 'LC-2026-0001');
  const tasks = await tid(page, 'build-tasks').innerText();
  check('建置工作不含任何硬體安裝', !tasks.includes('安裝／設置'));
  await judgeAll(page, '通過');
  await tid(page, 'submit-acceptance').click();
  await tid(page, 'complete-case').click();
  check('Level 1 案件可完成', await tid(page, 'case-completed').isVisible());
});

await scenario('E2E-3 修改需求後可重新調整方案', async () => {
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

await scenario('E2E-4 非標準方案須人工（專員）確認', async () => {
  const page = await freshPage();
  await generateLin(page);
  // (a) 系統判定：Level 3 含冷氣更新
  await confirmPlan(page, 'LC-2026-0001', 3);
  check('選擇 Level 3 後狀態為「待專員確認」', (await status(page)) === '待專員確認');
  check('顯示待專員確認提示', await tid(page, 'specialist-pending').isVisible());
  await shot(page, '13-specialist-review.png', true);
  await page.goto(`${BASE}#/case/LC-2026-0001/build`);
  check('專員確認前不可開始建置', await tid(page, 'build-blocked').isVisible());
  await page.goto(`${BASE}#/case/LC-2026-0001/confirm`);
  await tid(page, 'specialist-approve').click();
  check('未填專員姓名不可確認', (await status(page)) === '待專員確認');
  await tid(page, 'specialist-name').fill('示範專員 D');
  await tid(page, 'specialist-note').fill('已電話確認室外機位置');
  await tid(page, 'specialist-approve').click();
  check('專員確認後狀態為「已確認・待建置」', (await status(page)) === '已確認・待建置');

  // (b) 顧問加入自訂品項
  const page2 = await freshPage();
  await generateLin(page2);
  await tid(page2, 'edit-plan-2').click();
  await tid(page2, 'custom-name').fill('訂製木作遮陽板');
  await tid(page2, 'custom-price').fill('9000');
  await tid(page2, 'add-custom').click();
  await tid(page2, 'save-plan').click();
  check('加入自訂品項後 Level 2 轉為非標準方案', await tid(page2, 'plan-2').locator('[data-testid=nonstandard-badge]').isVisible());
  await confirmPlan(page2, 'LC-2026-0001', 2);
  check('非標準 Level 2 確認後送專員', (await status(page2)) === '待專員確認');
});

await scenario('E2E-5 驗收未通過時不能標示為完成', async () => {
  const page = await freshPage();
  await generateLin(page);
  await confirmPlan(page, 'LC-2026-0001', 2);
  await startBuildAndFinishTasks(page, 'LC-2026-0001');
  await judgeAll(page, '通過');
  await tid(page, 'acc-row').nth(0).getByRole('button', { name: '未通過', exact: true }).click();
  check('任一項未通過時整體結果為「未通過」', (await tid(page, 'overall').innerText()).includes('未通過'));
  await tid(page, 'submit-acceptance').click();
  check('未選擇後續處理時不可送出', (await page.locator('[data-testid=acceptance] .error').innerText()).includes('待調整'));
  await tid(page, 'fa-adjust').check();
  await tid(page, 'submit-acceptance').click();
  check('送出後狀態為「驗收待調整」', (await page.locator('h1 .status').innerText()) === '驗收待調整');
  check('「標示案件完成」按鈕不可按', await tid(page, 'complete-case').isDisabled());
  check('顯示不能完成的原因', (await tid(page, 'complete-blockers').innerText()).includes('未通過'));
  await shot(page, '14-acceptance-fail.png', true);

  // 部分通過＋需要專員處理，仍不可完成
  await judgeAll(page, '通過');
  await tid(page, 'acc-row').nth(1).getByRole('button', { name: '部分通過', exact: true }).click();
  await tid(page, 'fa-specialist').check();
  await tid(page, 'submit-acceptance').click();
  check('部分通過時仍不可完成', await tid(page, 'complete-case').isDisabled());

  // 列表也顯示為需處理
  await page.goto(`${BASE}#/`);
  check('案件列表狀態為「驗收待調整」', (await tid(page, 'case-LC-2026-0001').innerText()).includes('驗收待調整'));

  // 調整後重新驗收通過
  await page.goto(`${BASE}#/tech/LC-2026-0001`);
  await judgeAll(page, '通過');
  await tid(page, 'submit-acceptance').click();
  check('重新驗收通過後才可完成', await tid(page, 'complete-case').isEnabled());
  check('驗收紀錄保留 3 個回合', (await tid(page, 'acc-round').count()) === 3);
});

await scenario('E2E-6 重新整理頁面後主要案件資訊仍保留', async () => {
  const page = await freshPage();
  await generateLin(page);
  await confirmPlan(page, 'LC-2026-0001', 2);
  await startBuildAndFinishTasks(page, 'LC-2026-0001');
  await page.reload();
  check('重新整理後仍在技師視圖且建置工作皆為完成', (await tid(page, 'build-tasks').locator('.progress-pill').innerText()).match(/(\d+)／\1/));
  await page.goto(`${BASE}#/`);
  await page.reload();
  check('重新整理後案件列表狀態為「情境建置中」', (await tid(page, 'case-LC-2026-0001').innerText()).includes('情境建置中'));
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('jiujujia-workbench/v1')).cases.length);
  check(`localStorage 保存 ${stored} 筆案件`, stored >= 3);
});

await scenario('E2E-7 生活改善單可正確列印（列印樣式＋PDF 輸出）', async () => {
  const page = await freshPage();
  await page.goto(`${BASE}#/report/LC-2026-0002`);
  await page.emulateMedia({ media: 'print' });
  check('列印時隱藏工具列', !(await page.locator('.report-toolbar').isVisible()));
  check('列印時顯示報告內容', await tid(page, 'report').isVisible());
  const fontSize = await tid(page, 'report').evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  check(`列印字級 ${fontSize.toFixed(1)}px（約 12.5pt，熟齡易讀）`, fontSize >= 16);
  await shot(page, '15-report-print-media.png', true);
  const pdfPath = path.join(ROOT, 'docs/sample-report.pdf');
  await page.pdf({ path: pdfPath, format: 'A4', printBackground: true, preferCSSPageSize: true });
  const pdf = readFileSync(pdfPath).toString('latin1');
  const pages = (pdf.match(/\/Type\s*\/Page[^s]/g) || []).length;
  check(`輸出 A4 PDF 共 ${pages} 頁`, pages >= 2 && pages <= 6);
});

await scenario('E2E-8 門市平板（橫向）版面', async () => {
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
