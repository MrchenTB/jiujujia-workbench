import {
  FlowError,
  OUT_OF_SCOPE,
  SCOPE_CHECKS,
  acceptanceOverall,
  addFollowUp,
  approveSpecialist,
  completeCase,
  completionBlockers,
  confirmCritical,
  confirmSelection,
  createUpdateCase,
  criticalStatus,
  defaultBaseline,
  generatePlans,
  hasNewHardware,
  isNonStandard,
  isPlansStale,
  isSelectable,
  markAllTodoDone,
  markInventoryBlocking,
  needsMissing,
  taskBlockers,
  planFees,
  planTotals,
  remoteRemedyStatus,
  saveBaseline,
  saveNeeds,
  setTaskState,
  startBuild,
  submitAcceptance,
  updatePlan,
  createCase,
  saveInventory,
} from './caseLogic';
import { buildSeedCases, linInventory, linNeeds } from '../data/seed';
import { hasLegacyData, loadCases, saveCases, STORAGE_KEY, type KV } from '../state/store';
import { AFTERCARE_POLICY, CATALOG, PRICE_DISCLAIMER, PRICE_VERSION, SERVICE_FEES, feeBreakdown } from '../data/pricing';
import type { AcceptanceCheck, AcceptanceRound, Device, FollowUp, ServiceCase } from './types';

const ALL_CHECKS = Object.fromEntries(SCOPE_CHECKS.map((s) => [s.key, true]));
const TODAY = () => new Date().toISOString().slice(0, 10);

function lin(): ServiceCase {
  return buildSeedCases().find((c) => c.id === 'LC-2026-0001')!;
}

/** 林女士案件，但修改客廳冷氣的盤點紀錄 */
function linWithAC(patch: Partial<Device>): ServiceCase {
  const c = lin();
  return { ...c, inventory: { ...c.inventory, devices: c.inventory.devices.map((d) => (d.category === '冷氣' ? { ...d, ...patch } : d)) } };
}

function passAll(c: ServiceCase): AcceptanceCheck[] {
  const plan = c.plans!.find((p) => p.level === c.selection!.level)!;
  return plan.targets.map((t) => ({ targetId: t.id, result: 'pass' as const, note: '' }));
}

function acc(checks: AcceptanceCheck[], o: Partial<Omit<AcceptanceRound, 'id' | 'at' | 'overall'>> = {}): Omit<AcceptanceRound, 'id' | 'at' | 'overall'> {
  return {
    inspector: 't',
    customerComment: '',
    checks,
    comfortAfter: 4,
    improvement: 'clear',
    observation: '',
    autonomy: 'with_aid',
    aids: '大字操作卡',
    failReasons: [],
    followAction: 'none',
    followNote: '',
    ...o,
  };
}

function fu(o: Partial<Omit<FollowUp, 'id'>> = {}): Omit<FollowUp, 'id'> {
  return {
    at: TODAY(),
    checkpoint: 'D7',
    method: '電話',
    stillUsing: 'yes',
    canOperate: 'with_aid',
    painPersists: 'no',
    summary: 'ok',
    nextStep: 'none',
    newNeeds: '',
    ...o,
  };
}

const withBaseline = (c: ServiceCase) => saveBaseline(c, { ...defaultBaseline(c), customerAgreed: '林女士' });

function doneAllTasks(c: ServiceCase): ServiceCase {
  return { ...c, build: { ...c.build, tasks: c.build.tasks.map((t) => ({ ...t, state: 'done' as const })) } };
}

/** 從方案確認到驗收通過並結案 */
function completeLevel(c: ServiceCase, level: 1 | 2): ServiceCase {
  c = withBaseline(confirmSelection(c, level, ALL_CHECKS, '林女士'));
  c = startBuild(c, '技師', '');
  for (const k of criticalStatus(c).open) c = confirmCritical(c, k.id, '專業人員', '安裝技師', '');
  c = markAllTodoDone(c);
  c = submitAcceptance(c, acc(passAll(c)));
  return completeCase(c);
}

