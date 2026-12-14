import { useState } from 'react';
import type { Level, ServiceCase } from '../domain/types';
import {
  OUT_OF_SCOPE,
  SCOPE_CHECKS,
  approveSpecialist,
  confirmSelection,
  hasNewHardware,
  isPlansStale,
  isSelectable,
  planFees,
  rejectSpecialist,
  reopenSelection,
  canReplan,
  selectedPlan,
  specialistReasons,
} from '../domain/caseLogic';
import { LEVEL_NAME } from '../data/options';
import { FEE_STEPS, PRICE_DISCLAIMER, formatNTD } from '../data/pricing';
import { FeeTable } from '../components/Fees';
import { Field, Notice, fmtDate, toast } from '../components/ui';
import { store } from '../state/store';
import { go } from '../state/router';

function levelFromHash(): Level | null {
  const m = window.location.hash.match(/level=(\d)/);
  const n = m ? Number(m[1]) : NaN;
  return n === 1 || n === 2 || n === 3 ? n : null;
}

export function ConfirmTab({ c }: { c: ServiceCase }) {
  if (!c.plans) {
    return (
      <div className="tab-body">
        <Notice kind="warn">
          尚未產生方案。<button className="link" onClick={() => go(`case/${c.id}/plans`)}>前往方案比較 →</button>
        </Notice>
      </div>
    );
  }
  if (c.status === 'specialist_review') return <SpecialistPanel c={c} />;
  if (c.selection) return <ConfirmedSummary c={c} />;
  return <SelectForm c={c} />;
}

