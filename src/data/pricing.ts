// ──────────────────────────────────────────────
// 集中管理之「收費架構」與「測試價目表」
// 所有金額皆為商業分析 V1 的測試價格；依商業模型 v3.2，皆為「含稅對外顯示價」。
// 價格尚未經市場驗證，並非正式報價。
// 若需調整展示價格，請只修改本檔案（所有頁面、報告與測試皆由此讀取）。
// ──────────────────────────────────────────────
import type { Level } from '../domain/types';

export const PRICE_DISCLAIMER = '測試價格（含稅對外顯示價）｜依商業模型 v3.2 暫定，尚未經市場驗證，非正式報價';
export const PRICE_VERSION = '測試價目表 v1.1（商業模型 v3.2，金額皆為含稅，2026-12 展示用）';
/** 價格口徑：所有金額皆為含稅對外顯示價 */
export const TAX_BASIS = '含稅';

// ── 服務收費架構（P0-01）──────────────────────
/** 服務費：診斷費、各層級情境建置服務費與折抵上限 */
export const SERVICE_FEES = {
  /** 初步需求篩選：免費 */
  screening: 0,
  /** 生活診斷與規劃費 */
  diagnosis: 1800,
  /** 情境建置服務費（顧客確認方案後另收；依介入層級） */
  build: { 1: 3200, 2: 5800, 3: 8000 } as Record<Level, number>,
  /** 診斷費可折抵建置服務費的上限 */
  diagnosisCreditCap: 1000,
} as const;

/** 收費流程（顧客語言，報告與確認頁共用） */
export const FEE_STEPS: { title: string; text: string }[] = [
  { title: '初步需求篩選', text: '免費。先了解您的生活困擾，判斷是否適合本服務。' },
  {
    title: '生活診斷與規劃',
    text: `收取診斷費 NT$ ${SERVICE_FEES.diagnosis.toLocaleString('en-US')}，包含需求訪談、居家盤點與三層級方案規劃。`,
  },
  {
    title: '情境建置服務',
    text: `您確認方案後才另收建置服務費；診斷費可折抵建置服務費，最多折抵 NT$ ${SERVICE_FEES.diagnosisCreditCap.toLocaleString('en-US')}。`,
  },
  { title: '硬體與標準安裝', text: '如需購買設備，硬體費與標準安裝費另外列出，不與建置服務費重複計算。' },
  { title: '後續情境更新', text: '生活需求改變、需要新增情境時，依需求另行報價。' },
];

/** 情境建置服務費包含的內容（與標準安裝費區分，避免重複計算） */
export const BUILD_FEE_INCLUDES = [
  '到府情境調整：既有設備設定、擺位與使用流程規劃',
  '自主操作教學與大字操作卡',
  '生活成果與自主操作雙重驗收',
  '第 7 天、第 30 天追蹤',
  '30 天內一次約定範圍的遠端補救',
];

export interface CatalogCritical {
  /** 關鍵條件類別 */
  category: '設備相容性' | '電源' | '管線' | '施工' | '現場條件';
  text: string;
  /** 應由哪一類專業人員確認 */
  confirmer: string;
}

export interface CatalogItem {
  id: string;
  /** hardware：硬體；install：標準安裝費（僅實體安裝，不含情境調整與教學） */
  kind: 'hardware' | 'install';
  name: string;
  unit: string;
  price: number;
  /** 品項說明（顧客語言） */
  desc: string;
  /** 此品項須由專員評估（例如涉及管線、電源或結構） */
  requiresSpecialist?: boolean;
  specialistReason?: string;
  /** 執行相關工作前，必須先經專業人員確認的關鍵條件 */
  critical?: CatalogCritical[];
}

