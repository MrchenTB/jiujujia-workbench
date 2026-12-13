// ──────────────────────────────────────────────
// 規則式示範推薦引擎
// ※ 僅依顧問輸入之需求與盤點資料，以固定規則產生三個改善層級的「建議草案」。
// ※ 不進行任何真實品牌相容性檢測或環境診斷驗證；顧問可自由修改。
// ──────────────────────────────────────────────
import type { AcceptanceTarget, Device, Inventory, Needs, Plan, PlanLine } from './types';
import { getCatalogItem } from '../data/pricing';

export const ENGINE_DISCLAIMER =
  '本建議由規則式示範邏輯產生，未完成真實品牌相容性或環境診斷驗證，請顧問依現場狀況調整。';

const GENERIC_LIMIT = '本方案為規則式示範推薦，設備相容性與環境條件須經到府確認，不保證所有設備皆可互通。';

function line(catalogId: string, qty = 1): PlanLine {
  const item = getCatalogItem(catalogId);
  if (!item) throw new Error('Unknown catalog item ' + catalogId);
  return { id: `${catalogId}-${qty}`, catalogId, name: item.name, qty, kind: item.kind };
}

function target(id: string, type: AcceptanceTarget['type'], text: string): AcceptanceTarget {
  return { id, type, text };
}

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

  const acNeedsUpdate = ac.filter((d) => d.condition === 'abnormal' || (typeof d.ageYears === 'number' && d.ageYears >= 10));
  const fanNeedsUpdate = fans.filter((d) => d.condition === 'abnormal' || (typeof d.ageYears === 'number' && d.ageYears >= 8));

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
    hasAC: ac.length > 0,
    hasFan: fans.length > 0,
    hasLight: lights.length > 0,
    hasShade: shades.length > 0,
    noDrill,
    acNeedsUpdate,
    fanNeedsUpdate,
    readingSpace: needs.spaces[0]?.space ?? '閱讀區',
  };
}

