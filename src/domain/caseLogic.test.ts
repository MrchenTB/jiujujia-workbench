import {
  FlowError,
  SCOPE_CHECKS,
  addFollowUp,
  approveSpecialist,
  completeCase,
  completionBlockers,
  confirmSelection,
  createUpdateCase,
  generatePlans,
  hasNewHardware,
  isNonStandard,
  isPlansStale,
  needsMissing,
  planTotals,
  saveNeeds,
  startBuild,
  submitAcceptance,
  updatePlan,
  createCase,
  saveInventory,
} from './caseLogic';
import { buildSeedCases, linInventory, linNeeds } from '../data/seed';
import { loadCases, saveCases, STORAGE_KEY, type KV } from '../state/store';
import { CATALOG } from '../data/pricing';
import type { AcceptanceCheck, ServiceCase } from './types';

const ALL_CHECKS = Object.fromEntries(SCOPE_CHECKS.map((s) => [s.key, true]));

function lin(): ServiceCase {
  return buildSeedCases().find((c) => c.id === 'LC-2026-0001')!;
}

function passAll(c: ServiceCase): AcceptanceCheck[] {
  const plan = c.plans!.find((p) => p.level === c.selection!.level)!;
  return plan.targets.map((t) => ({ targetId: t.id, result: 'pass' as const, note: '' }));
}

function doneAllTasks(c: ServiceCase): ServiceCase {
  return { ...c, build: { ...c.build, tasks: c.build.tasks.map((t) => ({ ...t, state: 'done' as const })) } };
}

