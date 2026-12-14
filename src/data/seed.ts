// ──────────────────────────────────────────────
// 虛構示範資料
// 所有顧客、門市與人員皆為虛構，並非真實使用者訪談或實測成果。
// ──────────────────────────────────────────────
import type { Inventory, Needs, ServiceCase } from '../domain/types';
import {
  completeCase,
  confirmSelection,
  createCase,
  generatePlans,
  SCOPE_CHECKS,
  saveInventory,
  saveNeeds,
  startBuild,
  submitAcceptance,
  addFollowUp,
  defaultBaseline,
  saveBaseline,
  uid,
} from '../domain/caseLogic';

export const DEMO_NOTICE = '虛構示範案例｜非真實使用者訪談或實測成果';
export const DEMO_STORE = '示範門市（虛構）';

export function linNeeds(): Needs {
  return {
    goals: ['午後舒適閱讀', '舒服地午睡休息', '設備操作更簡單'],
    goalNote: '剛退休，想在午後安心看書、小睡一下，不想每次都請先生幫忙調冷氣。',
    spaces: [
      { id: uid('sp'), space: '客廳', timeSlots: ['午後 (13–16 時)'], activity: '閱讀、喝茶' },
      { id: uid('sp'), space: '主臥室', timeSlots: ['中午'], activity: '偶爾午睡 30 分鐘' },
    ],
    painPoints: ['午後西曬', '室內悶熱', '陽光刺眼', '遙控器按鍵太多、看不清楚'],
    painNote: '下午兩點後窗邊很熱、書頁反光；冷氣遙控器字太小，常按錯。',
    currentSolutions: ['拉上窗簾', '把冷氣開得很低', '請家人幫忙操作'],
    solutionNote: '窗簾拉上後太暗又要開大燈；冷氣開 22°C 會覺得冷。',
    operationPrefs: ['實體按鍵／遙控器', '大字操作說明', '固定時間自動運作'],
    habits: '午餐後約 13:30–16:30 在客廳閱讀，偶爾小睡；平常不太使用手機 App。',
    budget: 'under10k',
    budgetNote: '希望先從不花錢的方式開始，必要時可小額添購。',
  };
}

export function linInventory(): Inventory {
  return {
    devices: [
      {
        id: uid('dev'),
        category: '冷氣',
        name: '客廳分離式冷氣',
        location: '客廳',
        ageYears: 8,
        condition: 'normal',
        controlMethod: '原廠遙控器（按鍵多、字小）',
        verify: 'confirmed',
        note: '顧客表示運作正常，習慣開 22°C',
      },
      {
        id: uid('dev'),
        category: '循環扇',
        name: '循環扇',
        location: '客廳沙發旁',
        ageYears: 4,
        condition: 'normal',
        controlMethod: '機身按鍵',
        verify: 'confirmed',
        note: '目前直吹人',
      },
      {
        id: uid('dev'),
        category: '照明',
        name: '客廳吸頂燈',
        location: '客廳',
        ageYears: 6,
        condition: 'normal',
        controlMethod: '牆面開關',
        verify: 'confirmed',
        note: '',
      },
      {
        id: uid('dev'),
        category: '窗簾遮陽',
        name: '薄款布窗簾',
        location: '客廳西側落地窗',
        ageYears: '',
        condition: 'unknown',
        controlMethod: '手拉',
        verify: 'pending',
        note: '遮光程度不確定，需到府確認',
      },
    ],
    environment: [
      { id: uid('env'), label: '主要空間窗戶朝向', value: '客廳為西向落地窗', verify: 'confirmed', note: '顧客口述' },
      { id: uid('env'), label: '午後日照情形', value: '約 14:00–17:00 陽光直射窗邊與閱讀椅', verify: 'confirmed', note: '顧客口述' },
      { id: uid('env'), label: '窗戶尺寸', value: '約寬 180 × 高 210 cm（顧客估計）', verify: 'pending', note: '需到府丈量' },
      { id: uid('env'), label: '牆面是否可鑽孔', value: '自有住宅，可鑽孔', verify: 'pending', note: '需避開管線' },
      { id: uid('env'), label: '閱讀區附近插座', value: '閱讀椅右側牆面 1 組', verify: 'confirmed', note: '' },
      { id: uid('env'), label: '冷氣室外機位置與管線', value: '顧客不清楚', verify: 'specialist', note: '若評估更新冷氣，需專員到府' },
    ],
  };
}