describe('示範資料', () => {
  it('林女士示範案件已完成需求與盤點，處於方案規劃', () => {
    const c = lin();
    expect(c.status).toBe('planning');
    expect(c.isDemo).toBe(true);
    expect(needsMissing(c.needs)).toEqual([]);
    expect(c.plans).toBeNull();
  });
  it('王先生示範案件已完成並進入追蹤（含第 7 天結構化回訪）', () => {
    const w = buildSeedCases().find((c) => c.id === 'LC-2026-0002')!;
    expect(w.status).toBe('following');
    expect(w.baseline).not.toBeNull();
    expect(w.followUps[0].checkpoint).toBe('D7');
  });
});

describe('F02/F03 需求與盤點', () => {
  it('需求未填完不會進入盤點階段', () => {
    let c = createCase({ id: 'T-1', customer: { name: 'x', age: '', household: '', district: '', contactNote: '' }, consultant: 'a', store: 's' });
    c = saveNeeds(c, { ...c.needs, goals: ['午後舒適閱讀'] });
    expect(c.status).toBe('diagnosis');
    c = saveNeeds(c, linNeeds());
    expect(c.status).toBe('inventory');
    c = saveInventory(c, linInventory());
    expect(c.status).toBe('planning');
  });
  it('需求不完整時不可產生方案', () => {
    const c = createCase({ id: 'T-2', customer: { name: 'x', age: '', household: '', district: '', contactNote: '' }, consultant: 'a', store: 's' });
    expect(() => generatePlans(c)).toThrow(FlowError);
  });
});

describe('P0-01 收費架構（集中管理之測試價格）', () => {
  it('測試價格與商業分析 V1 一致', () => {
    expect(SERVICE_FEES.diagnosis).toBe(1800);
    expect(SERVICE_FEES.build).toEqual({ 1: 3200, 2: 5800, 3: 8000 });
    expect(SERVICE_FEES.diagnosisCreditCap).toBe(1000);
  });
  it('L1 無硬體：診斷 1,800＋建置 3,200−折抵 1,000＝4,000', () => {
    const l1 = generatePlans(lin()).plans![0];
    expect(planFees(l1)).toEqual({ diagnosis: 1800, build: 3200, credit: 1000, buildNet: 2200, hardware: 0, install: 0, total: 4000, dueAfterDiagnosis: 2200 });
  });
  it('L2：硬體費與標準安裝費另列，總額＝診斷＋建置−折抵＋硬體＋安裝', () => {
    const l2 = generatePlans(lin()).plans![1];
    const price = (kind: string) =>
      l2.lines.filter((l) => l.kind === kind).reduce((s, l) => s + CATALOG.find((c) => c.id === l.catalogId)!.price * l.qty, 0);
    const f = planFees(l2)!;
    expect(f.hardware).toBe(price('hardware'));
    expect(f.install).toBe(price('install'));
    expect(f.build).toBe(5800);
    expect(f.total).toBe(1800 + 5800 - 1000 + f.hardware + f.install);
  });
  it('建置服務費不與標準安裝費重複：方案品項中不再包含情境調整或教學服務', () => {
    for (const p of generatePlans(lin()).plans!) {
      expect(p.lines.every((l) => l.kind === 'hardware' || l.kind === 'install')).toBe(true);
    }
    expect(CATALOG.every((c) => c.kind === 'hardware' || c.kind === 'install')).toBe(true);
    expect(CATALOG.some((c) => /教學|情境調整/.test(c.name))).toBe(false);
  });
  it('價格口徑：測試價格為含稅對外顯示價（數字不變）', () => {
    expect(PRICE_DISCLAIMER).toContain('含稅');
    expect(PRICE_VERSION).toContain('含稅');
    expect(SCOPE_CHECKS.find((x) => x.key === 'price')!.text).toContain('含稅');
  });
  it('折抵不超過上限', () => {
    expect(feeBreakdown(1, 0, 0).credit).toBe(Math.min(SERVICE_FEES.diagnosisCreditCap, SERVICE_FEES.diagnosis));
  });
});