export function recommendPlans(needs: Needs, inv: Inventory): Plan[] {
  const f = deriveFacts(needs, inv);
  const space = f.readingSpace;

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
    baseTargets.push(target('T-LIFE-1', 'life', `${slot}閱讀時，${space}閱讀位置沒有陽光直射書頁、沒有明顯刺眼`));
  if (needs.goals.includes('舒服地午睡休息') || f.acTooCold)
    baseTargets.push(target('T-LIFE-4', 'life', '休息或午睡時不被冷氣或風扇直吹，不覺得太冷（顧客主觀確認）'));
  baseTargets.push(target('T-LIFE-2', 'life', `顧客在${slot}使用${space}時，自評體感為「舒適」或「尚可」`));
  const baseOps: AcceptanceTarget[] = [];
  if (f.hasAC) baseOps.push(target('T-OP-1', 'operation', '顧客不看說明，可自行開啟冷氣並設定為建議溫度'));
  if (f.hasFan) baseOps.push(target('T-OP-2', 'operation', '顧客可自行調整循環扇的風向與風量'));
  baseOps.push(target('T-OP-3', 'operation', '顧客可依大字操作卡，獨立完成一次「午後使用流程」'));

  // ── Level 1 ──
  const l1: Plan = {
    level: 1,
    title: '把現有設備用得更好',
    summary: '不需購買新設備。調整冷氣設定、循環扇位置與閱讀環境，並教會固定操作流程。',
    adjustments: [...baseAdjust],
    lines: [line('SV-VISIT'), line('SV-TEACH')],
    outcomes: [
      '不增加硬體支出，先改善部分悶熱與刺眼情況',
      '冷氣搭配循環扇，減少把冷氣開很低的情形',
      '操作簡化為固定三步驟，可自己完成',
    ],
    limitations: [
      f.westSun ? '西曬熱度仍會從窗戶進入，改善幅度有限，依現場狀況而定' : '改善幅度依現場狀況而定',
      '既有窗簾的遮光與隔熱效果需到府確認',
      GENERIC_LIMIT,
    ],
    targets: [...baseTargets, ...baseOps],
    manualSpecialist: false,
    specialistReason: '',
    edited: false,
  };

  // ── Level 2 ──
  const l2Lines: PlanLine[] = [];
  const addsShade = f.westSun || f.glare;
  const l2Adjust: string[] = addsShade ? without('shade') : [...baseAdjust];
  const l2Targets: AcceptanceTarget[] = [...baseTargets, ...baseOps];
  const l2Limits: string[] = [];
  const l2Outcomes: string[] = [];

  if (f.westSun || f.glare) {
    if (f.noDrill) {
      l2Lines.push(line('HW-FILM'), line('SV-MEASURE'));
      l2Adjust.unshift('西向窗戶加貼隔熱膜（住家不便鑽孔，改採免鑽孔方案）');
      l2Targets.push(target('T-LIFE-3', 'life', '午後窗邊不再有明顯熱輻射與刺眼感（顧客主觀確認）'));
    } else {
      l2Lines.push(line('HW-BLIND'), line('SV-MEASURE'));
      l2Adjust.unshift('西向窗戶加裝隔熱遮光捲簾，午後可視需要半放或全放');
      l2Targets.push(target('T-OP-4', 'operation', '顧客可自行升降隔熱捲簾，並調整到適合閱讀的高度'));
      l2Limits.push('捲簾尺寸須到府丈量確認，實際價格可能調整');
    }
    l2Outcomes.push('午後直射陽光明顯減少，窗邊熱度與刺眼感降低');
  }
  if (f.dimReading) {
    l2Lines.push(line('HW-LAMP'), line('SV-LIGHT'));
    l2Adjust.push('閱讀椅旁設置可調亮度色溫的閱讀燈，拉簾後仍有穩定光線');
    l2Targets.push(target('T-OP-5', 'operation', '顧客可自行開關閱讀燈並調整亮度'));
    l2Outcomes.push('拉上捲簾後仍有柔和、不刺眼的閱讀光線');
  }
  if (f.wantsSchedule && f.hasFan) {
    l2Lines.push(line('HW-PLUG'));
    l2Adjust.push('循環扇接上實體按鍵定時插座，午後固定時段自動運作');
    l2Outcomes.push('循環扇可依固定時間自動開關，不需使用手機');
  }
  if (!l2Lines.some((l) => l.kind === 'hardware')) {
    // 沒有遮陽／照明需求時，以最相關的單一設備做局部升級
    if ((f.acTooCold || f.stuffy || f.noise) && f.hasFan) {
      l2Lines.push(line('HW-FAN'));
      l2Adjust.push('以低噪音 DC 循環扇取代直吹型風扇，搭配冷氣溫和循環');
      l2Targets.push(target('T-OP-7', 'operation', '顧客可用大按鍵遙控器調整新循環扇的風量與擺頭'));
      l2Outcomes.push('空氣流動更溫和，冷氣不必開太低');
    } else if (f.hasFan) {
      l2Lines.push(line('HW-PLUG'));
      l2Adjust.push('風扇接上實體按鍵定時插座，固定時段自動運作');
      l2Outcomes.push('不用記得開關，固定時間自動運作');
    } else {
      l2Lines.push(line('HW-LAMP'), line('SV-LIGHT'));
      l2Adjust.push('常用座位旁設置可調亮度色溫的燈具');
      l2Outcomes.push('常用座位有穩定、不刺眼的光線');
    }
  }
  l2Lines.push(line('SV-VISIT'), line('SV-TEACH'));
  if (l2Outcomes.length === 0) l2Outcomes.push('針對最主要的困擾補強，局部改善生活情境');
  l2Limits.push('隔熱與遮光效果依窗戶材質與朝向而異，不保證特定降溫幅度');
  if (f.budgetNone) l2Limits.push('此方案需增購設備，超出顧客「暫不增購設備」的設定，僅供比較');
  l2Limits.push(GENERIC_LIMIT);

  const l2: Plan = {
    level: 2,
    title: '保留冷氣，補上遮陽與照明',
    summary: '保留現有冷氣與循環扇，針對西曬與閱讀光線補上必要設備，並完成調整與教學。',
    adjustments: l2Adjust,
    lines: l2Lines,
    outcomes: l2Outcomes,
    limitations: l2Limits,
    targets: l2Targets,
    manualSpecialist: false,
    specialistReason: '',
    edited: false,
  };

  // ── Level 3 ──
  const l3Lines: PlanLine[] = l2Lines.filter((l) => l.kind === 'hardware' || l.catalogId === 'SV-MEASURE' || l.catalogId === 'SV-LIGHT');
  const l3Adjust: string[] = l2Adjust.filter((a) => !a.startsWith('冷氣') && !a.startsWith('設定冷氣'));
  const l3Limits: string[] = [];
  const l3Targets: AcceptanceTarget[] = l2Targets.filter((t) => t.id !== 'T-OP-1');
  const necessary = f.acNeedsUpdate.length > 0 || f.fanNeedsUpdate.length > 0;

  l3Lines.push(line('HW-AC'), line('SV-ACINSTALL'));
  l3Adjust.unshift('經專員到府評估後，更新冷氣並設定為 26–27°C 自動運轉與定時，附大字操作卡');
  l3Targets.push(target('T-OP-6', 'operation', '顧客可使用新冷氣遙控器完成開機、溫度設定與定時'));
  if ((f.fanNeedsUpdate.length > 0 || f.noise) && !l3Lines.some((l) => l.catalogId === 'HW-FAN')) {
    l3Lines.push(line('HW-FAN'));
    l3Adjust.push('更換為低噪音 DC 循環扇，搭配大按鍵遙控器');
  }
  l3Lines.push(line('SV-VISIT'), line('SV-TEACH'));

  if (necessary) {
    const names = [...f.acNeedsUpdate, ...f.fanNeedsUpdate]
      .map((d) => `${d.name}（${d.ageYears === '' ? '年份未知' : d.ageYears + ' 年'}，${d.condition === 'abnormal' ? '有異常' : '使用年限較長'}）`)
      .join('、');
    l3Limits.push(`盤點顯示 ${names} 可能需要更新，仍須專員到府評估確認`);
  } else {
    l3Limits.push('盤點顯示既有冷氣與循環扇運作正常，目前沒有更新必要；僅在專員評估確認有必要時才建議');
  }
  l3Limits.push('設備更新涉及管線、電源與室外機位置，須由專員到府評估後另行正式報價');
  if (f.budgetNone || f.budgetSmall) l3Limits.push('此方案金額超出顧客目前預算設定，僅供比較');
  l3Limits.push(GENERIC_LIMIT);

  const l3: Plan = {
    level: 3,
    title: '評估後更新設備並整體規劃',
    summary: '在專員評估確認必要時更新冷氣等設備，同時補上遮陽與照明，一次規劃完整午後情境。',
    adjustments: l3Adjust,
    lines: l3Lines,
    outcomes: ['冷氣效率與操作方式一致，操作更直覺', '遮陽、照明與空調一次規劃到位', ...(necessary ? ['解決既有設備老舊或異常的問題'] : [])],
    limitations: l3Limits,
    targets: l3Targets,
    manualSpecialist: false,
    specialistReason: '',
    edited: false,
  };

  return [l1, l2, l3];
}

/** 簡易字串雜湊，用於比對需求／盤點是否在產生方案後被修改 */
export function basisSignature(needs: Needs, inv: Inventory): string {
  const s = JSON.stringify({ needs, inv });
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
