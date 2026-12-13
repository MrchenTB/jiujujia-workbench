// ──────────────────────────────────────────────
// 揪居家生活顧問工作台：核心資料模型
// 核心服務物件為「生活改善單」(ServiceCase)
// ──────────────────────────────────────────────

/** 案件狀態（對應六階段服務流程） */
export type CaseStatus =
  | 'diagnosis' // 1. 探索生活需求
  | 'inventory' // 2. 確認居家條件
  | 'planning' // 3. 共創改善方案
  | 'specialist_review' // 3'. 非標準方案：待專員確認
  | 'confirmed' // 方案已確認，待建置
  | 'installing' // 4. 情境建置中
  | 'adjusting' // 5'. 驗收未通過／部分通過：待調整
  | 'completed' // 5. 驗收通過並結案
  | 'following'; // 6. 持續追蹤中

/** 盤點資訊的確認狀態 */
export type VerifyState = 'confirmed' | 'pending' | 'specialist';

export type Level = 1 | 2 | 3;

export type BudgetRange = 'none' | 'under10k' | '10k_30k' | 'over30k' | 'undecided';

export interface Customer {
  name: string;
  age: number | '';
  household: string;
  district: string;
  contactNote: string;
}

export interface SpaceUsage {
  id: string;
  space: string;
  timeSlots: string[];
  activity: string;
}

/** F02 生活需求診斷 */
export interface Needs {
  goals: string[];
  goalNote: string;
  spaces: SpaceUsage[];
  painPoints: string[];
  painNote: string;
  currentSolutions: string[];
  solutionNote: string;
  operationPrefs: string[];
  habits: string;
  budget: BudgetRange;
  budgetNote: string;
}

export type DeviceCategory = '冷氣' | '循環扇' | '照明' | '窗簾遮陽' | '除濕機' | '其他';
export type DeviceCondition = 'normal' | 'abnormal' | 'unknown';

export interface Device {
  id: string;
  category: DeviceCategory;
  name: string;
  location: string;
  ageYears: number | '';
  condition: DeviceCondition;
  controlMethod: string;
  verify: VerifyState;
  note: string;
}

export interface EnvItem {
  id: string;
  label: string;
  value: string;
  verify: VerifyState;
  note: string;
}

/** F03 居家設備與環境盤點 */
export interface Inventory {
  devices: Device[];
  environment: EnvItem[];
}

/** 方案中的品項：引用集中價目表，或為非標準自訂品項 */
export interface PlanLine {
  id: string;
  /** 對應 pricing.ts 中的代碼；custom 品項為 undefined */
  catalogId?: string;
  name: string;
  qty: number;
  /** 僅 custom 品項使用：顧問暫估模擬單價 */
  customPrice?: number;
  kind: 'hardware' | 'service';
}

export interface AcceptanceTarget {
  id: string;
  type: 'life' | 'operation';
  text: string;
}

/** F04 單一改善層級方案 */
export interface Plan {
  level: Level;
  title: string;
  summary: string;
  adjustments: string[];
  lines: PlanLine[];
  outcomes: string[];
  limitations: string[];
  targets: AcceptanceTarget[];
  /** 顧問手動標記需專員確認 */
  manualSpecialist: boolean;
  specialistReason: string;
  /** 顧問是否修改過系統建議 */
  edited: boolean;
}

export interface SpecialistApproval {
  approver: string;
  note: string;
  at: string;
}

/** F06 方案確認 */
export interface Selection {
  level: Level;
  scopeChecks: Record<string, boolean>;
  customerSign: string;
  confirmedAt: string;
  needsSpecialist: boolean;
  specialistApproval?: SpecialistApproval;
}

export type TaskState = 'todo' | 'done' | 'issue';

export interface BuildTask {
  id: string;
  text: string;
  state: TaskState;
  note: string;
}

export interface BuildLog {
  id: string;
  at: string;
  author: string;
  text: string;
}

export interface BuildRecord {
  technician: string;
  scheduledDate: string;
  startedAt?: string;
  tasks: BuildTask[];
  logs: BuildLog[];
}

export type CheckResult = 'pass' | 'partial' | 'fail' | '';
export type FollowAction = 'none' | 'adjust' | 'specialist';

export interface AcceptanceCheck {
  targetId: string;
  result: CheckResult;
  note: string;
}

export interface AcceptanceRound {
  id: string;
  at: string;
  inspector: string;
  customerComment: string;
  checks: AcceptanceCheck[];
  overall: Exclude<CheckResult, ''>;
  followAction: FollowAction;
  followNote: string;
}

export interface FollowUp {
  id: string;
  at: string;
  method: '電話' | '到府' | '門市' | '訊息';
  summary: string;
  newNeeds: string;
  action: 'none' | 'update';
}

export interface HistoryEntry {
  at: string;
  text: string;
}

/** 生活改善單（案件） */
export interface ServiceCase {
  id: string;
  createdAt: string;
  updatedAt: string;
  isDemo: boolean;
  parentId?: string;
  consultant: string;
  store: string;
  status: CaseStatus;
  customer: Customer;
  needs: Needs;
  inventory: Inventory;
  plans: Plan[] | null;
  /** 方案產生時的需求／盤點指紋，用來偵測方案是否需重新調整 */
  plansBasis: string;
  selection: Selection | null;
  build: BuildRecord;
  acceptance: AcceptanceRound[];
  followUps: FollowUp[];
  history: HistoryEntry[];
}