describe('P0-02 三層級推薦邏輯', () => {
  it('產生三個層級；L1 不需購買硬體；各層級附適用原因', () => {
    const [l1, l2, l3] = generatePlans(lin()).plans!;
    expect(hasNewHardware(l1)).toBe(false);
    expect(planTotals(l1).goods).toBe(0);
    expect(l1.fitReasons.join()).toContain('優先評估既有設備');
    expect(l2.lines.some((l) => l.catalogId === 'HW-BLIND')).toBe(true);
    expect(l2.lines.some((l) => l.catalogId === 'HW-LAMP')).toBe(true);
    expect(l2.fitReasons.length).toBeGreaterThan(0);
    expect(l3.fitReasons.length).toBeGreaterThan(0);
    expect(isNonStandard(l1)).toBe(false);
    expect(isNonStandard(l2)).toBe(false);
  });
  it('設備正常且無更新理由時，L3 為「目前不建議更新設備」，不預設加入新冷氣、不可選擇', () => {
    let c = generatePlans(lin());
    const l3 = c.plans![2];
    expect(l3.availability).toBe('not_recommended');
    expect(l3.title).toContain('目前不建議更新設備');
    expect(l3.lines).toEqual([]);
    expect(c.plans!.some((p) => p.lines.some((l) => l.catalogId === 'HW-AC'))).toBe(false);
    expect(isSelectable(l3)).toBe(false);
    expect(planFees(l3)).toBeNull();
    expect(() => confirmSelection(c, 3, ALL_CHECKS, '林女士')).toThrow(/目前不建議/);
    // 即使硬改狀態也無法開始建置
    c = { ...c, status: 'confirmed', selection: { level: 3, scopeChecks: ALL_CHECKS, customerSign: 'x', confirmedAt: '', needsSpecialist: false } };
    expect(() => startBuild(c, '技師', '')).toThrow(FlowError);
  });
  it('使用年數只是「需要進一步檢視」的訊號，不單獨構成更新理由', () => {
    const l3 = generatePlans(linWithAC({ ageYears: 12, condition: 'normal' })).plans![2];
    expect(l3.availability).toBe('not_recommended');
    expect(l3.pendingChecks.join()).toContain('約 12 年');
    expect(l3.pendingChecks.join()).toContain('不單獨構成更新理由');
  });
  it('設備有異常時才提供 L3 設備更新，且須專員確認', () => {
    const l3 = generatePlans(linWithAC({ condition: 'abnormal' })).plans![2];
    expect(l3.availability).toBe('available');
    expect(l3.lines.some((l) => l.catalogId === 'HW-AC')).toBe(true);
    expect(l3.fitReasons.join()).toContain('實際更新需求');
    expect(isNonStandard(l3)).toBe(true);
    expect(planFees(l3)!.build).toBe(8000);
  });
  it('只有循環扇異常時，L3 只更新循環扇，不加入冷氣', () => {
    const c = lin();
    const inv = { ...c.inventory, devices: c.inventory.devices.map((d) => (d.category === '循環扇' ? { ...d, condition: 'abnormal' as const } : d)) };
    const l3 = generatePlans({ ...c, inventory: inv }).plans![2];
    expect(l3.availability).toBe('available');
    expect(l3.lines.some((l) => l.catalogId === 'HW-FAN')).toBe(true);
    expect(l3.lines.some((l) => l.catalogId === 'HW-AC')).toBe(false);
  });
  it('可選擇的方案都包含必要欄位（適用原因、限制、待確認條件、驗收目標）', () => {
    for (const p of generatePlans(linWithAC({ condition: 'abnormal' })).plans!) {
      expect(p.fitReasons.length).toBeGreaterThan(0);
      expect(p.adjustments.length).toBeGreaterThan(0);
      expect(p.outcomes.length).toBeGreaterThan(0);
      expect(p.limitations.length).toBeGreaterThan(0);
      expect(Array.isArray(p.pendingChecks)).toBe(true);
      expect(p.targets.some((t) => t.type === 'life')).toBe(true);
      expect(p.targets.some((t) => t.type === 'operation')).toBe(true);
    }
  });
  it('不可鑽孔時改建議隔熱膜', () => {
    const c0 = lin();
    const inv = { ...c0.inventory, environment: c0.inventory.environment.map((e) => (e.label.includes('鑽孔') ? { ...e, value: '租屋，不可鑽孔' } : e)) };
    const l2 = generatePlans({ ...c0, inventory: inv }).plans![1];
    expect(l2.lines.some((l) => l.catalogId === 'HW-FILM')).toBe(true);
    expect(l2.lines.some((l) => l.catalogId === 'HW-BLIND')).toBe(false);
  });
});

