import type { CaseStatus, ServiceCase } from '../domain/types';

export const TABS = [
  { key: 'needs', label: '需求診斷', stage: 1 },
  { key: 'inventory', label: '居家盤點', stage: 2 },
  { key: 'plans', label: '方案比較', stage: 3 },
  { key: 'confirm', label: '方案確認', stage: 3 },
  { key: 'report', label: '生活改善單', stage: 3 },
  { key: 'build', label: '建置與驗收', stage: 4 },
  { key: 'follow', label: '持續追蹤', stage: 6 },
] as const;

export type TabKey = (typeof TABS)[number]['key'];

export const STATUS_TAB: Record<CaseStatus, TabKey> = {
  diagnosis: 'needs',
  inventory: 'inventory',
  planning: 'plans',
  specialist_review: 'confirm',
  confirmed: 'build',
  installing: 'build',
  adjusting: 'build',
  completed: 'follow',
  following: 'follow',
};

export function nextAction(c: ServiceCase): string {
  switch (c.status) {
    case 'diagnosis':
      return '完成生活需求診斷';
    case 'inventory':
      return '盤點居家設備與環境';
    case 'planning':
      return c.plans ? '與顧客比較方案並確認' : '產生三層級改善方案';
    case 'specialist_review':
      return '等待專員確認非標準方案';
    case 'confirmed':
      return '交接技師，安排到府建置';
    case 'installing':
      return '完成建置工作與驗收';
    case 'adjusting':
      return '依驗收結果調整後重新驗收';
    case 'completed':
      return '安排回訪追蹤';
    case 'following':
      return '持續追蹤，視需要更新情境';
  }
}
