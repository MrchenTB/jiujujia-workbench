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

/** 阻擋條件類別（盤點項目） */
export type BlockingCategory = '安全' | '設備相容性' | '電源' | '管線' | '施工';

/**
 * 盤點項目的阻擋條件：顧問或技師判斷涉及安全、相容性或施工的關鍵問題時標記。
 * 經相關人員確認前，不可完成對應工作；一般待確認資訊（未標記）不阻擋。
 */
export interface BlockingFlag {
  category: BlockingCategory;
  reason: string;
  markedBy: string;
  at: string;
}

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
  blocking?: BlockingFlag;
}

export interface EnvItem {
  id: string;
  label: string;
  value: string;
  verify: VerifyState;
  note: string;
  blocking?: BlockingFlag;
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
  /** 僅 custom 品項使用：顧問暫估測試單價 */
  customPrice?: number;
  /** hardware：硬體；install：標準安裝／施工費（情境調整與教學已含於建置服務費） */
  kind: 'hardware' | 'install';
}

export interface AcceptanceTarget {
  id: string;
  type: 'life' | 'operation';
  text: string;
}

/**
 * 方案適用性：
 * - available：可提供給顧客選擇
 * - not_recommended：目前不建議（例如設備正常、沒有更新理由），不可選擇、不可進入建置
 */
export type PlanAvailability = 'available' | 'not_recommended';

/** F04 單一改善層級方案 */
export interface Plan {
  level: Level;
  availability: PlanAvailability;
  title: string;
  summary: string;
  /** 適用原因：為什麼建議（或不建議）這個介入程度 */
  fitReasons: string[];
  /** 尚待確認的一般條件（不阻擋建置，到府確認） */
  pendingChecks: string[];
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
  /** 此工作執行前須先確認的關鍵條件 id */
  criticalIds?: string[];
  /** 由盤點項目產生的工作，對應的盤點項目 id */
  inventoryId?: string;
}

/** 關鍵條件（P1-03）：未經相關專業人員確認前，不可執行對應工作 */
export interface CriticalCondition {
  id: string;
  category: string;
  text: string;
  /** 對應的品項名稱 */
  source: string;
  /** 建議的確認人員類別 */
  confirmer: string;
}

export interface CriticalConfirmation {
  conditionId: string;
  confirmer: string;
  role: string;
  note: string;
  at: string;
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
  criticalConfirmations: CriticalConfirmation[];
}

/** 簡易主觀量表：1 很不舒服 … 5 很舒適（顧客自評，非環境量測） */
export type ComfortScore = 1 | 2 | 3 | 4 | 5;

/** 建置前紀錄（P1-01）：生活困擾、現況與共同確認的改善目標 */
export interface Baseline {
  painRecords: string[];
  situation: string;
  comfortBefore: ComfortScore;
  agreedGoals: string[];
  customerAgreed: string;
  consultantAgreed: string;
  at: string;
}

export type CheckResult = 'pass' | 'partial' | 'fail' | '';
export type FollowAction = 'none' | 'adjust' | 'specialist';
/** 主觀改善幅度 */
export type Improvement = 'clear' | 'some' | 'none';
/** 自主操作程度：允許使用顧客自己可獨立使用的輔助工具（大字操作卡等） */
export type Autonomy = 'independent' | 'with_aid' | 'needs_help' | 'cannot';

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
  /** 建置後的生活成果評估（顧客主觀＋具體觀察，非環境量測） */
  comfortAfter: ComfortScore | '';
  improvement: Improvement | '';
  observation: string;
  /** 顧客自主操作程度 */
  autonomy: Autonomy | '';
  aids: string;
  overall: Exclude<CheckResult, ''>;
  /** 未通過原因 */
  failReasons: string[];
  followAction: FollowAction;
  followNote: string;
}

export type FollowCheckpoint = 'D7' | 'D30' | 'other';
export type Tri = 'yes' | 'partly' | 'no';
/** 後續處理：無／補救／建立情境更新案件 */
export type FollowNextStep = 'none' | 'remedy' | 'update';
/**
 * 補救類型：
 * - remote_included：30 天內一次約定範圍的遠端補救（含在建置服務內）
 * - service_gap：原約定服務未履行之必要補救（不向顧客收費、不占次數）
 * - quote：額外到府、新增情境或顧客改變需求（另行評估報價）
 */
export type RemedyType = 'remote_included' | 'service_gap' | 'quote';

export interface FollowUp {
  id: string;
  at: string;
  checkpoint: FollowCheckpoint;
  method: '電話' | '到府' | '門市' | '訊息';
  stillUsing: Tri;
  canOperate: Autonomy;
  painPersists: Tri;
  summary: string;
  nextStep: FollowNextStep;
  remedyType?: RemedyType;
  newNeeds: string;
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
  baseline: Baseline | null;
  build: BuildRecord;
  acceptance: AcceptanceRound[];
  completedAt?: string;
  followUps: FollowUp[];
  history: HistoryEntry[];
}