describe('修改需求後重新調整方案', () => {
  it('需求修改後方案標示為過期，且不可確認；重新產生後恢復', () => {
    let c = generatePlans(lin());
    expect(isPlansStale(c)).toBe(false);
    c = { ...c, needs: { ...c.needs, painPoints: c.needs.painPoints.filter((p) => p !== '午後西曬' && p !== '陽光刺眼') } };
    expect(isPlansStale(c)).toBe(true);
    expect(() => confirmSelection(c, 1, ALL_CHECKS, '林女士')).toThrow(/重新調整/);
    c = generatePlans(c);
    expect(isPlansStale(c)).toBe(false);
    expect(c.plans![1].lines.some((l) => l.catalogId === 'HW-BLIND')).toBe(false);
  });
  it('修改已選定的方案會讓確認與建置前紀錄失效', () => {
    let c = generatePlans(lin());
    c = withBaseline(confirmSelection(c, 2, ALL_CHECKS, '林女士'));
    expect(c.status).toBe('confirmed');
    const p2 = { ...c.plans![1], outcomes: ['調整後'] };
    c = updatePlan(c, p2);
    expect(c.selection).toBeNull();
    expect(c.baseline).toBeNull();
    expect(c.status).toBe('planning');
    c = startBuild(withBaseline(confirmSelection(c, 2, ALL_CHECKS, '林女士')), '技師', '');
    expect(() => updatePlan(c, p2)).toThrow(FlowError);
    expect(() => generatePlans(c)).toThrow(FlowError);
  });
});

describe('完整流程：L1 不購買新設備', () => {
  it('確認 → 建置前紀錄 → 建置 → 雙重驗收 → 結案 → 第 7／30 天回訪', () => {
    let c = generatePlans(lin());
    expect(() => confirmSelection(c, 1, {}, '林女士')).toThrow(/服務範圍/);
    c = confirmSelection(c, 1, ALL_CHECKS, '林女士');
    expect(c.status).toBe('confirmed');
    expect(() => startBuild(c, '技師', '')).toThrow(/建置前紀錄/);
    expect(() => saveBaseline(c, { ...defaultBaseline(c), customerAgreed: '' })).toThrow(/確認姓名/);
    c = withBaseline(c);
    expect(c.baseline!.painRecords).toContain('午後西曬');
    c = startBuild(c, '技師', '2026-12-20');
    expect(c.status).toBe('installing');
    expect(c.build.tasks.some((t) => t.text.includes('安裝'))).toBe(false); // 無硬體安裝
    expect(c.build.tasks.some((t) => t.text.includes('窗戶尺寸'))).toBe(true); // 一般待確認項目轉入
    expect(criticalStatus(c).all).toEqual([]); // L1 無關鍵條件
    c = doneAllTasks(c);
    c = submitAcceptance(c, acc(passAll(c)));
    c = completeCase(c);
    expect(c.status).toBe('completed');
    expect(c.completedAt).toBeTruthy();
    c = addFollowUp(c, fu({ checkpoint: 'D7' }));
    c = addFollowUp(c, fu({ checkpoint: 'D30', painPersists: 'partly', canOperate: 'independent' }));
    expect(c.status).toBe('following');
    expect(c.followUps.map((f) => f.checkpoint)).toEqual(['D7', 'D30']);
    expect(c.followUps[1]).toMatchObject({ stillUsing: 'yes', canOperate: 'independent', painPersists: 'partly', nextStep: 'none' });
  });
});

