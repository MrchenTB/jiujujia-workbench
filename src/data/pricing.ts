// ──────────────────────────────────────────────
// 集中管理之「模擬價目表」
// 所有金額皆為競賽展示用模擬價格，並非任何企業之正式報價。
// 若需調整展示價格，請只修改本檔案。
// ──────────────────────────────────────────────

export const PRICE_DISCLAIMER = '模擬價格｜僅供競賽展示，非正式報價，實際價格以門市正式報價為準';
export const PRICE_VERSION = '模擬價目表 v0.3（2026-12 展示用）';

export interface CatalogItem {
  id: string;
  kind: 'hardware' | 'service';
  name: string;
  unit: string;
  price: number;
  /** 品項說明（顧客語言） */
  desc: string;
  /** 此品項須由專員評估（例如涉及管線、電源或結構） */
  requiresSpecialist?: boolean;
  specialistReason?: string;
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
  },
  {
    id: 'HW-FILM',
    kind: 'hardware',
    name: '窗戶隔熱膜',
    unit: '片',
    price: 3200,
    desc: '保留採光、減少熱度進入，不影響原有窗簾',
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
    desc: '更新老舊冷氣，提升效率並簡化操作',
    requiresSpecialist: true,
    specialistReason: '冷氣更新涉及管線、電源及室外機位置，須由專員現場評估',
  },
  // ── 服務 ──
  {
    id: 'SV-VISIT',
    kind: 'service',
    name: '到府生活情境調整（既有設備設定與擺位）',
    unit: '次',
    price: 1200,
    desc: '技師到府調整冷氣設定、循環扇位置及閱讀區配置',
  },
  {
    id: 'SV-TEACH',
    kind: 'service',
    name: '自主操作教學與大字操作卡',
    unit: '次',
    price: 600,
    desc: '一步一步教到會，留下一張看得懂的操作卡',
  },
  {
    id: 'SV-MEASURE',
    kind: 'service',
    name: '遮陽產品丈量與安裝',
    unit: '窗',
    price: 1500,
    desc: '到府丈量窗戶尺寸並完成安裝',
  },
  {
    id: 'SV-LIGHT',
    kind: 'service',
    name: '燈具組裝與擺位',
    unit: '次',
    price: 500,
    desc: '組裝閱讀燈並調整到適合閱讀的位置',
  },
  {
    id: 'SV-ACINSTALL',
    kind: 'service',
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
  return 'NT$ ' + Math.round(n).toLocaleString('en-US');
}

/** 售後調整範圍（示範條款，集中管理） */
export const AFTERCARE_POLICY = {
  freeAdjustDays: 30,
  freeAdjustTimes: 1,
  text: '驗收後 30 天內，提供 1 次免費電話諮詢或到府微調（限本次服務範圍內之設定與擺位）。超出範圍之調整或新增需求，將另行評估。',
};
