// ──────────────────────────────────────────────
// 規則式示範推薦引擎
// ※ 僅依顧問輸入之需求與盤點資料，以固定規則產生三個改善層級的「建議草案」。
// ※ 不進行任何真實品牌相容性檢測或環境診斷驗證；顧問可自由修改。
// ※ 三層級不是銷售套餐，而是依實際需求、居家條件與設備狀況決定介入程度：
//    L1 先評估既有設備 → 既有設備無法滿足時 L2 局部升級 → 確有更新需求時 L3（須專員確認）。
// ──────────────────────────────────────────────
import type { AcceptanceTarget, Device, Inventory, Needs, Plan, PlanLine } from './types';
import { getCatalogItem } from '../data/pricing';

export const ENGINE_DISCLAIMER =
  '本建議由規則式示範邏輯產生，不具真實設備相容性或環境診斷能力；相容性、電源、管線與施工條件須由相關專業人員確認，請顧問依現場狀況調整。';

const GENERIC_LIMIT = '本方案為規則式示範推薦，設備相容性與環境條件須經到府確認，不保證所有設備皆可互通。';

/** 使用年數僅作為「需要進一步檢視」的訊號，不單獨構成更新理由 */
export const AGE_REVIEW_YEARS: Partial<Record<Device['category'], number>> = { 冷氣: 10, 循環扇: 8 };

function line(catalogId: string, qty = 1): PlanLine {
  const item = getCatalogItem(catalogId);
  if (!item) throw new Error('Unknown catalog item ' + catalogId);
  return { id: `${catalogId}-${qty}`, catalogId, name: item.name, qty, kind: item.kind };
}

function target(id: string, type: AcceptanceTarget['type'], text: string): AcceptanceTarget {
  return { id, type, text };
}

const ageText = (d: Device) => (d.ageYears === '' ? '年份未知' : `約 ${d.ageYears} 年`);

/** 依需求與盤點資料取得判斷用的事實 */
export function deriveFacts(needs: Needs, inv: Inventory) {
  const pain = (p: string) => needs.painPoints.includes(p);
  const devicesOf = (cat: Device['category']) => inv.devices.filter((d) => d.category === cat);
  const env = (keyword: string) => inv.environment.find((e) => e.label.includes(keyword));

  const ac = devicesOf('冷氣');
  const fans = devicesOf('循環扇');
  const lights = devicesOf('照明');
  const shades = devicesOf('窗簾遮陽');

  const drillEnv = env('鑽孔');
  const noDrill = !!drillEnv && /不可|不能|禁止|租/.test(drillEnv.value);

  const updatable = [...ac, ...fans];
  /** 實際更新需求：盤點紀錄為「有異常」（仍須專員確認） */
  const updateNeeded = updatable.filter((d) => d.condition === 'abnormal');
  /** 需要進一步檢視的訊號：使用年數較長或狀況不確定，但未記錄異常 */
  const reviewSignals = updatable.filter((d) => {
    if (d.condition === 'abnormal') return false;
    const limit = AGE_REVIEW_YEARS[d.category];
    return d.condition === 'unknown' || (limit !== undefined && typeof d.ageYears === 'number' && d.ageYears >= limit);
  });

  return {
    westSun: pain('午後西曬'),
    stuffy: pain('室內悶熱') || pain('冷氣太冷或吹得不均'),
    glare: pain('陽光刺眼'),
    dimReading: pain('閱讀光線不足') || needs.goals.includes('午後舒適閱讀'),
    hardRemote: pain('遙控器按鍵太多、看不清楚'),
    acTooCold: pain('冷氣太冷或吹得不均') || needs.currentSolutions.includes('把冷氣開得很低'),
    noise: pain('設備噪音'),
    wantsSchedule: needs.operationPrefs.includes('固定時間自動運作'),
    budgetNone: needs.budget === 'none',
    budgetSmall: needs.budget === 'under10k',
    ac,
    fans,
    lights,
    shades,
    hasAC: ac.length > 0,
    hasFan: fans.length > 0,
    hasLight: lights.length > 0,
    hasShade: shades.length > 0,
    noDrill,
    updateNeeded,
    reviewSignals,
    readingSpace: needs.spaces[0]?.space ?? '閱讀區',
  };
}