describe('非標準方案與關鍵條件（P1-03）', () => {
  it('L3（冷氣異常）須專員確認才能開始建置；冷氣安裝須電源與管線確認後才能執行', () => {
    let c = generatePlans(linWithAC({ condition: 'abnormal' }));
    c = confirmSelection(c, 3, ALL_CHECKS, '林女士');
    expect(c.status).toBe('specialist_review');
    expect(() => startBuild(c, '技師', '')).toThrow(/專員/);
    expect(() => approveSpecialist(c, '', '')).toThrow();
    c = approveSpecialist(c, '專員 D', '已評估');
    c = startBuild(withBaseline(c), '技師', '');
    const acTask = c.build.tasks.find((t) => t.text.includes('冷氣') && t.text.startsWith('安裝'))!;
    expect(acTask.criticalIds!.length).toBe(2);
    expect(() => setTaskState(c, acTask.id, 'done')).toThrow(/關鍵條件/);
    c = markAllTodoDone(c);
    expect(c.build.tasks.find((t) => t.id === acTask.id)!.state).toBe('todo');
    expect(completionBlockers(c).join()).toContain('關鍵條件');
    expect(() => confirmCritical(c, acTask.criticalIds![0], '', '', '')).toThrow(/姓名/);
    for (const id of acTask.criticalIds!) c = confirmCritical(c, id, '王電工', '合格電工', '');
    c = setTaskState(c, acTask.id, 'done');
    expect(c.build.tasks.find((t) => t.id === acTask.id)!.state).toBe('done');
  });
  it('加入自訂品項或手動標記，標準方案即轉為非標準，且自訂品項列為關鍵條件', () => {
    const c = generatePlans(lin());
    const p2 = c.plans![1];
    const custom = { ...p2, lines: [...p2.lines, { id: 'x', name: '訂製木作遮陽板', qty: 1, kind: 'hardware' as const, customPrice: 9000 }] };
    expect(isNonStandard(custom)).toBe(true);
    expect(isNonStandard({ ...p2, manualSpecialist: true })).toBe(true);
    const edited = updatePlan(c, custom);
    const confirmed = confirmSelection(edited, 2, ALL_CHECKS, '林女士');
    expect(confirmed.status).toBe('specialist_review');
    expect(criticalStatus(confirmed).all.some((k) => k.id === 'custom:x')).toBe(true);
  });
});

describe('盤點阻擋條件（顧問或技師標記）', () => {
  const acId = (c: ServiceCase) => c.inventory.devices.find((d) => d.category === '冷氣')!.id;
  it('顧問標記盤點項目為阻擋條件後，對應工作須經確認才能完成；一般待確認資訊不阻擋', () => {
    let c = generatePlans(lin());
    const id = acId(c);
    expect(() => markInventoryBlocking(c, id, '電源', '', '顧問 A')).toThrow(/阻擋原因/);
    c = markInventoryBlocking(c, id, '電源', '冷氣插座有焦痕', '示範顧問 A');
    expect(isPlansStale(c)).toBe(false); // 標記不會讓方案過期
    c = startBuild(withBaseline(confirmSelection(c, 1, ALL_CHECKS, '林女士')), '技師', '');
    expect(criticalStatus(c).all.map((k) => k.id)).toEqual([`inv:${id}`]);
    const locked = c.build.tasks.filter((t) => taskBlockers(c, t).length > 0);
    expect(locked.some((t) => t.inventoryId === id)).toBe(true); // 對應的盤點確認工作
    expect(locked.some((t) => t.text.startsWith('情境調整：冷氣'))).toBe(true); // 與該設備相關的調整
    expect(locked.some((t) => t.text.includes('窗戶尺寸'))).toBe(false); // 一般待確認資訊不阻擋
    c = markAllTodoDone(c);
    expect(c.build.tasks.filter((t) => t.state === 'todo').length).toBe(locked.length);
    expect(() => setTaskState(c, locked[0].id, 'done')).toThrow(/關鍵條件/);
    expect(completionBlockers(c).join()).toContain('關鍵條件');
    c = confirmCritical(c, `inv:${id}`, '王電工', '合格電工', '已更換插座');
    expect(c.build.tasks.every((t) => taskBlockers(c, t).length === 0)).toBe(true);
  });
  it('技師在建置中標記阻擋條件，會新增對應工作並阻擋結案', () => {
    let c = generatePlans(lin());
    c = markAllTodoDone(startBuild(withBaseline(confirmSelection(c, 1, ALL_CHECKS, '林女士')), '技師', ''));
    const envId = c.inventory.environment.find((e) => e.label.includes('插座'))!.id;
    c = markInventoryBlocking(c, envId, '安全', '延長線過載', '示範技師 B');
    const t = c.build.tasks.find((x) => x.inventoryId === envId)!;
    expect(t.text).toContain('處理阻擋條件');
    expect(taskBlockers(c, t).length).toBe(1);
    expect(completionBlockers(c).join()).toContain('關鍵條件');
  });
});

