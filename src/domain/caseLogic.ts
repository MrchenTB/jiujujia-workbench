// ──────────────────────────────────────────────
// 案件流程規則：狀態轉換、檢核與防呆
// 所有狀態異動都經過這裡，確保 UI 以外也能保證流程正確（並可單元測試）。
// ──────────────────────────────────────────────
import type {
  AcceptanceCheck,
  AcceptanceRound,
  Baseline,
  BlockingCategory,
  BuildTask,
  Device,
  CheckResult,
  CriticalCondition,
  Customer,
  FollowUp,
  Level,
  Needs,
  Plan,
  ServiceCase,
  Inventory,
  TaskState,
} from './types';
import { basisSignature, recommendPlans } from './recommend';
import { AFTERCARE_POLICY, SERVICE_FEES, feeBreakdown, getCatalogItem } from '../data/pricing';

export class FlowError extends Error {}

let seq = 0;
export function uid(prefix = 'id'): string {
  seq = (seq + 1) % 100000;
  return `${prefix}-${Date.now().toString(36)}${seq.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export const nowISO = () => new Date().toISOString();

function touch(c: ServiceCase, text?: string): ServiceCase {
  const at = nowISO();
  return { ...c, updatedAt: at, history: text ? [...c.history, { at, text }] : c.history };
}

// ── 建立案件 ──────────────────────────────
export function emptyNeeds(): Needs {
  return {
    goals: [],
    goalNote: '',
    spaces: [],
    painPoints: [],
    painNote: '',
    currentSolutions: [],
    solutionNote: '',
    operationPrefs: [],
    habits: '',
    budget: 'undecided',
    budgetNote: '',
  };
}

export function defaultInventory(): Inventory {
  return {
    devices: [],
    environment: [
      { id: uid('env'), label: '主要空間窗戶朝向', value: '', verify: 'pending', note: '' },
      { id: uid('env'), label: '窗戶尺寸', value: '', verify: 'pending', note: '' },
      { id: uid('env'), label: '牆面是否可鑽孔', value: '', verify: 'pending', note: '' },
      { id: uid('env'), label: '閱讀區附近插座', value: '', verify: 'pending', note: '' },
    ],
  };
}

export function createCase(params: {
  id: string;
  customer: Customer;
  consultant: string;
  store: string;
  isDemo?: boolean;
  parentId?: string;
}): ServiceCase {
  const at = nowISO();
  return {
    id: params.id,
    createdAt: at,
    updatedAt: at,
    isDemo: !!params.isDemo,
    parentId: params.parentId,
    consultant: params.consultant,
    store: params.store,
    status: 'diagnosis',
    customer: params.customer,
    needs: emptyNeeds(),
    inventory: defaultInventory(),
    plans: null,
    plansBasis: '',
    selection: null,
    baseline: null,
    build: { technician: '', scheduledDate: '', tasks: [], logs: [], criticalConfirmations: [] },
    acceptance: [],
    followUps: [],
    history: [{ at, text: '建立案件' }],
  };
}

export function nextCaseId(existing: { id: string }[]): string {
  const year = new Date().getFullYear();
  const nums = existing
    .map((c) => Number(c.id.split('-').pop()))
    .filter((n) => Number.isFinite(n));
  const n = (nums.length ? Math.max(...nums) : 0) + 1;
  return `LC-${year}-${String(n).padStart(4, '0')}`;
}

// ── F02 需求診斷 ──────────────────────────
export interface Missing {
  key: string;
  label: string;
}

export function needsMissing(n: Needs): Missing[] {
  const m: Missing[] = [];
  if (n.goals.length === 0) m.push({ key: 'goals', label: '生活目標' });
  if (n.spaces.length === 0 || n.spaces.some((s) => s.timeSlots.length === 0))
    m.push({ key: 'spaces', label: '主要空間與使用時段' });
  if (n.painPoints.length === 0 && !n.painNote.trim()) m.push({ key: 'pain', label: '目前生活困擾' });
  if (n.currentSolutions.length === 0 && !n.solutionNote.trim()) m.push({ key: 'solutions', label: '既有解決方式' });
  if (n.operationPrefs.length === 0) m.push({ key: 'ops', label: '操作偏好' });
  return m;
}

const BEFORE_CONFIRM = ['diagnosis', 'inventory', 'planning', 'specialist_review'] as const;
const isBeforeConfirm = (c: ServiceCase) => (BEFORE_CONFIRM as readonly string[]).includes(c.status);
/** 尚未開始建置前，皆可修改需求、盤點與方案（已確認者需重新確認） */
export const canReplan = (c: ServiceCase) => isBeforeConfirm(c) || c.status === 'confirmed';

export function saveNeeds(c: ServiceCase, needs: Needs): ServiceCase {
  let next: ServiceCase = { ...c, needs };
  if (c.status === 'diagnosis' && needsMissing(needs).length === 0) {
    next = { ...next, status: 'inventory' };
    return touch(next, '完成生活需求診斷，進入居家盤點');
  }
  return touch(next);
}

// ── F03 盤點 ──────────────────────────────
export function inventoryStats(inv: Inventory) {
  const all = [...inv.devices, ...inv.environment];
  return {
    confirmed: all.filter((x) => x.verify === 'confirmed').length,
    pending: all.filter((x) => x.verify === 'pending').length,
    specialist: all.filter((x) => x.verify === 'specialist').length,
    total: all.length,
  };
}

export function saveInventory(c: ServiceCase, inventory: Inventory): ServiceCase {
  let next: ServiceCase = { ...c, inventory };
  if (c.status === 'inventory' && inventory.devices.length > 0) {
    next = { ...next, status: 'planning' };
    return touch(next, '完成居家設備與環境盤點，進入方案規劃');
  }
  return touch(next);
}

// ── F04 方案 ──────────────────────────────
export function generatePlans(c: ServiceCase): ServiceCase {
  if (needsMissing(c.needs).length > 0) throw new FlowError('生活需求尚未填寫完整，無法產生方案');
  const plans = recommendPlans(c.needs, c.inventory);
  const regenerated = !!c.plans;
  let next: ServiceCase = {
    ...c,
    plans,
    plansBasis: basisSignature(c.needs, c.inventory),
  };
  // 重新產生方案時，先前未進入建置的確認需重新確認
  if (!canReplan(c)) throw new FlowError('案件已進入建置，無法重新產生方案');
  if (regenerated) next = { ...next, selection: null, baseline: null };
  next.status = 'planning';
  return touch(next, regenerated ? '依最新需求與盤點重新產生三層級方案' : '產生三層級改善方案（規則式示範推薦）');
}

export function isPlansStale(c: ServiceCase): boolean {
  if (!c.plans) return false;
  return c.plansBasis !== basisSignature(c.needs, c.inventory);
}

export function updatePlan(c: ServiceCase, plan: Plan): ServiceCase {
  if (!c.plans) throw new FlowError('尚未產生方案');
  if (!canReplan(c)) throw new FlowError('案件已進入建置，無法直接修改方案');
  const plans = c.plans.map((p) => (p.level === plan.level ? { ...plan, edited: true } : p));
  let next: ServiceCase = { ...c, plans };
  // 若修改的是已選定的方案，須重新確認
  if (c.selection && c.selection.level === plan.level) {
    next = { ...next, selection: null, baseline: null, status: 'planning' };
    return touch(next, `顧問修改 Level ${plan.level} 方案，原確認已失效，需重新確認`);
  }
  return touch(next, `顧問修改 Level ${plan.level} 方案`);
}

export function linePrice(l: Plan['lines'][number]): number {
  const item = getCatalogItem(l.catalogId);
  const unit = item ? item.price : l.customPrice ?? 0;
  return unit * l.qty;
}

/** 方案中的硬體費與標準安裝費（情境建置服務費另計，見 planFees） */
export function planTotals(p: Plan) {
  const hardware = p.lines.filter((l) => l.kind === 'hardware').reduce((s, l) => s + linePrice(l), 0);
  const install = p.lines.filter((l) => l.kind === 'install').reduce((s, l) => s + linePrice(l), 0);
  return { hardware, install, goods: hardware + install };
}

/** 方案是否可供顧客選擇（「目前不建議」的方案不可選擇、不可進入建置） */
export const isSelectable = (p: Plan) => p.availability === 'available';

/** 方案完整費用：診斷費＋建置服務費−折抵＋硬體費＋標準安裝費（目前不建議的方案回傳 null） */
export function planFees(p: Plan) {
  if (!isSelectable(p)) return null;
  const t = planTotals(p);
  return feeBreakdown(p.level, t.hardware, t.install);
}

export function hasNewHardware(p: Plan): boolean {
  return p.lines.some((l) => l.kind === 'hardware' && l.qty > 0);
}

/** 判斷方案是否為「非標準方案」並列出原因 */
export function specialistReasons(p: Plan): string[] {
  const reasons: string[] = [];
  for (const l of p.lines) {
    if (!l.catalogId) reasons.push(`自訂品項「${l.name}」不在標準價目表內`);
    else {
      const item = getCatalogItem(l.catalogId);
      if (item?.requiresSpecialist) reasons.push(item.specialistReason ?? `${item.name} 需專員評估`);
    }
  }
  if (p.manualSpecialist) reasons.push(p.specialistReason.trim() || '顧問標記需專員確認');
  return Array.from(new Set(reasons));
}

export const isNonStandard = (p: Plan) => specialistReasons(p).length > 0;

// ── F06 方案確認 ──────────────────────────
export const SCOPE_CHECKS: { key: string; text: string }[] = [
  { key: 'scope', text: '已向顧客說明本方案的服務內容，以及「不包含」的項目' },
  {
    key: 'price',
    text: `顧客了解收費方式：生活診斷與規劃費 NT$ ${SERVICE_FEES.diagnosis.toLocaleString('en-US')}、確認方案後另收情境建置服務費（診斷費最多折抵 NT$ ${SERVICE_FEES.diagnosisCreditCap.toLocaleString('en-US')}），硬體與標準安裝費另列；以上金額皆含稅，為測試價格，非正式報價`,
  },
  {
    key: 'compat',
    text: '顧客了解設備相容性與環境條件需到府確認，不保證所有設備都能互相連動；涉及電源、管線或施工的工作，須經相關專業人員確認後才會執行',
  },
  { key: 'aftercare', text: `顧客了解售後服務範圍：${AFTERCARE_POLICY.text}` },
  { key: 'operation', text: '操作方式依顧客偏好安排，不需要下載新的手機 App' },
];

export const OUT_OF_SCOPE = [
  '醫療照護、健康監測或身體狀況評估',
  '方案未列出的其他設備購買與安裝',
  '牆面結構、水電管線改裝（如有需要，另由專員評估報價）',
  '額外到府、新增情境或顧客改變原需求（另行評估與報價）',
  '後續情境更新（依需求另行報價）',
];

export function confirmSelection(
  c: ServiceCase,
  level: Level,
  scopeChecks: Record<string, boolean>,
  customerSign: string,
): ServiceCase {
  if (!c.plans) throw new FlowError('尚未產生方案');
  if (!isBeforeConfirm(c)) throw new FlowError('案件已進入建置，無法重新確認方案');
  if (isPlansStale(c)) throw new FlowError('需求或盤點已修改，請先重新調整方案再確認');
  if (SCOPE_CHECKS.some((s) => !scopeChecks[s.key])) throw new FlowError('請先完成所有服務範圍確認項目');
  if (!customerSign.trim()) throw new FlowError('請輸入顧客確認姓名');
  const plan = c.plans.find((p) => p.level === level)!;
  if (!isSelectable(plan)) throw new FlowError(`Level ${level} 目前不建議，不可選擇或進入建置`);
  const needsSpecialist = isNonStandard(plan);
  const next: ServiceCase = {
    ...c,
    selection: { level, scopeChecks, customerSign: customerSign.trim(), confirmedAt: nowISO(), needsSpecialist },
    status: needsSpecialist ? 'specialist_review' : 'confirmed',
  };
  return touch(
    next,
    needsSpecialist
      ? `顧客選擇 Level ${level} 方案（非標準方案，送專員確認）`
      : `顧客確認 Level ${level} 方案${hasNewHardware(plan) ? '' : '（不增購新設備）'}`,
  );
}

/** 顧客改變心意：撤回已確認的方案（尚未開始建置前） */
export function reopenSelection(c: ServiceCase): ServiceCase {
  if (!canReplan(c) || !c.selection) throw new FlowError('目前無法變更方案');
  return touch({ ...c, selection: null, baseline: null, status: 'planning' }, '撤回原確認，重新與顧客討論方案');
}

export function approveSpecialist(c: ServiceCase, approver: string, note: string): ServiceCase {
  if (c.status !== 'specialist_review' || !c.selection) throw new FlowError('此案件目前不需專員確認');
  if (!approver.trim()) throw new FlowError('請輸入專員姓名');
  const next: ServiceCase = {
    ...c,
    status: 'confirmed',
    selection: { ...c.selection, specialistApproval: { approver: approver.trim(), note: note.trim(), at: nowISO() } },
  };
  return touch(next, `專員 ${approver.trim()} 確認非標準方案，可安排建置`);
}

export function rejectSpecialist(c: ServiceCase, approver: string, note: string): ServiceCase {
  if (c.status !== 'specialist_review') throw new FlowError('此案件目前不需專員確認');
  const next: ServiceCase = { ...c, status: 'planning', selection: null, baseline: null };
  return touch(next, `專員 ${approver.trim() || ''} 退回方案：${note.trim() || '需調整'}，請顧問與顧客重新規劃`);
}

export function selectedPlan(c: ServiceCase): Plan | undefined {
  if (!c.selection || !c.plans) return undefined;
  return c.plans.find((p) => p.level === c.selection!.level);
}

// ── P1-03 關鍵條件（會阻擋對應工作）──────────
/**
 * 依方案品項判定「關鍵條件」：涉及設備相容性、電源、管線、施工等必要現場條件，
 * 須先經相關專業人員確認，才可執行對應工作。
 * ※ 規則式判定，僅為展示原型，不具真實相容性診斷能力。
 */
export function criticalConditionsFor(plan: Plan): CriticalCondition[] {
  const out: CriticalCondition[] = [];
  for (const l of plan.lines) {
    if (!l.catalogId) {
      out.push({
        id: `custom:${l.id}`,
        category: '施工／相容性',
        text: `自訂品項「${l.name}」的相容性、電源與施工條件`,
        source: l.name,
        confirmer: '專員',
      });
      continue;
    }
    const item = getCatalogItem(l.catalogId);
    (item?.critical ?? []).forEach((k, i) =>
      out.push({ id: `${l.catalogId}:${i}`, category: k.category, text: k.text, source: item!.name, confirmer: k.confirmer }),
    );
  }
  return out;
}

/** 各類阻擋條件建議的確認人員 */
export const BLOCKING_CONFIRMER: Record<BlockingCategory, string> = {
  安全: '專員',
  設備相容性: '專員／安裝技師',
  電源: '合格電工',
  管線: '專員',
  施工: '安裝技師',
};

/** 盤點中被顧問或技師標記為阻擋條件的項目（未標記的一般待確認資訊不阻擋） */
export function inventoryBlockingConditions(inv: Inventory): CriticalCondition[] {
  const items = [
    ...inv.devices.map((d) => ({ id: d.id, name: d.name || d.category, blocking: d.blocking })),
    ...inv.environment.map((e) => ({ id: e.id, name: e.label, blocking: e.blocking })),
  ];
  return items
    .filter((x) => x.blocking)
    .map((x) => ({
      id: `inv:${x.id}`,
      category: x.blocking!.category,
      text: `${x.name}：${x.blocking!.reason || '關鍵問題（原因待補充）'}`,
      source: `居家盤點（${x.blocking!.markedBy} 標記）`,
      confirmer: BLOCKING_CONFIRMER[x.blocking!.category],
    }));
}

/** 設備類別對應的工作關鍵字：阻擋條件會一併鎖定與該設備相關的安裝與調整工作 */
const DEVICE_TASK_KEYWORDS: Record<Device['category'], string[]> = {
  冷氣: ['冷氣'],
  循環扇: ['循環扇', '風扇'],
  照明: ['燈'],
  窗簾遮陽: ['窗簾', '捲簾', '遮陽', '隔熱膜'],
  除濕機: ['除濕'],
  其他: [],
};

function inventoryConditionCoversTask(c: ServiceCase, conditionId: string, task: BuildTask): boolean {
  const invId = conditionId.slice('inv:'.length);
  if (task.inventoryId === invId) return true;
  const dev = c.inventory.devices.find((d) => d.id === invId);
  if (!dev || task.inventoryId) return false;
  if (!/^(安裝|施工|情境調整)/.test(task.text)) return false;
  return DEVICE_TASK_KEYWORDS[dev.category].some((k) => task.text.includes(k));
}

/** 顧問或技師將盤點項目標記為阻擋條件（建置中標記時，若無對應工作會自動新增） */
export function markInventoryBlocking(c: ServiceCase, itemId: string, category: BlockingCategory, reason: string, markedBy: string): ServiceCase {
  if (c.status === 'completed' || c.status === 'following') throw new FlowError('案件已完成，無法再標記阻擋條件');
  if (!reason.trim() || !markedBy.trim()) throw new FlowError('請填寫阻擋原因與標記人員');
  const dev = c.inventory.devices.find((d) => d.id === itemId);
  const env = c.inventory.environment.find((e) => e.id === itemId);
  if (!dev && !env) throw new FlowError('找不到盤點項目');
  const flag = { category, reason: reason.trim(), markedBy: markedBy.trim(), at: nowISO() };
  const inventory: Inventory = {
    devices: c.inventory.devices.map((d) => (d.id === itemId ? { ...d, blocking: flag } : d)),
    environment: c.inventory.environment.map((e) => (e.id === itemId ? { ...e, blocking: flag } : e)),
  };
  const name = dev ? dev.name || dev.category : env!.label;
  let build = c.build;
  if ((c.status === 'installing' || c.status === 'adjusting') && !build.tasks.some((t) => t.inventoryId === itemId)) {
    build = { ...build, tasks: [...build.tasks, { id: uid('task'), text: `處理阻擋條件：${name}`, state: 'todo', note: '', inventoryId: itemId }] };
  }
  return touch({ ...c, inventory, build }, `${markedBy.trim()} 將「${name}」標記為阻擋條件（${category}）：${reason.trim()}`);
}

export function criticalStatus(c: ServiceCase) {
  const plan = selectedPlan(c);
  const all = [...(plan ? criticalConditionsFor(plan) : []), ...inventoryBlockingConditions(c.inventory)];
  const confirmedIds = new Set(c.build.criticalConfirmations.map((x) => x.conditionId));
  return { all, open: all.filter((k) => !confirmedIds.has(k.id)), confirmedIds };
}

export function confirmCritical(c: ServiceCase, conditionId: string, confirmer: string, role: string, note: string): ServiceCase {
  if (!['confirmed', 'installing', 'adjusting'].includes(c.status)) throw new FlowError('案件不在可確認關鍵條件的階段');
  const k = criticalStatus(c).all.find((x) => x.id === conditionId);
  if (!k) throw new FlowError('找不到此關鍵條件');
  if (!confirmer.trim() || !role.trim()) throw new FlowError('請輸入確認人員姓名與專業身分');
  const rest = c.build.criticalConfirmations.filter((x) => x.conditionId !== conditionId);
  const next: ServiceCase = {
    ...c,
    build: {
      ...c.build,
      criticalConfirmations: [...rest, { conditionId, confirmer: confirmer.trim(), role: role.trim(), note: note.trim(), at: nowISO() }],
    },
  };
  return touch(next, `${role.trim()} ${confirmer.trim()} 確認關鍵條件：${k.text}`);
}

// ── P1-01 建置前紀錄 ─────────────────────────
export function defaultBaseline(c: ServiceCase): Baseline {
  const n = c.needs;
  return {
    painRecords: [...n.painPoints, ...(n.painNote.trim() ? [n.painNote.trim()] : [])],
    situation: [n.solutionNote, n.habits].filter((x) => x.trim()).join('；'),
    comfortBefore: 2,
    agreedGoals: [...n.goals],
    customerAgreed: '',
    consultantAgreed: c.consultant,
    at: '',
  };
}

export function saveBaseline(c: ServiceCase, b: Baseline): ServiceCase {
  if (c.status !== 'confirmed') throw new FlowError('方案確認後、開始建置前才能記錄建置前現況');
  if (b.painRecords.length === 0) throw new FlowError('請記錄建置前的生活困擾');
  if (b.agreedGoals.length === 0) throw new FlowError('請記錄與顧客共同確認的生活改善目標');
  if (!b.customerAgreed.trim() || !b.consultantAgreed.trim()) throw new FlowError('請輸入顧客與顧問確認姓名');
  return touch({ ...c, baseline: { ...b, at: nowISO() } }, '記錄建置前生活困擾與現況，顧客與顧問共同確認改善目標');
}

// ── F07 建置與驗收 ────────────────────────
export function buildTasksFor(c: ServiceCase, plan: Plan): BuildTask[] {
  const t = (text: string, criticalIds?: string[]): BuildTask => ({ id: uid('task'), text, state: 'todo', note: '', ...(criticalIds?.length ? { criticalIds } : {}) });
  const tasks: BuildTask[] = [t('出發前閱讀交接單：顧客偏好、操作習慣、待確認事項與關鍵條件')];
  const inv = (task: BuildTask, inventoryId: string): BuildTask => ({ ...task, inventoryId });
  for (const d of c.inventory.devices)
    if (d.verify !== 'confirmed' || d.blocking) tasks.push(inv(t(`現場確認設備：${d.name}（${d.location}）`), d.id));
  for (const e of c.inventory.environment)
    if (e.verify !== 'confirmed' || e.blocking) tasks.push(inv(t(`現場確認環境：${e.label}${e.value ? `（門市紀錄：${e.value}）` : ''}`), e.id));
  const crit = criticalConditionsFor(plan);
  const critOf = (l: Plan['lines'][number]) =>
    crit.filter((k) => (l.catalogId ? k.id.startsWith(l.catalogId + ':') : k.id === `custom:${l.id}`)).map((k) => k.id);
  for (const l of plan.lines.filter((x) => x.kind === 'hardware')) tasks.push(t(`安裝／設置：${l.name} × ${l.qty}`, critOf(l)));
  for (const l of plan.lines.filter((x) => x.kind === 'install' && !x.catalogId)) tasks.push(t(`施工：${l.name} × ${l.qty}`, critOf(l)));
  for (const a of plan.adjustments) tasks.push(t(`情境調整：${a}`));
  tasks.push(t('依驗收目標完成自主操作教學，並交付大字操作卡'));
  return tasks;
}

export function startBuild(c: ServiceCase, technician: string, scheduledDate: string): ServiceCase {
  if (c.status !== 'confirmed') {
    if (c.status === 'specialist_review') throw new FlowError('非標準方案尚未經專員確認，不可開始建置');
    throw new FlowError('案件尚未確認方案，不可開始建置');
  }
  if (isPlansStale(c)) throw new FlowError('需求或盤點在確認後有修改，請先重新調整方案並與顧客確認');
  const plan = selectedPlan(c)!;
  if (!isSelectable(plan)) throw new FlowError('此方案目前不建議，不可進入建置');
  if (!c.baseline) throw new FlowError('請先完成建置前紀錄（生活困擾、現況與共同確認的改善目標）');
  if (!technician.trim()) throw new FlowError('請輸入負責技師');
  const next: ServiceCase = {
    ...c,
    status: 'installing',
    build: { ...c.build, technician: technician.trim(), scheduledDate, startedAt: nowISO(), tasks: buildTasksFor(c, plan) },
  };
  return touch(next, `技師 ${technician.trim()} 開始情境建置`);
}

/** 工作被哪些未確認的關鍵條件阻擋 */
export function taskBlockers(c: ServiceCase, task: BuildTask): CriticalCondition[] {
  const { open } = criticalStatus(c);
  return open.filter((k) => task.criticalIds?.includes(k.id) || (k.id.startsWith('inv:') && inventoryConditionCoversTask(c, k.id, task)));
}

export function setTaskState(c: ServiceCase, taskId: string, state: TaskState, note?: string): ServiceCase {
  if (c.status !== 'installing' && c.status !== 'adjusting') throw new FlowError('案件不在建置階段');
  const task = c.build.tasks.find((x) => x.id === taskId);
  if (!task) throw new FlowError('找不到建置工作');
  if (state === 'done' && taskBlockers(c, task).length) throw new FlowError('此工作涉及尚未經專業人員確認的關鍵條件，不可執行');
  return {
    ...c,
    updatedAt: nowISO(),
    build: { ...c.build, tasks: c.build.tasks.map((x) => (x.id === taskId ? { ...x, state, note: note ?? x.note } : x)) },
  };
}

/** 展示用：將所有待辦標示為完成（關鍵條件未確認的工作會略過） */
export function markAllTodoDone(c: ServiceCase): ServiceCase {
  return {
    ...c,
    updatedAt: nowISO(),
    build: {
      ...c.build,
      tasks: c.build.tasks.map((x) => (x.state === 'todo' && taskBlockers(c, x).length === 0 ? { ...x, state: 'done' as const } : x)),
    },
  };
}

export function computeOverall(checks: AcceptanceCheck[]): Exclude<CheckResult, ''> | null {
  if (checks.length === 0 || checks.some((c) => c.result === '')) return null;
  if (checks.some((c) => c.result === 'fail')) return 'fail';
  if (checks.every((c) => c.result === 'pass')) return 'pass';
  return 'partial';
}

type AcceptanceInput = Omit<AcceptanceRound, 'id' | 'at' | 'overall'>;

/**
 * 整體驗收結果＝逐項目標判定，再以「生活成果評估」與「自主操作程度」下修：
 * - 顧客自評沒有改善 → 未通過
 * - 需要他人提示才能操作 → 最多部分通過；無法操作 → 未通過
 * - 使用顧客自己可獨立使用的大字操作卡等輔助工具，視為可自主操作
 */
export function acceptanceOverall(input: Pick<AcceptanceInput, 'checks' | 'improvement' | 'autonomy'>): Exclude<CheckResult, ''> | null {
  const base = computeOverall(input.checks);
  if (!base || !input.improvement || !input.autonomy) return null;
  const rank = { fail: 0, partial: 1, pass: 2 } as const;
  let r: Exclude<CheckResult, ''> = base;
  const cap = (x: Exclude<CheckResult, ''>) => {
    if (rank[x] < rank[r]) r = x;
  };
  if (input.improvement === 'none') cap('fail');
  if (input.autonomy === 'needs_help') cap('partial');
  if (input.autonomy === 'cannot') cap('fail');
  return r;
}

export function submitAcceptance(c: ServiceCase, input: AcceptanceInput): ServiceCase {
  if (c.status !== 'installing' && c.status !== 'adjusting') throw new FlowError('案件不在建置／驗收階段');
  if (computeOverall(input.checks) === null) throw new FlowError('請完成每一項驗收目標的結果判定');
  if (!input.comfortAfter || !input.improvement) throw new FlowError('請完成建置後的生活成果評估（舒適程度與改善幅度）');
  if (!input.autonomy) throw new FlowError('請選擇顧客自主操作程度');
  const overall = acceptanceOverall(input)!;
  if (overall !== 'pass' && input.failReasons.length === 0) throw new FlowError('驗收未全數通過，請選擇未通過原因');
  if (overall !== 'pass' && input.followAction === 'none')
    throw new FlowError('驗收未全數通過，請選擇「待調整」或「需要專員處理」');
  const round: AcceptanceRound = {
    ...input,
    id: uid('acc'),
    at: nowISO(),
    overall,
    failReasons: overall === 'pass' ? [] : input.failReasons,
    followAction: overall === 'pass' ? 'none' : input.followAction,
  };
  const label = { pass: '通過', partial: '部分通過', fail: '未通過' }[overall];
  const next: ServiceCase = {
    ...c,
    acceptance: [...c.acceptance, round],
    status: overall === 'pass' ? 'installing' : 'adjusting',
  };
  return touch(
    next,
    `第 ${c.acceptance.length + 1} 次驗收：${label}` +
      (overall !== 'pass' ? `（${round.failReasons.join('、')}；${round.followAction === 'specialist' ? '需要專員處理' : '待調整'}）` : ''),
  );
}

export function latestAcceptance(c: ServiceCase): AcceptanceRound | undefined {
  return c.acceptance[c.acceptance.length - 1];
}

export function completionBlockers(c: ServiceCase): string[] {
  const b: string[] = [];
  if (c.status !== 'installing' && c.status !== 'adjusting') b.push('案件不在建置／驗收階段');
  const open = criticalStatus(c).open;
  if (open.length) b.push(`尚有 ${open.length} 項關鍵條件未經專業人員確認`);
  const undone = c.build.tasks.filter((t) => t.state !== 'done');
  if (undone.length) b.push(`尚有 ${undone.length} 項建置工作未完成`);
  const last = latestAcceptance(c);
  if (!last) b.push('尚未進行生活成果與自主操作驗收');
  else if (last.overall !== 'pass') b.push(`最近一次驗收結果為「${last.overall === 'fail' ? '未通過' : '部分通過'}」，須調整後重新驗收`);
  return b;
}

export function completeCase(c: ServiceCase): ServiceCase {
  const blockers = completionBlockers(c);
  if (blockers.length) throw new FlowError('無法標示為完成：' + blockers.join('；'));
  return touch({ ...c, status: 'completed', completedAt: nowISO() }, '驗收通過，案件標示為完成');
}

// ── F08 持續追蹤（P1-02 結構化回訪＋P0-03 售後範圍）──
const dayDiff = (fromISO: string, toDate: string) =>
  Math.floor((new Date(toDate.slice(0, 10)).getTime() - new Date(fromISO.slice(0, 10)).getTime()) / 86400000);

/** 30 天內一次約定範圍遠端補救的使用狀況 */
export function remoteRemedyStatus(c: ServiceCase, onDate = new Date().toISOString().slice(0, 10)) {
  const used = c.followUps.filter((f) => f.nextStep === 'remedy' && f.remedyType === 'remote_included').length;
  const days = c.completedAt ? dayDiff(c.completedAt, onDate) : 0;
  const withinWindow = days <= AFTERCARE_POLICY.remoteRemedyDays;
  return { used, remaining: Math.max(0, AFTERCARE_POLICY.remoteRemedyTimes - used), withinWindow, days };
}

export function addFollowUp(c: ServiceCase, f: Omit<FollowUp, 'id'>): ServiceCase {
  if (c.status !== 'completed' && c.status !== 'following') throw new FlowError('案件完成驗收後才能建立回訪紀錄');
  if (!f.at) throw new FlowError('請填寫回訪日期');
  if (!f.summary.trim()) throw new FlowError('請填寫回訪摘要');
  if (f.nextStep === 'remedy') {
    if (!f.remedyType) throw new FlowError('請選擇補救類型');
    if (f.remedyType === 'remote_included') {
      const r = remoteRemedyStatus(c, f.at);
      if (!r.withinWindow)
        throw new FlowError(`已超過驗收後 ${AFTERCARE_POLICY.remoteRemedyDays} 天：請改選「另行評估報價」；若是原約定服務未履行，請選「原服務未履行之必要補救」`);
      if (r.remaining === 0)
        throw new FlowError('約定範圍的遠端補救已使用：請改選「另行評估報價」；若是原約定服務未履行，請選「原服務未履行之必要補救」');
    }
  }
  if (f.nextStep === 'update' && !f.newNeeds.trim()) throw new FlowError('請填寫新需求，才能建立情境更新案件');
  const rec: FollowUp = { ...f, id: uid('fu'), remedyType: f.nextStep === 'remedy' ? f.remedyType : undefined };
  const next: ServiceCase = { ...c, followUps: [...c.followUps, rec], status: 'following' };
  const cp = { D7: '第 7 天', D30: '第 30 天', other: '其他' }[f.checkpoint];
  return touch(next, `新增${cp}${f.method}回訪紀錄`);
}

/** 依回訪的新需求建立「情境更新」案件（沿用顧客資料與盤點，重新診斷） */
export function createUpdateCase(parent: ServiceCase, id: string, newNeedsNote: string): ServiceCase {
  const child = createCase({
    id,
    customer: parent.customer,
    consultant: parent.consultant,
    store: parent.store,
    isDemo: parent.isDemo,
    parentId: parent.id,
  });
  return {
    ...child,
    needs: { ...parent.needs, goalNote: [`【情境更新】${newNeedsNote}`, parent.needs.goalNote].filter(Boolean).join('\n') },
    inventory: structuredClone(parent.inventory),
    history: [{ at: nowISO(), text: `由案件 ${parent.id} 回訪新需求建立情境更新` }],
  };
}
