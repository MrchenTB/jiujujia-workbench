// 共用費用明細（P0-01）：方案卡、確認頁與顧客版生活改善單皆使用同一計算（pricing.ts → planFees）
import type { Plan } from '../domain/types';
import { planFees } from '../domain/caseLogic';
import { formatNTD } from '../data/pricing';

export function FeeRows({ plan, testIdPrefix }: { plan: Plan; testIdPrefix?: string }) {
  const f = planFees(plan);
  if (!f) return null;
  const tid = (k: string) => (testIdPrefix ? `${testIdPrefix}-${k}` : undefined);
  return (
    <>
      <tr>
        <td>生活診斷與規劃費</td>
        <td data-testid={tid('diagnosis')}>{formatNTD(f.diagnosis)}</td>
      </tr>
      <tr>
        <td>情境建置服務費（Level {plan.level}）</td>
        <td data-testid={tid('build')}>{formatNTD(f.build)}</td>
      </tr>
      <tr className="credit">
        <td>診斷費折抵建置服務費</td>
        <td data-testid={tid('credit')}>{formatNTD(-f.credit)}</td>
      </tr>
      <tr>
        <td>硬體費</td>
        <td data-testid={tid('hardware')}>{formatNTD(f.hardware)}</td>
      </tr>
      <tr>
        <td>標準安裝費</td>
        <td data-testid={tid('install')}>{formatNTD(f.install)}</td>
      </tr>
      <tr className="sum">
        <td>最終總金額（含稅，測試價格）</td>
        <td data-testid={tid('total')}>{formatNTD(f.total)}</td>
      </tr>
    </>
  );
}

export function FeeTable({ plan, testIdPrefix, className }: { plan: Plan; testIdPrefix?: string; className?: string }) {
  return (
    <table className={'fee-table ' + (className ?? '')}>
      <tbody>
        <FeeRows plan={plan} testIdPrefix={testIdPrefix} />
      </tbody>
    </table>
  );
}