describe('P1-01 雙重驗收：未通過不能結案', () => {
  it('未通過 → 須選原因與後續處理；部分通過亦不可結案；重新驗收通過後才可完成', () => {
    let c = generatePlans(lin());
    c = startBuild(withBaseline(confirmSelection(c, 2, ALL_CHECKS, '林女士')), '技師', '');
    for (const k of criticalStatus(c).open) c = confirmCritical(c, k.id, '技師 B', '安裝技師', '');
    c = markAllTodoDone(c);
    const checks = passAll(c);
    checks[0] = { ...checks[0], result: 'fail' };
    expect(() => submitAcceptance(c, acc(checks))).toThrow(/未通過原因/);
    expect(() => submitAcceptance(c, acc(checks, { failReasons: ['設備或安裝問題'] }))).toThrow(/待調整/);
    c = submitAcceptance(c, acc(checks, { failReasons: ['設備或安裝問題'], followAction: 'adjust', followNote: '捲簾高度' }));
    expect(c.status).toBe('adjusting');
    expect(c.acceptance.at(-1)!.overall).toBe('fail');
    expect(c.acceptance.at(-1)!.failReasons).toEqual(['設備或安裝問題']);
    expect(() => completeCase(c)).toThrow(FlowError);

    const partial = passAll(c);
    partial[1] = { ...partial[1], result: 'partial' };
    c = submitAcceptance(c, acc(partial, { failReasons: ['顧客無法自主操作'], followAction: 'specialist' }));
    expect(c.acceptance.at(-1)!.overall).toBe('partial');
    expect(() => completeCase(c)).toThrow(FlowError);

    c = submitAcceptance(c, acc(passAll(c)));
    expect(completeCase(c).status).toBe('completed');
  });
  it('生活成果評估與自主操作程度為必填', () => {
    let c = generatePlans(lin());
    c = startBuild(withBaseline(confirmSelection(c, 1, ALL_CHECKS, '林女士')), '技師', '');
    expect(() => submitAcceptance(c, acc(passAll(c), { comfortAfter: '' }))).toThrow(/生活成果評估/);
    expect(() => submitAcceptance(c, acc(passAll(c), { autonomy: '' }))).toThrow(/自主操作/);
  });
  it('可使用大字操作卡視為自主操作；需要他人協助最多部分通過；自評沒有改善為未通過', () => {
    const checks: AcceptanceCheck[] = [{ targetId: 'a', result: 'pass', note: '' }];
    expect(acceptanceOverall({ checks, improvement: 'some', autonomy: 'with_aid' })).toBe('pass');
    expect(acceptanceOverall({ checks, improvement: 'clear', autonomy: 'needs_help' })).toBe('partial');
    expect(acceptanceOverall({ checks, improvement: 'clear', autonomy: 'cannot' })).toBe('fail');
    expect(acceptanceOverall({ checks, improvement: 'none', autonomy: 'independent' })).toBe('fail');
  });
  it('驗收通過但建置工作未完成也不可結案', () => {
    let c = generatePlans(lin());
    c = startBuild(withBaseline(confirmSelection(c, 1, ALL_CHECKS, '林女士')), '技師', '');
    c = submitAcceptance(c, acc(passAll(c)));
    expect(() => completeCase(c)).toThrow(/建置工作未完成/);
  });
});

