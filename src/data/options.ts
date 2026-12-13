// 引導式診斷的選項（統一用語，提高服務一致性）
import type { BudgetRange, CaseStatus, DeviceCategory, DeviceCondition, VerifyState } from '../domain/types';

export const GOAL_OPTIONS = [
  '午後舒適閱讀',
  '舒服地午睡休息',
  '降低室內悶熱感',
  '設備操作更簡單',
  '減少刺眼光線',
  '控制電費支出',
  '夜間起身更安全明亮',
];

export const SPACE_OPTIONS = ['客廳', '主臥室', '書房', '和室／休閒室', '餐廳', '陽台旁座位區'];
export const TIME_SLOTS = ['上午', '中午', '午後 (13–16 時)', '傍晚', '夜間'];

export const PAIN_OPTIONS = [
  '午後西曬',
  '室內悶熱',
  '陽光刺眼',
  '閱讀光線不足',
  '冷氣太冷或吹得不均',
  '遙控器按鍵太多、看不清楚',
  '設備噪音',
  '擔心電費',
];

export const SOLUTION_OPTIONS = [
  '拉上窗簾',
  '把冷氣開得很低',
  '開循環扇直吹',
  '換到其他房間',
  '請家人幫忙操作',
  '暫時忍耐',
];

export const OPERATION_OPTIONS = [
  '實體按鍵／遙控器',
  '大字操作說明',
  '固定時間自動運作',
  '語音操作（可接受再評估）',
  '手機 App（非必要，不強迫下載）',
];

export const BUDGET_LABEL: Record<BudgetRange, string> = {
  none: '暫不增購設備',
  under10k: '1 萬元以內',
  '10k_30k': '1 萬至 3 萬元',
  over30k: '3 萬元以上（必要時可更新設備）',
  undecided: '尚未決定，先看方案',
};

export const DEVICE_CATEGORIES: DeviceCategory[] = ['冷氣', '循環扇', '照明', '窗簾遮陽', '除濕機', '其他'];

export const CONDITION_LABEL: Record<DeviceCondition, string> = {
  normal: '運作正常',
  abnormal: '有異常',
  unknown: '不確定',
};

export const VERIFY_LABEL: Record<VerifyState, string> = {
  confirmed: '已確認',
  pending: '待確認',
  specialist: '需專員處理',
};

export const VERIFY_HINT: Record<VerifyState, string> = {
  confirmed: '顧客口述或門市現場已確認',
  pending: '需到府時由技師確認',
  specialist: '超出門市判斷範圍，需專員評估',
};

export const STATUS_LABEL: Record<CaseStatus, string> = {
  diagnosis: '需求診斷中',
  inventory: '居家盤點中',
  planning: '方案規劃中',
  specialist_review: '待專員確認',
  confirmed: '已確認・待建置',
  installing: '情境建置中',
  adjusting: '驗收待調整',
  completed: '已完成',
  following: '持續追蹤中',
};

/** 狀態對應的服務階段（1–6） */
export const STATUS_STAGE: Record<CaseStatus, number> = {
  diagnosis: 1,
  inventory: 2,
  planning: 3,
  specialist_review: 3,
  confirmed: 4,
  installing: 4,
  adjusting: 5,
  completed: 5,
  following: 6,
};

export const STAGES = [
  '探索生活需求',
  '確認居家條件',
  '共創改善方案',
  '情境建置',
  '成果與自主操作驗收',
  '持續追蹤與情境更新',
];

export const LEVEL_NAME: Record<1 | 2 | 3, string> = {
  1: '既有設備最佳化',
  2: '局部情境升級',
  3: '設備更新與整合',
};

export const LEVEL_TAGLINE: Record<1 | 2 | 3, string> = {
  1: '不用買新設備，把家裡現有的用得更好',
  2: '保留現有設備，只補上最需要的一兩樣',
  3: '評估確有必要時，更新設備並整體規劃',
};