function SelectForm({ c }: { c: ServiceCase }) {
  const initial = levelFromHash();
  const [level, setLevel] = useState<Level | null>(
    initial && c.plans!.find((p) => p.level === initial && isSelectable(p)) ? initial : null,
  );
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [sign, setSign] = useState('');
  const [err, setErr] = useState('');
  const stale = isPlansStale(c);
  const allChecked = SCOPE_CHECKS.every((s) => checks[s.key]);

  const submit = () => {
    if (!level) return setErr('請先選擇一個方案');
    try {
      const next = confirmSelection(c, level, checks, sign);
      store.upsert(next);
      toast(next.status === 'specialist_review' ? '已送專員確認' : '方案已確認');
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <div className="tab-body">
      {stale && (
        <Notice kind="danger" testId="confirm-blocked">
          需求或盤點已修改，方案需重新調整後才能確認。
          <button className="link" onClick={() => go(`case/${c.id}/plans`)}>前往方案比較 →</button>
        </Notice>
      )}
      <section className="card section">
        <h3>1. 請顧客選擇一個方案</h3>
        <p className="muted small">可以選擇不購買新設備的 Level 1。{PRICE_DISCLAIMER}</p>
        <div className="pick-grid" role="radiogroup">
          {c.plans!.map((p) => {
            const fees = planFees(p);
            const ns = specialistReasons(p).length > 0;
            const ok = isSelectable(p);
            return (
              <button
                key={p.level}
                role="radio"
                aria-checked={level === p.level}
                aria-disabled={!ok}
                disabled={!ok}
                className={'pick card inner' + (level === p.level ? ' on' : '') + (ok ? '' : ' na')}
                onClick={() => ok && setLevel(p.level)}
                data-testid={`pick-${p.level}`}
              >
                <span className="pick-level">Level {p.level}｜{LEVEL_NAME[p.level]}</span>
                <strong>{p.title}</strong>
                {fees ? (
                  <span className="pick-total">總計 {formatNTD(fees.total)}</span>
                ) : (
                  <span className="pick-total muted">目前不建議・不可選擇</span>
                )}
                <span className="pick-badges">
                  {ok && !hasNewHardware(p) && <span className="badge ok">不需增購設備</span>}
                  {ok && ns && <span className="badge specialist">需專員確認</span>}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="card section">
        <h3>2. 與顧客確認服務範圍</h3>
        <div className="scope-grid">
          <div>
            {SCOPE_CHECKS.map((s) => (
              <label key={s.key} className="check">
                <input
                  type="checkbox"
                  checked={!!checks[s.key]}
                  onChange={(e) => setChecks({ ...checks, [s.key]: e.target.checked })}
                  data-testid={`scope-${s.key}`}
                />
                {s.text}
              </label>
            ))}
          </div>
          <div className="out-scope">
            <strong>收費方式（金額皆含稅，測試價格）</strong>
            <ol className="fee-steps">
              {FEE_STEPS.map((f) => (
                <li key={f.title}>
                  <b>{f.title}</b>：{f.text}
                </li>
              ))}
            </ol>
            {level && c.plans!.find((p) => p.level === level) && (
              <FeeTable plan={c.plans!.find((p) => p.level === level)!} testIdPrefix="confirm-fee" />
            )}
            <strong>本服務不包含</strong>
            <ul>
              {OUT_OF_SCOPE.map((o) => (
                <li key={o}>{o}</li>
              ))}
            </ul>
          </div>
        </div>
        <button className="btn sm ghost" onClick={() => setChecks(Object.fromEntries(SCOPE_CHECKS.map((s) => [s.key, true])))}>
          已逐項說明（全部勾選）
        </button>
      </section>

      <section className="card section">
        <h3>3. 顧客確認（模擬）</h3>
        <div className="grid2">
          <Field label="顧客確認姓名" hint="原型以輸入姓名模擬顧客確認，非正式電子簽章">
            <input value={sign} onChange={(e) => setSign(e.target.value)} data-testid="customer-sign" />
          </Field>
        </div>
        {err && <div className="error" role="alert">{err}</div>}
        <div className="step-footer">
          <button className="btn primary lg" disabled={!level || !allChecked || !sign.trim() || stale} onClick={submit} data-testid="confirm-plan">
            確認方案與服務範圍
          </button>
        </div>
      </section>
    </div>
  );
}

function SpecialistPanel({ c }: { c: ServiceCase }) {
  const plan = selectedPlan(c)!;
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  return (
    <div className="tab-body">
      <Notice kind="warn" testId="specialist-pending">
        <div>
          <strong>顧客選擇的 Level {plan.level} 為非標準方案，須經專員確認後才能安排建置。</strong>
          <div className="small">門市顧問不需自行判斷技術可行性，請交由專員評估。</div>
        </div>
      </Notice>
      <section className="card section">
        <h3>專員確認（模擬）</h3>
        <ul>
          {specialistReasons(plan).map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
        <div className="grid2">
          <Field label="專員姓名" required>
            <input value={name} onChange={(e) => setName(e.target.value)} data-testid="specialist-name" />
          </Field>
          <Field label="評估說明">
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="例如：已電話確認管線長度，可標準安裝" data-testid="specialist-note" />
          </Field>
        </div>
        {err && <div className="error">{err}</div>}
        <div className="step-footer">
          <button
            className="btn"
            onClick={() => {
              store.upsert(rejectSpecialist(c, name, note));
              toast('已退回，請重新規劃方案');
              go(`case/${c.id}/plans`);
            }}
          >
            退回重新規劃
          </button>
          <button
            className="btn primary"
            data-testid="specialist-approve"
            onClick={() => {
              try {
                store.upsert(approveSpecialist(c, name, note));
                toast('專員已確認，可安排建置');
              } catch (e) {
                setErr((e as Error).message);
              }
            }}
          >
            確認可執行
          </button>
        </div>
      </section>
    </div>
  );
}

function ConfirmedSummary({ c }: { c: ServiceCase }) {
  const plan = selectedPlan(c)!;
  const s = c.selection!;
  return (
    <div className="tab-body">
      <section className="card section confirmed-box" data-testid="confirmed-summary">
        <h3>顧客已確認方案</h3>
        <div className="kv">
          <div>
            <span>方案</span>
            <strong>
              Level {plan.level}｜{plan.title}
            </strong>
          </div>
          <div>
            <span>費用明細（含稅，測試價格）</span>
            <FeeTable plan={plan} />
          </div>
          <div>
            <span>顧客確認</span>
            <strong>
              {s.customerSign}・{fmtDate(s.confirmedAt)}
            </strong>
          </div>
          {s.specialistApproval && (
            <div>
              <span>專員確認</span>
              <strong>
                {s.specialistApproval.approver}・{fmtDate(s.specialistApproval.at)}
                {s.specialistApproval.note && `（${s.specialistApproval.note}）`}
              </strong>
            </div>
          )}
        </div>
        {isPlansStale(c) && c.status === 'confirmed' && (
          <Notice kind="danger">需求或盤點在確認後有修改，請按「變更方案」重新調整並與顧客確認，才能開始建置。</Notice>
        )}
        <div className="step-footer">
          {canReplan(c) && (
            <button
              className="btn ghost"
              data-testid="reopen-selection"
              onClick={() => {
                if (!confirm('撤回顧客已確認的方案，重新討論？')) return;
                store.upsert(reopenSelection(c));
                toast('已撤回確認，請重新選擇方案');
              }}
            >
              變更方案（重新確認）
            </button>
          )}
          <button className="btn" onClick={() => go(`report/${c.id}`)} data-testid="open-report">
            開啟生活改善單（顧客版）
          </button>
          <button className="btn primary" onClick={() => go(`tech/${c.id}`)} data-testid="open-tech">
            交接技師・開啟技師視圖 →
          </button>
        </div>
      </section>
    </div>
  );
}
