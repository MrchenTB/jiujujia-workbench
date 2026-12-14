// ──────────────────────────────────────────────
// 本地資料保存：以 localStorage 保存所有案件（無伺服器、無登入）
// ──────────────────────────────────────────────
import { useSyncExternalStore } from 'react';
import type { ServiceCase } from '../domain/types';
import { buildSeedCases } from '../data/seed';

// v2：Phase 3.2 收費架構、建置前紀錄、關鍵條件與結構化回訪（舊版 v1 資料不相容，會回到示範資料）
export const STORAGE_KEY = 'jiujujia-workbench/v2';

/** 舊版（v1.0）資料的 key：格式不相容，不做資料轉移 */
export const LEGACY_STORAGE_KEYS = ['jiujujia-workbench/v1'];
const LEGACY_NOTICE_DISMISSED = 'jiujujia-workbench/legacy-notice-dismissed';

export interface KV {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

interface Persisted {
  version: 2;
  cases: ServiceCase[];
}

export function loadCases(storage: KV | undefined): ServiceCase[] {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (raw) {
      const data = JSON.parse(raw) as Persisted;
      if (data.version === 2 && Array.isArray(data.cases)) return data.cases;
    }
  } catch {
    /* 資料毀損時回到示範資料 */
  }
  return buildSeedCases();
}

export function saveCases(storage: KV | undefined, cases: ServiceCase[]) {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify({ version: 2, cases } satisfies Persisted));
  } catch {
    /* 儲存空間不足時忽略（原型） */
  }
}

const storage: KV | undefined = typeof window !== 'undefined' ? window.localStorage : undefined;

/** 是否偵測到不相容的舊版資料（且使用者尚未關閉提醒） */
export function hasLegacyData(kv: KV | undefined): boolean {
  try {
    return !!kv && !kv.getItem(LEGACY_NOTICE_DISMISSED) && LEGACY_STORAGE_KEYS.some((k) => kv.getItem(k) !== null);
  } catch {
    return false;
  }
}
export const legacyNotice = {
  show: () => hasLegacyData(storage),
  dismiss: () => {
    try {
      storage?.setItem(LEGACY_NOTICE_DISMISSED, '1');
    } catch {
      /* 忽略 */
    }
  },
};

let cases: ServiceCase[] = loadCases(storage);
saveCases(storage, cases);
const listeners = new Set<() => void>();

function emit() {
  saveCases(storage, cases);
  listeners.forEach((l) => l());
}

export const store = {
  getCases: () => cases,
  getCase: (id: string) => cases.find((c) => c.id === id),
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  upsert(c: ServiceCase) {
    const i = cases.findIndex((x) => x.id === c.id);
    cases = i >= 0 ? cases.map((x) => (x.id === c.id ? c : x)) : [c, ...cases];
    emit();
  },
  remove(id: string) {
    cases = cases.filter((c) => c.id !== id);
    emit();
  },
  resetDemo() {
    cases = buildSeedCases();
    emit();
  },
};

// 跨分頁同步（例如：門市平板與技師視圖同時開啟）
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY) {
      cases = loadCases(storage);
      listeners.forEach((l) => l());
    }
  });
}

export function useCases(): ServiceCase[] {
  return useSyncExternalStore(store.subscribe, store.getCases);
}

export function useCase(id: string): ServiceCase | undefined {
  const all = useCases();
  return all.find((c) => c.id === id);
}
