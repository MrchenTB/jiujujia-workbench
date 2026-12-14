import type { ServiceCase } from '../domain/types';
import { useCase } from '../state/store';
import { go } from '../state/router';
import { criticalStatus, selectedPlan, specialistReasons } from '../domain/caseLogic';
import { BuildAcceptance } from '../components/BuildAcceptance';
import { Notice, StatusBadge, VerifyBadge } from '../components/ui';
import { CONDITION_LABEL, LEVEL_NAME } from '../data/options';
import { DEMO_NOTICE } from '../data/seed';

/** 技師視圖：交接單＋建置工作紀錄＋驗收 */
export function TechPage({ id }: { id: string }) {
  const c = useCase(id);
  if (!c) return <div className="page empty">找不到案件 {id}</div>;
  return (
    <div className="page tech-page">
      <div className="page-head">
        <div>
          <div className="crumb">
            <button className="link" onClick={() => go(`case/${c.id}/build`)}>
              ← 回顧問工作台
            </button>
          </div>
          <h1>
            技師視圖｜{c.customer.name} <StatusBadge status={c.status} />
          </h1>
          <p className="muted small">
            {c.id}
            {c.isDemo && `・${DEMO_NOTICE}`}
          </p>
        </div>
      </div>
      <HandoffSheet c={c} />
      <BuildAcceptance c={c} role="technician" />
    </div>
  );
}

export function HandoffSheet({ c }: { c: ServiceCase }) {
  const plan = selectedPlan(c);
  if (!plan) return <Notice kind="info">顧客尚未確認方案，尚無交接內容。</Notice>;
  const n = c.needs;
  const unverified = [...c.inventory.devices.filter((d) => d.verify !== 'confirmed'), ...c.inventory.environment.filter((e) => e.verify !== 'confirmed')];
  const reasons = specialistReasons(plan);
  const crit = criticalStatus(c);
  return (
    <section className="card section handoff" data-testid="handoff">
      <header className="section-head">
        <h3>顧問 → 技師 交接單</h3>
        <span className="badge red">
          Level {plan.level}｜{LEVEL_NAME[plan.level]}
        </span>
      </header>
      <div className="handoff-grid">
        <div>
          <h4>顧客與生活目標</h4>
          <p>
            <strong>{c.customer.name}</strong>
            {c.customer.age !== '' && `，${c.customer.age} 歲`}，{c.customer.household}
          </p>
          <p>目標：{n.goals.join('、')}</p>
          {n.goalNote && <p className="quote">「{n.goalNote}」</p>}
          <p>使用情境：{n.spaces.map((s) => `${s.space}（${s.timeSlots.join('、')}${s.activity ? '・' + s.activity : ''}）`).join('；')}</p>
          <p>聯絡：{c.customer.contactNote || '—'}</p>
        </div>
        <div>
          <h4>服務時請留意</h4>
          <ul>
            <li>操作偏好：{n.operationPrefs.join('、') || '—'}</li>
            {n.habits && <li>作息：{n.habits}</li>}
            <li>教學時請讓顧客親自操作，不代為操作；可使用顧客自己能獨立使用的大字操作卡，不要求背步驟</li>
            <li>不推薦下載 App；不承諾設備互通；不提供健康相關建議</li>
          </ul>
        </div>
        <div>
          <h4>一般待確認（到府確認，不阻擋建置）（{unverified.length}）</h4>
          <ul className="verify-list">
            {unverified.map((x) => (
              <li key={x.id}>
                <VerifyBadge v={x.verify} /> {'label' in x ? `${x.label}：${x.value || '未記錄'}` : `${x.name}（${x.location}，${CONDITION_LABEL[x.condition]}）`}
                {x.note && <span className="muted small">｜{x.note}</span>}
              </li>
            ))}
            {unverified.length === 0 && <li className="muted">無</li>}
          </ul>
          <h4 className="mt">關鍵條件（未經專業人員確認前不執行相關工作）（{crit.all.length}）</h4>
          <ul className="verify-list" data-testid="handoff-critical">
            {crit.all.map((k) => (
              <li key={k.id}>
                <span className={'badge ' + (crit.confirmedIds.has(k.id) ? 'ok' : 'specialist')}>{crit.confirmedIds.has(k.id) ? '已確認' : '未確認'}</span> 【
                {k.category}】{k.text}（{k.confirmer}）
              </li>
            ))}
            {crit.all.length === 0 && <li className="muted">此方案無關鍵條件</li>}
          </ul>
        </div>
        <div>
          <h4>本次服務範圍</h4>
          <ul>
            {plan.lines.map((l) => (
              <li key={l.id}>
                {l.kind === 'hardware' ? '【設備】' : '【服務】'}
                {l.name} × {l.qty}
              </li>
            ))}
          </ul>
          {reasons.length > 0 && c.selection?.specialistApproval && (
            <p className="small">
              專員確認：{c.selection.specialistApproval.approver}
              {c.selection.specialistApproval.note && `｜${c.selection.specialistApproval.note}`}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