describe('示範資料', () => {
  it('林女士示範案件已完成需求與盤點，處於方案規劃', () => {
    const c = lin();
    expect(c.status).toBe('planning');
    expect(c.isDemo).toBe(true);
    expect(needsMissing(c.needs)).toEqual([]);
    expect(c.plans).toBeNull();
  });
  it('王先生示範案件已完成並進入追蹤', () => {
    const w = buildSeedCases().find((c) => c.id === 'LC-2026-0002')!;
    expect(w.status).toBe('following');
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

describe('F04 規則式方案', () => {
  it('產生三個層級；Level 1 不需購買硬體', () => {
    const c = generatePlans(lin());
    expect(c.plans!.map((p) => p.level)).toEqual([1, 2, 3]);
    const [l1, l2, l3] = c.plans!;
    expect(hasNewHardware(l1)).toBe(false);
    expect(planTotals(l1).hardware).toBe(0);
    expect(l2.lines.some((l) => l.catalogId === 'HW-BLIND')).toBe(true);
    expect(l2.lines.some((l) => l.catalogId === 'HW-LAMP')).toBe(true);
    expect(l3.lines.some((l) => l.catalogId === 'HW-AC')).toBe(true);
    expect(isNonStandard(l1)).toBe(false);
    expect(isNonStandard(l2)).toBe(false);
    expect(isNonStandard(l3)).toBe(true); // 冷氣更新需專員評估
  });
  it('既有冷氣正常時，Level 3 誠實說明目前沒有更新必要', () => {
    const l3 = generatePlans(lin()).plans![2];
    expect(l3.limitations.join()).toContain('目前沒有更新必要');
  });
  it('每個方案都包含必要欄位', () => {
    for (const p of generatePlans(lin()).plans!) {
      expect(p.adjustments.length).toBeGreaterThan(0);
      expect(p.lines.length).toBeGreaterThan(0);
      expect(p.outcomes.length).toBeGreaterThan(0);
      expect(p.limitations.length).toBeGreaterThan(0);
      expect(p.targets.some((t) => t.type === 'life')).toBe(true);
      expect(p.targets.some((t) => t.type === 'operation')).toBe(true);
    }
  });
  it('價格只從集中管理的模擬價目表計算', () => {
    const l2 = generatePlans(lin()).plans![1];
    const expected = l2.lines.reduce((s, l) => s + CATALOG.find((c) => c.id === l.catalogId)!.price * l.qty, 0);
    expect(planTotals(l2).total).toBe(expected);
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
  it('修改已選定的方案會讓確認失效', () => {
    let c = generatePlans(lin());
    c = confirmSelection(c, 2, ALL_CHECKS, '林女士');
    expect(c.status).toBe('confirmed');
    const p2 = { ...c.plans![1], outcomes: ['調整後'] };
    c = updatePlan(c, p2);
    expect(c.selection).toBeNull();
    expect(c.status).toBe('planning');
    // 開始建置後不可再修改
    c = startBuild(confirmSelection(c, 2, ALL_CHECKS, '林女士'), '技師', '');
    expect(() => updatePlan(c, p2)).toThrow(FlowError);
    expect(() => generatePlans(c)).toThrow(FlowError);
  });
});

describe('F06/F07 完整流程：不購買新設備（Level 1）', () => {
  it('可從確認一路完成到結案', () => {
    let c = generatePlans(lin());
    expect(() => confirmSelection(c, 1, {}, '林女士')).toThrow(/服務範圍/);
    c = confirmSelection(c, 1, ALL_CHECKS, '林女士');
    expect(c.status).toBe('confirmed');
    c = startBuild(c, '技師', '2026-12-20');
    expect(c.status).toBe('installing');
    expect(c.build.tasks.length).toBeGreaterThan(3);
    expect(c.build.tasks.some((t) => t.text.includes('安裝'))).toBe(false); // 無硬體安裝
    expect(c.build.tasks.some((t) => t.text.includes('窗戶尺寸'))).toBe(true); // 待確認項目轉入
    c = doneAllTasks(c);
    c = submitAcceptance(c, { inspector: '技師', customerComment: '', checks: passAll(c), followAction: 'none', followNote: '' });
    c = completeCase(c);
    expect(c.status).toBe('completed');
    c = addFollowUp(c, { at: '2026-12-30', method: '電話', summary: 'ok', newNeeds: '', action: 'none' });
    expect(c.status).toBe('following');
  });
});

describe('非標準方案須人工確認', () => {
  it('Level 3（冷氣更新）須專員確認才能開始建置', () => {
    let c = generatePlans(lin());
    c = confirmSelection(c, 3, ALL_CHECKS, '林女士');
    expect(c.status).toBe('specialist_review');
    expect(() => startBuild(c, '技師', '')).toThrow(/專員/);
    expect(() => approveSpecialist(c, '', '')).toThrow();
    c = approveSpecialist(c, '專員 D', '已評估');
    expect(c.status).toBe('confirmed');
    expect(() => startBuild(c, '技師', '')).not.toThrow();
  });
  it('加入自訂品項或手動標記，標準方案即轉為非標準', () => {
    const c = generatePlans(lin());
    const p2 = c.plans![1];
    expect(isNonStandard({ ...p2, lines: [...p2.lines, { id: 'x', name: '訂製木作遮陽板', qty: 1, kind: 'hardware', customPrice: 9000 }] })).toBe(true);
    expect(isNonStandard({ ...p2, manualSpecialist: true })).toBe(true);
    const edited = updatePlan(c, { ...p2, manualSpecialist: true, specialistReason: '需移動插座' });
    const confirmed = confirmSelection(edited, 2, ALL_CHECKS, '林女士');
    expect(confirmed.status).toBe('specialist_review');
  });
});

describe('驗收未通過時不能標示為完成', () => {
  it('未通過 → 待調整；不可完成；重新驗收通過後才可完成', () => {
    let c = generatePlans(lin());
    c = confirmSelection(c, 2, ALL_CHECKS, '林女士');
    c = doneAllTasks(startBuild(c, '技師', ''));
    const checks = passAll(c);
    checks[0] = { ...checks[0], result: 'fail' };
    expect(() => submitAcceptance(c, { inspector: 't', customerComment: '', checks, followAction: 'none', followNote: '' })).toThrow(/待調整/);
    c = submitAcceptance(c, { inspector: 't', customerComment: '', checks, followAction: 'adjust', followNote: '捲簾高度' });
    expect(c.status).toBe('adjusting');
    expect(c.acceptance.at(-1)!.overall).toBe('fail');
    expect(completionBlockers(c).length).toBeGreaterThan(0);
    expect(() => completeCase(c)).toThrow(FlowError);

    const partial = passAll(c);
    partial[1] = { ...partial[1], result: 'partial' };
    c = submitAcceptance(c, { inspector: 't', customerComment: '', checks: partial, followAction: 'specialist', followNote: '' });
    expect(c.acceptance.at(-1)!.overall).toBe('partial');
    expect(() => completeCase(c)).toThrow(FlowError);

    c = submitAcceptance(c, { inspector: 't', customerComment: '', checks: passAll(c), followAction: 'none', followNote: '' });
    expect(completeCase(c).status).toBe('completed');
  });
  it('驗收通過但建置工作未完成也不可結案', () => {
    let c = generatePlans(lin());
    c = startBuild(confirmSelection(c, 1, ALL_CHECKS, '林女士'), '技師', '');
    c = submitAcceptance(c, { inspector: 't', customerComment: '', checks: passAll(c), followAction: 'none', followNote: '' });
    expect(() => completeCase(c)).toThrow(/建置工作未完成/);
  });
});

describe('F08 情境更新', () => {
  it('由回訪新需求建立關聯的新案件', () => {
    const parent = buildSeedCases().find((c) => c.id === 'LC-2026-0002')!;
    const child = createUpdateCase(parent, 'LC-2026-0009', '冬天傍晚偏暗');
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
  it('儲存後可完整讀回（模擬重新整理）', () => {
    const kv = memory();
    const cases = buildSeedCases();
    cases[0] = generatePlans(cases[0]);
    saveCases(kv, cases);
    const loaded = loadCases(kv);
    expect(loaded).toEqual(cases);
  });
  it('資料毀損時回到示範資料', () => {
    const kv = memory();
    kv.setItem(STORAGE_KEY, '{bad json');
    expect(loadCases(kv).map((c) => c.id)).toContain('LC-2026-0001');
  });
});