describe('P0-03／P1-02 售後服務與結構化回訪', () => {
  it('售後條款不含免費到府或無限制調整承諾', () => {
    const all = [AFTERCARE_POLICY.text, ...AFTERCARE_POLICY.included, ...OUT_OF_SCOPE, ...SCOPE_CHECKS.map((s) => s.text)].join();
    expect(all).not.toMatch(/免費.*到府|到府微調|無限/);
    expect(AFTERCARE_POLICY.text).toMatch(/第 7 天.*第 30 天/);
    expect(AFTERCARE_POLICY.serviceGap).toContain('不另向顧客收費');
  });
  it('30 天內一次約定範圍遠端補救；用過後需另行報價；原服務未履行之補救不受限制', () => {
    let c = completeLevel(generatePlans(lin()), 1);
    expect(() => addFollowUp(c, fu({ nextStep: 'remedy' }))).toThrow(/補救類型/);
    c = addFollowUp(c, fu({ nextStep: 'remedy', remedyType: 'remote_included' }));
    expect(remoteRemedyStatus(c).remaining).toBe(0);
    expect(() => addFollowUp(c, fu({ checkpoint: 'D30', nextStep: 'remedy', remedyType: 'remote_included' }))).toThrow(/已使用/);
    c = addFollowUp(c, fu({ checkpoint: 'D30', nextStep: 'remedy', remedyType: 'service_gap' }));
    c = addFollowUp(c, fu({ checkpoint: 'other', nextStep: 'remedy', remedyType: 'quote' }));
    expect(c.followUps.map((f) => f.remedyType)).toEqual(['remote_included', 'service_gap', 'quote']);
  });
  it('超過 30 天不可使用約定遠端補救', () => {
    const c = completeLevel(generatePlans(lin()), 1);
    const later = new Date(Date.now() + 40 * 86400000).toISOString().slice(0, 10);
    expect(() => addFollowUp(c, fu({ at: later, checkpoint: 'other', nextStep: 'remedy', remedyType: 'remote_included' }))).toThrow(/30 天/);
  });
  it('建立情境更新須填寫新需求，並產生關聯的新案件', () => {
    const parent = buildSeedCases().find((c) => c.id === 'LC-2026-0002')!;
    expect(() => addFollowUp(parent, fu({ checkpoint: 'D30', nextStep: 'update' }))).toThrow(/新需求/);
    const next = addFollowUp(parent, fu({ checkpoint: 'D30', nextStep: 'update', newNeeds: '冬天傍晚偏暗' }));
    const child = createUpdateCase(next, 'LC-2026-0009', '冬天傍晚偏暗');
    expect(child.parentId).toBe(parent.id);
    expect(child.status).toBe('diagnosis');
    expect(child.needs.goalNote).toContain('冬天傍晚偏暗');
  });
});

describe('本地保存', () => {
  function memory(): KV & { data: Record<string, string> } {
    const data: Record<string, string> = {};
    return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v), removeItem: (k) => void delete data[k] };
  }
  it('儲存後可完整讀回（模擬重新整理），含回訪結構化欄位', () => {
    const kv = memory();
    const cases = buildSeedCases();
    cases[0] = generatePlans(cases[0]);
    saveCases(kv, cases);
    const loaded = loadCases(kv);
    expect(loaded).toEqual(cases);
    expect(loaded.find((c) => c.id === 'LC-2026-0002')!.followUps[0].checkpoint).toBe('D7');
  });
  it('偵測到舊版（v1）資料時提醒；關閉提醒後不再顯示', () => {
    const kv = memory();
    expect(hasLegacyData(kv)).toBe(false);
    kv.setItem('jiujujia-workbench/v1', '{}');
    expect(hasLegacyData(kv)).toBe(true);
    kv.setItem('jiujujia-workbench/legacy-notice-dismissed', '1');
    expect(hasLegacyData(kv)).toBe(false);
  });
  it('資料毀損或舊版資料時回到示範資料', () => {
    const kv = memory();
    kv.setItem(STORAGE_KEY, '{bad json');
    expect(loadCases(kv).map((c) => c.id)).toContain('LC-2026-0001');
    kv.setItem(STORAGE_KEY, JSON.stringify({ version: 1, cases: [] }));
    expect(loadCases(kv).length).toBe(3);
  });
});