export const CATALOG: CatalogItem[] = [
  // ── 硬體（類別名稱，不指定實際品牌型號）──
  {
    id: 'HW-BLIND',
    kind: 'hardware',
    name: '隔熱遮光捲簾（依窗戶尺寸訂製）',
    unit: '組',
    price: 6800,
    desc: '擋住午後直射陽光，降低窗邊熱度與刺眼感',
    critical: [{ category: '施工', text: '牆面或窗框可否鑽孔固定（須避開管線），並完成實際尺寸丈量', confirmer: '安裝技師' }],
  },
  {
    id: 'HW-FILM',
    kind: 'hardware',
    name: '窗戶隔熱膜',
    unit: '片',
    price: 3200,
    desc: '保留採光、減少熱度進入，不影響原有窗簾',
    critical: [{ category: '設備相容性', text: '窗戶玻璃種類是否適合貼隔熱膜（如雙層、夾膠玻璃）', confirmer: '安裝技師' }],
  },
  {
    id: 'HW-LAMP',
    kind: 'hardware',
    name: '可調亮度色溫閱讀落地燈',
    unit: '盞',
    price: 2980,
    desc: '在閱讀椅旁提供柔和、不刺眼的光線',
  },
  {
    id: 'HW-PLUG',
    kind: 'hardware',
    name: '定時插座（實體按鍵型）',
    unit: '個',
    price: 690,
    desc: '讓循環扇或燈具在固定時間自動開關，不需手機',
    critical: [{ category: '電源', text: '插座供電正常，且接上設備的用電負載在定時插座額定範圍內', confirmer: '技師（必要時由合格電工）' }],
  },
  {
    id: 'HW-FAN',
    kind: 'hardware',
    name: 'DC 直流循環扇（附大按鍵遙控器）',
    unit: '台',
    price: 3990,
    desc: '風量細緻、聲音較小，搭配冷氣讓空氣流動',
  },
  {
    id: 'HW-AC',
    kind: 'hardware',
    name: '變頻分離式冷氣（約 5–6 坪適用）',
    unit: '台',
    price: 32900,
    desc: '更新經確認有問題的冷氣，提升效率並簡化操作',
    requiresSpecialist: true,
    specialistReason: '冷氣更新涉及管線、電源及室外機位置，須由專員現場評估',
    critical: [
      { category: '電源', text: '冷氣專用迴路與插座規格符合新機需求', confirmer: '合格電工／冷氣專員' },
      { category: '管線', text: '冷媒管線路徑、長度與室外機位置可依標準安裝', confirmer: '冷氣專員' },
    ],
  },
  // ── 標準安裝費（僅實體安裝；情境調整與教學已含在建置服務費中）──
  {
    id: 'IN-BLIND',
    kind: 'install',
    name: '遮陽產品丈量與標準安裝',
    unit: '窗',
    price: 1500,
    desc: '到府丈量窗戶尺寸並完成安裝',
  },
  {
    id: 'IN-LIGHT',
    kind: 'install',
    name: '燈具組裝（標準）',
    unit: '次',
    price: 500,
    desc: '組裝閱讀燈；擺位調整已含在建置服務中',
  },
  {
    id: 'IN-AC',
    kind: 'install',
    name: '冷氣標準安裝（含舊機拆除回收）',
    unit: '台',
    price: 6500,
    desc: '標準安裝工程；非標準管線另由專員報價',
    requiresSpecialist: true,
    specialistReason: '安裝條件（管線長度、室外機位置）須專員確認',
  },
];

export function getCatalogItem(id?: string): CatalogItem | undefined {
  if (!id) return undefined;
  return CATALOG.find((c) => c.id === id);
}

export function formatNTD(n: number): string {
  const sign = n < 0 ? '−' : '';
  return sign + 'NT$ ' + Math.abs(Math.round(n)).toLocaleString('en-US');
}

/** 計算一個方案的完整費用明細（診斷費、建置費、折抵、硬體、標準安裝、總額） */
export function feeBreakdown(level: Level, hardware: number, install: number) {
  const diagnosis = SERVICE_FEES.diagnosis;
  const build = SERVICE_FEES.build[level];
  const credit = Math.min(SERVICE_FEES.diagnosisCreditCap, diagnosis, build);
  const buildNet = build - credit;
  const total = diagnosis + buildNet + hardware + install;
  return { diagnosis, build, credit, buildNet, hardware, install, total, dueAfterDiagnosis: total - diagnosis };
}

// ── 售後服務範圍（P0-03，集中管理）──────────────
export const AFTERCARE_POLICY = {
  followUpDays: [7, 30] as const,
  remoteRemedyDays: 30,
  remoteRemedyTimes: 1,
  included: [
    '第 7 天追蹤：確認是否仍持續使用、能否自己操作',
    '第 30 天追蹤：確認原本的生活困擾是否改善',
    '驗收後 30 天內，一次約定範圍內的遠端補救（電話或視訊協助，限本次建置的設定與操作）',
  ],
  extra: '額外到府、新增情境或顧客改變原需求，原則上另行評估與報價。',
  serviceGap: '若因原約定服務未確實完成而需要補救，屬於我們應完成的服務，不另向顧客收費，也不占用遠端補救次數。',
  text: '建置服務包含第 7 天與第 30 天追蹤，以及驗收後 30 天內一次約定範圍的遠端補救。額外到府、新增情境或顧客改變原需求，另行評估與報價；因原約定服務未履行而需要的補救，不另收費。',
};