/** 既有設備的「需進一步檢視」描述（年數／狀況不明不等於需要更新） */
function reviewTexts(f: ReturnType<typeof deriveFacts>): string[] {
  return f.reviewSignals.map((d) =>
    d.condition === 'unknown'
      ? `${d.name}（${ageText(d)}）運作狀況不確定：到府時檢視，確認有異常才評估是否更新`
      : `${d.name}已使用${ageText(d)}且運作正常：年數僅為需要檢視的訊號，不單獨構成更新理由，到府時順便檢視`,
  );
}

export function recommendPlans(needs: Needs, inv: Inventory): Plan[] {
  const f = deriveFacts(needs, inv);
  const space = f.readingSpace;
  const unverifiedDevices = inv.devices.filter((d) => d.verify !== 'confirmed');

  // ── 共同：既有設備最佳化的調整動作（以 key 標記，供 L2/L3 取代） ──
  type Adj = { key: 'ac' | 'fan' | 'shade' | 'reading' | 'remote' | 'routine'; text: string };
  const adj: Adj[] = [];
  if (f.hasAC) {
    adj.push({
      key: 'ac',
      text: f.acTooCold
        ? '冷氣改設 26–27°C 並使用自動風量，避免為了降溫把溫度開得過低'
        : '冷氣設定 26–27°C，搭配自動風量模式',
    });
  }
  if (f.hasFan) adj.push({ key: 'fan', text: '循環扇移到冷氣對角，風向朝上或朝牆面，讓冷氣流動、避免直吹身體' });
  if (f.westSun || f.glare) {
    adj.push({
      key: 'shade',
      text: f.hasShade
        ? '午後 13:00 前先拉上既有窗簾，減少陽光直射'
        : '目前沒有遮陽設備，先以既有布簾或家具位置暫時遮擋直射陽光',
    });
  }
  if (f.dimReading || f.glare) adj.push({ key: 'reading', text: `${space}閱讀椅改為側對窗戶，避免陽光直射書頁；必要時調整既有燈具角度` });
  if (f.hardRemote) adj.push({ key: 'remote', text: '設定冷氣定時開關，並製作只保留 3 個常用按鍵的大字操作卡' });
  adj.push({ key: 'routine', text: '建立固定的「午後使用流程」：拉簾 → 開冷氣 → 開循環扇，三步驟即可' });
  const without = (...keys: Adj['key'][]) => adj.filter((a) => !keys.includes(a.key)).map((a) => a.text);
  const baseAdjust = adj.map((a) => a.text);

  const slot = needs.spaces[0]?.timeSlots[0]?.replace(/\s*\(.*\)/, '') ?? '常用時段';
  const baseTargets: AcceptanceTarget[] = [];
  if (f.westSun || f.glare || f.dimReading)
    baseTargets.push(target('T-LIFE-1', 'life', `${slot}閱讀時，${space}閱讀位置沒有陽光直射書頁、沒有明顯刺眼（現場觀察＋顧客確認）`));
  if (needs.goals.includes('舒服地午睡休息') || f.acTooCold)
    baseTargets.push(target('T-LIFE-4', 'life', '休息或午睡時不被冷氣或風扇直吹，不覺得太冷（顧客主觀確認）'));
  baseTargets.push(target('T-LIFE-2', 'life', `顧客在${slot}使用${space}時，自評舒適程度比建置前改善（簡易量表）`));
  const baseOps: AcceptanceTarget[] = [];
  if (f.hasAC) baseOps.push(target('T-OP-1', 'operation', '顧客可自行開啟冷氣並設定為建議溫度（可看自己的大字操作卡，不需背步驟）'));
  if (f.hasFan) baseOps.push(target('T-OP-2', 'operation', '顧客可自行調整循環扇的風向與風量'));
  baseOps.push(target('T-OP-3', 'operation', '顧客可依大字操作卡，獨立完成一次「午後使用流程」'));

  const generalPending = [
    ...unverifiedDevices.map((d) => `${d.name}：${d.note || '狀況與效果到府確認'}`),
    ...reviewTexts(f),
  ];

  // ── Level 1：優先評估既有設備 ──
  const existing = [...new Set(inv.devices.map((d) => d.name))];
  const l1Fit = [`優先評估既有設備：家中已有${existing.join('、') || '設備'}，先透過設定、擺位與使用流程改善`];
  if (f.acTooCold) l1Fit.push('目前把冷氣開得很低仍不舒服，多屬設定與氣流問題，可先調整而不需購買設備');
  if (f.hardRemote) l1Fit.push('遙控器不好操作，可先用定時設定與大字操作卡簡化');
  if (f.budgetNone) l1Fit.push('符合顧客「暫不增購設備」的預算設定');
  if (!f.hasAC && !f.hasFan) l1Fit.push('既有設備有限，Level 1 的改善幅度可能較小，請與顧客說明');

  const l1: Plan = {
    level: 1,
    availability: 'available',
    title: '把現有設備用得更好',
    summary: '不需購買新設備。調整冷氣設定、循環扇位置與閱讀環境，並教會固定操作流程。',
    fitReasons: l1Fit,
    pendingChecks: generalPending,
    adjustments: [...baseAdjust],
    lines: [],
    outcomes: [
      '不增加硬體支出，先改善部分悶熱與刺眼情況',
      ...(f.hasAC && f.hasFan ? ['冷氣搭配循環扇，減少把冷氣開很低的情形'] : []),
      '操作簡化為固定三步驟，可自己完成',
    ],
    limitations: [
      f.westSun ? '西曬熱度仍會從窗戶進入，改善幅度有限，依現場狀況而定' : '改善幅度依現場狀況而定',
      ...(f.hasShade ? ['既有窗簾的遮光與隔熱效果需到府確認'] : []),
      GENERIC_LIMIT,
    ],
    targets: [...baseTargets, ...baseOps],
    manualSpecialist: false,
    specialistReason: '',
    edited: false,
  };

  // ── Level 2：既有設備無法滿足目標時，局部升級 ──
  const l2Lines: PlanLine[] = [];
  const addsShade = f.westSun || f.glare;
  const l2Adjust: string[] = addsShade ? without('shade') : [...baseAdjust];
  const l2Targets: AcceptanceTarget[] = [...baseTargets, ...baseOps];
  const l2Limits: string[] = [];
  const l2Outcomes: string[] = [];
  const l2Fit: string[] = [];
  const l2Pending: string[] = [];

  if (addsShade) {
    const shade = f.shades[0];
    l2Fit.push(
      shade
        ? `既有「${shade.name}」${shade.verify === 'confirmed' ? '' : '（遮光效果待確認）'}可能擋不住午後西曬與刺眼光線，單靠調整既有設備難以達成閱讀目標`
        : '目前沒有遮陽設備，既有設備無法擋住午後直射陽光',
    );
    if (shade) l2Pending.push(`到府確認「${shade.name}」的遮光效果；若既有窗簾已足夠，可改回 Level 1，不需加購遮陽產品`);
    if (f.noDrill) {
      l2Lines.push(line('HW-FILM'), line('IN-BLIND'));
      l2Adjust.unshift('西向窗戶加貼隔熱膜（住家不便鑽孔，改採免鑽孔方案）');
      l2Targets.push(target('T-LIFE-3', 'life', '午後窗邊不再有明顯熱輻射與刺眼感（顧客主觀確認）'));
    } else {
      l2Lines.push(line('HW-BLIND'), line('IN-BLIND'));
      l2Adjust.unshift('西向窗戶加裝隔熱遮光捲簾，午後可視需要半放或全放');
      l2Targets.push(target('T-OP-4', 'operation', '顧客可自行升降隔熱捲簾，並調整到適合閱讀的高度'));
      l2Pending.push('窗戶實際尺寸（到府丈量後，捲簾價格可能調整）');
    }
    l2Outcomes.push('午後直射陽光明顯減少，窗邊熱度與刺眼感降低');
  }
  if (f.dimReading) {
    l2Fit.push(f.hasLight ? '拉上遮陽後，既有燈具（如吸頂燈）難以提供閱讀位置穩定、不刺眼的光線' : '閱讀位置沒有合適的燈具');
    l2Lines.push(line('HW-LAMP'), line('IN-LIGHT'));
    l2Adjust.push('閱讀椅旁設置可調亮度色溫的閱讀燈，拉簾後仍有穩定光線');
    l2Targets.push(target('T-OP-5', 'operation', '顧客可自行開關閱讀燈並調整亮度'));
    l2Outcomes.push('拉上捲簾後仍有柔和、不刺眼的閱讀光線');
  }
  if (f.wantsSchedule && f.hasFan) {
    l2Fit.push('顧客希望固定時間自動運作，既有循環扇需手動開關');
    l2Lines.push(line('HW-PLUG'));
    l2Adjust.push('循環扇接上實體按鍵定時插座，午後固定時段自動運作');
    l2Outcomes.push('循環扇可依固定時間自動開關，不需使用手機');
  }
  if (!l2Lines.some((l) => l.kind === 'hardware')) {
    // 沒有遮陽／照明需求時，以最相關的單一設備做局部升級
    if ((f.acTooCold || f.stuffy || f.noise) && f.hasFan) {
      l2Fit.push('若 Level 1 調整後仍覺得風太直、太吵，既有風扇難以溫和循環');
      l2Lines.push(line('HW-FAN'));
      l2Adjust.push('以低噪音 DC 循環扇取代直吹型風扇，搭配冷氣溫和循環');
      l2Targets.push(target('T-OP-7', 'operation', '顧客可用大按鍵遙控器調整新循環扇的風量與擺頭'));
      l2Outcomes.push('空氣流動更溫和，冷氣不必開太低');
    } else if (f.hasFan) {
      l2Fit.push('既有風扇需手動開關，容易忘記');
      l2Lines.push(line('HW-PLUG'));
      l2Adjust.push('風扇接上實體按鍵定時插座，固定時段自動運作');
      l2Outcomes.push('不用記得開關，固定時間自動運作');
    } else {
      l2Fit.push('常用座位缺少合適燈具');
      l2Lines.push(line('HW-LAMP'), line('IN-LIGHT'));
      l2Adjust.push('常用座位旁設置可調亮度色溫的燈具');
      l2Outcomes.push('常用座位有穩定、不刺眼的光線');
    }
  }
  if (l2Outcomes.length === 0) l2Outcomes.push('針對最主要的困擾補強，局部改善生活情境');
  l2Limits.push('隔熱與遮光效果依窗戶材質與朝向而異，不保證特定降溫幅度');
  if (f.budgetNone) l2Limits.push('此方案需增購設備，超出顧客「暫不增購設備」的設定，僅供比較');
  l2Limits.push(GENERIC_LIMIT);

  const l2: Plan = {
    level: 2,
    availability: 'available',
    title: '保留現有設備，補上最需要的部分',
    summary: '保留現有冷氣與循環扇，只針對既有設備做不到的部分（如西曬、閱讀光線）補上必要設備，並完成調整與教學。',
    fitReasons: l2Fit,
    // 一般待確認項目中，已由 L2 專屬說明涵蓋的同一設備不重複列出
    pendingChecks: [...l2Pending, ...generalPending.filter((p) => !l2Pending.some((x) => x.includes(`「${p.split('：')[0]}」`)))],
    adjustments: l2Adjust,
    lines: l2Lines,
    outcomes: l2Outcomes,
    limitations: l2Limits,
    targets: l2Targets,
    manualSpecialist: false,
    specialistReason: '',
    edited: false,
  };

  // ── Level 3：只有存在實際更新需求時才提供，且須專員確認 ──
  const reviews = reviewTexts(f);
  if (f.updateNeeded.length === 0) {
    const l3: Plan = {
      level: 3,
      availability: 'not_recommended',
      title: '目前不建議更新設備',
      summary: '盤點中的既有設備沒有記錄到異常，目前沒有需要更新設備的理由。建議先從 Level 1 或 Level 2 開始。',
      fitReasons: [
        '盤點未發現運作異常、需要更新的設備，不建議為了更新而更新',
        ...(reviews.length ? ['部分設備使用年數較長或狀況不確定，僅列為到府檢視項目（見下方）'] : []),
      ],
      pendingChecks: reviews,
      adjustments: ['暫不更新設備；先執行 Level 1 或 Level 2 的調整'],
      lines: [],
      outcomes: ['避免不必要的設備支出'],
      limitations: ['若到府檢視或日後使用發現設備異常，可重新評估；屆時更新方案須由專員確認後才能進行'],
      targets: [],
      manualSpecialist: false,
      specialistReason: '',
      edited: false,
    };
    return [l1, l2, l3];
  }

  const updatesAC = f.updateNeeded.some((d) => d.category === '冷氣');
  const updatesFan = f.updateNeeded.some((d) => d.category === '循環扇');
  const l3Lines: PlanLine[] = l2Lines.filter((l) => !(updatesFan && l.catalogId === 'HW-FAN'));
  let l3Adjust: string[] = [...l2Adjust];
  let l3Targets: AcceptanceTarget[] = [...l2Targets];
  const l3Outcomes = [...l2Outcomes];
  if (updatesAC) {
    l3Lines.push(line('HW-AC'), line('IN-AC'));
    l3Adjust = l3Adjust.filter((a) => !a.startsWith('冷氣') && !a.startsWith('設定冷氣'));
    l3Adjust.unshift('經專員到府確認確有更新需要後，更新冷氣並設定為 26–27°C 自動運轉與定時，附大字操作卡');
    l3Targets = l3Targets.filter((t) => t.id !== 'T-OP-1');
    l3Targets.push(target('T-OP-6', 'operation', '顧客可使用新冷氣遙控器完成開機、溫度設定與定時（可看大字操作卡）'));
    l3Outcomes.push('解決既有冷氣異常的問題，操作方式更一致');
  }
  if (updatesFan) {
    l3Lines.push(line('HW-FAN'));
    l3Adjust.push('更換有異常的循環扇為低噪音 DC 循環扇，搭配大按鍵遙控器');
    if (!l3Targets.some((t) => t.id === 'T-OP-7'))
      l3Targets.push(target('T-OP-7', 'operation', '顧客可用大按鍵遙控器調整新循環扇的風量與擺頭'));
    l3Outcomes.push('解決既有循環扇異常的問題');
  }
  const names = f.updateNeeded.map((d) => `${d.name}（${ageText(d)}，盤點紀錄有異常）`).join('、');
  const l3Limits = [
    '設備更新涉及管線、電源或安裝位置，須由專員到府評估後另行正式報價',
    ...(f.budgetNone || f.budgetSmall ? ['此方案金額超出顧客目前預算設定，僅供比較'] : []),
    GENERIC_LIMIT,
  ];

  const l3: Plan = {
    level: 3,
    availability: 'available',
    title: '確認有更新需要後，更新設備並整體規劃',
    summary: '針對盤點中記錄有異常的設備，經專員確認確有更新需要後再更新，同時補上遮陽與照明，一次規劃完整情境。',
    fitReasons: [`${names} 存在實際更新需求`, '須由專員到府確認：設備是否可維修，或確實需要更新'],
    pendingChecks: ['專員到府確認設備異常的原因，若可維修則改回 Level 1／Level 2', ...l2.pendingChecks, ...reviews.filter((r) => !l2.pendingChecks.includes(r))],
    adjustments: l3Adjust,
    lines: l3Lines,
    outcomes: l3Outcomes,
    limitations: l3Limits,
    targets: l3Targets,
    // 設備更新一律須專員確認
    manualSpecialist: true,
    specialistReason: '設備更新須經專員確認確有更新需要',
    edited: false,
  };

  return [l1, l2, l3];
}

/** 簡易字串雜湊，用於比對需求／盤點是否在產生方案後被修改 */
export function basisSignature(needs: Needs, inv: Inventory): string {
  // 阻擋條件標記不影響方案內容，不列入比對（避免技師標記後方案被誤判為過期）
  const s = JSON.stringify({ needs, inv }, (k, v) => (k === 'blocking' ? undefined : v));
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
