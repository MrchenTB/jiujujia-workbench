// ──────────────────────────────────────────────
// 案件流程規則：狀態轉換、檢核與防呆
// 所有狀態異動都經過這裡，確保 UI 以外也能保證流程正確（並可單元測試）。
// ──────────────────────────────────────────────
import type {
  AcceptanceCheck,
  AcceptanceRound,
  BuildTask,
  CheckResult,
  Customer,
  FollowUp,
  Level,
  Needs,
  Plan,
  ServiceCase,
  Inventory,
} from './types';
import { basisSignature, recommendPlans } from './recommend';
import { AFTERCARE_POLICY, getCatalogItem } from '../data/pricing';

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
    build: { technician: '', scheduledDate: '', tasks: [], logs: [] },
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
  if (regenerated) next.selection = null;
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
    next = { ...next, selection: null, status: 'planning' };
    return touch(next, `顧問修改 Level ${plan.level} 方案，原確認已失效，需重新確認`);
  }
  return touch(next, `顧問修改 Level ${plan.level} 方案`);
}

export function linePrice(l: Plan['lines'][number]): number {
  const item = getCatalogItem(l.catalogId);
  const unit = item ? item.price : l.customPrice ?? 0;
  return unit * l.qty;
}

export function planTotals(p: Plan) {
  const hardware = p.lines.filter((l) => l.kind === 'hardware').reduce((s, l) => s + linePrice(l), 0);
  const service = p.lines.filter((l) => l.kind === 'service').reduce((s, l) => s + linePrice(l), 0);
  return { hardware, service, total: hardware + service };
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
  { key: 'price', text: '顧客了解畫面上的金額皆為模擬價格，正式價格以門市正式報價為準' },
  { key: 'compat', text: '顧客了解設備相容性與環境條件需到府確認，不保證所有設備都能互相連動' },
  { key: 'aftercare', text: `顧客了解售後調整範圍：${AFTERCARE_POLICY.text}` },
  { key: 'operation', text: '操作方式依顧客偏好安排，不需要下載新的手機 App' },
];

export const OUT_OF_SCOPE = [
  '醫療照護、健康監測或身體狀況評估',
  '方案未列出的其他設備購買與安裝',
  '牆面結構、水電管線改裝（如有需要，另由專員評估報價）',
  '超出售後調整範圍的無限次調整',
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
  return touch({ ...c, selection: null, status: 'planning' }, '撤回原確認，重新與顧客討論方案');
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
  const next: ServiceCase = { ...c, status: 'planning', selection: null };
  return touch(next, `專員 ${approver.trim() || ''} 退回方案：${note.trim() || '需調整'}，請顧問與顧客重新規劃`);
}

export function selectedPlan(c: ServiceCase): Plan | undefined {
  if (!c.selection || !c.plans) return undefined;
  return c.plans.find((p) => p.level === c.selection!.level);
}

// ── F07 建置與驗收 ────────────────────────
export function buildTasksFor(c: ServiceCase, plan: Plan): BuildTask[] {
  const t = (text: string): BuildTask => ({ id: uid('task'), text, state: 'todo', note: '' });
  const tasks: BuildTask[] = [t('出發前閱讀交接單：顧客偏好、操作習慣與待確認事項')];
  for (const d of c.inventory.devices) if (d.verify !== 'confirmed') tasks.push(t(`現場確認設備：${d.name}（${d.location}）`));
  for (const e of c.inventory.environment)
    if (e.verify !== 'confirmed') tasks.push(t(`現場確認環境：${e.label}${e.value ? `（門市紀錄：${e.value}）` : ''}`));
  for (const l of plan.lines.filter((x) => x.kind === 'hardware')) tasks.push(t(`安裝／設置：${l.name} × ${l.qty}`));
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
  if (!technician.trim()) throw new FlowError('請輸入負責技師');
  const plan = selectedPlan(c)!;
  const next: ServiceCase = {
    ...c,
    status: 'installing',
    build: { ...c.build, technician: technician.trim(), scheduledDate, startedAt: nowISO(), tasks: buildTasksFor(c, plan) },
  };
  return touch(next, `技師 ${technician.trim()} 開始情境建置`);
}

export function computeOverall(checks: AcceptanceCheck[]): Exclude<CheckResult, ''> | null {
  if (checks.length === 0 || checks.some((c) => c.result === '')) return null;
  if (checks.some((c) => c.result === 'fail')) return 'fail';
  if (checks.every((c) => c.result === 'pass')) return 'pass';
  return 'partial';
}

export function submitAcceptance(
  c: ServiceCase,
  input: Omit<AcceptanceRound, 'id' | 'at' | 'overall'>,
): ServiceCase {
  if (c.status !== 'installing' && c.status !== 'adjusting') throw new FlowError('案件不在建置／驗收階段');
  const overall = computeOverall(input.checks);
  if (!overall) throw new FlowError('請完成每一項驗收目標的結果判定');
  if (overall !== 'pass' && input.followAction === 'none')
    throw new FlowError('驗收未全數通過，請選擇「待調整」或「需要專員處理」');
  const round: AcceptanceRound = { ...input, id: uid('acc'), at: nowISO(), overall, followAction: overall === 'pass' ? 'none' : input.followAction };
  const label = { pass: '通過', partial: '部分通過', fail: '未通過' }[overall];
  const next: ServiceCase = {
    ...c,
    acceptance: [...c.acceptance, round],
    status: overall === 'pass' ? 'installing' : 'adjusting',
  };
  return touch(
    next,
    `第 ${c.acceptance.length + 1} 次驗收：${label}` +
      (overall !== 'pass' ? `（${round.followAction === 'specialist' ? '需要專員處理' : '待調整'}）` : ''),
  );
}

export function latestAcceptance(c: ServiceCase): AcceptanceRound | undefined {
  return c.acceptance[c.acceptance.length - 1];
}

export function completionBlockers(c: ServiceCase): string[] {
  const b: string[] = [];
  if (c.status !== 'installing' && c.status !== 'adjusting') b.push('案件不在建置／驗收階段');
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
  return touch({ ...c, status: 'completed' }, '驗收通過，案件標示為完成');
}

// ── F08 持續追蹤 ──────────────────────────
export function addFollowUp(c: ServiceCase, f: Omit<FollowUp, 'id'>): ServiceCase {
  if (c.status !== 'completed' && c.status !== 'following') throw new FlowError('案件完成驗收後才能建立回訪紀錄');
  const next: ServiceCase = { ...c, followUps: [...c.followUps, { ...f, id: uid('fu') }], status: 'following' };
  return touch(next, `新增${f.method}回訪紀錄`);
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