function wangCase(): ServiceCase {
  let c = createCase({
    id: 'LC-2026-0002',
    customer: { name: '王先生（虛構）', age: 71, household: '獨居，子女住附近', district: '示範市示範區', contactNote: '白天方便聯絡' },
    consultant: '示範顧問 A',
    store: DEMO_STORE,
    isDemo: true,
  });
  c = saveNeeds(c, {
    goals: ['舒服地午睡休息', '設備操作更簡單'],
    goalNote: '午睡時常被冷氣吹醒。',
    spaces: [{ id: uid('sp'), space: '主臥室', timeSlots: ['中午'], activity: '午睡' }],
    painPoints: ['冷氣太冷或吹得不均', '遙控器按鍵太多、看不清楚'],
    painNote: '',
    currentSolutions: ['暫時忍耐'],
    solutionNote: '',
    operationPrefs: ['實體按鍵／遙控器', '大字操作說明'],
    habits: '12:30–14:00 午睡',
    budget: 'none',
    budgetNote: '',
  });
  c = saveInventory(c, {
    devices: [
      { id: uid('dev'), category: '冷氣', name: '主臥分離式冷氣', location: '主臥室', ageYears: 5, condition: 'normal', controlMethod: '遙控器', verify: 'confirmed', note: '' },
      { id: uid('dev'), category: '循環扇', name: '立扇', location: '主臥室', ageYears: 3, condition: 'normal', controlMethod: '機身按鍵', verify: 'confirmed', note: '' },
    ],
    environment: [{ id: uid('env'), label: '主要空間窗戶朝向', value: '北向', verify: 'confirmed', note: '' }],
  });
  c = generatePlans(c);
  const checks = Object.fromEntries(SCOPE_CHECKS.map((s) => [s.key, true]));
  c = confirmSelection(c, 1, checks, '王先生');
  c = saveBaseline(c, {
    ...defaultBaseline(c),
    situation: '午睡時冷氣直吹，常被吹醒；遙控器字小常按錯。（示範內容）',
    comfortBefore: 2,
    agreedGoals: ['午睡時不被冷氣直吹、不覺得太冷', '自己能設定冷氣定時'],
    customerAgreed: '王先生',
  });
  c = startBuild(c, '示範技師 B', '2026-11-20');
  c = { ...c, build: { ...c.build, tasks: c.build.tasks.map((t) => ({ ...t, state: 'done' as const })) } };
  const plan = c.plans![0];
  c = submitAcceptance(c, {
    inspector: '示範技師 B',
    customerComment: '午睡不會再被吹醒了。（示範內容）',
    checks: plan.targets.map((t) => ({ targetId: t.id, result: 'pass' as const, note: '' })),
    comfortAfter: 4,
    improvement: 'clear',
    observation: '技師在場時顧客實際午睡位置無直吹氣流（現場觀察，非儀器量測）',
    autonomy: 'with_aid',
    aids: '床頭大字操作卡',
    failReasons: [],
    followAction: 'none',
    followNote: '',
  });
  c = completeCase(c);
  c = addFollowUp(c, {
    at: new Date().toISOString().slice(0, 10),
    checkpoint: 'D7',
    method: '電話',
    stillUsing: 'yes',
    canOperate: 'with_aid',
    painPersists: 'no',
    summary: '使用狀況良好，看床頭操作卡可自行設定定時。（示範內容）',
    nextStep: 'none',
    newNeeds: '',
  });
  return c;
}

export function buildSeedCases(): ServiceCase[] {
  const lin = createCase({
    id: 'LC-2026-0001',
    customer: {
      name: '林女士（虛構）',
      age: 64,
      household: '近期退休，與配偶同住',
      district: '示範市示範區',
      contactNote: '偏好電話聯絡，平日下午方便',
    },
    consultant: '示範顧問 A',
    store: DEMO_STORE,
    isDemo: true,
  });
  let linCase = saveNeeds(lin, linNeeds());
  linCase = saveInventory(linCase, linInventory());
  linCase = { ...linCase, history: [...linCase.history.slice(0, 1), { at: linCase.updatedAt, text: '門市預先完成需求訪談與盤點紀錄（示範資料）' }] };

  const chen = createCase({
    id: 'LC-2026-0003',
    customer: { name: '陳女士（虛構）', age: 68, household: '與女兒同住', district: '示範市示範區', contactNote: '' },
    consultant: '示範顧問 C',
    store: DEMO_STORE,
    isDemo: true,
  });

  return [linCase, wangCase(), chen];
}
