import { useState } from 'react';
import type { Autonomy, FollowCheckpoint, FollowNextStep, FollowUp, RemedyType, ServiceCase, Tri } from '../domain/types';
import { FlowError, addFollowUp, createUpdateCase, nextCaseId, remoteRemedyStatus } from '../domain/caseLogic';
import { AFTERCARE_POLICY } from '../data/pricing';
import { AUTONOMY_LABEL, CHECKPOINT_LABEL, NEXT_STEP_LABEL, REMEDY_LABEL, TRI_PAIN, TRI_USING } from '../data/options';
import { Field, Notice, toast } from '../components/ui';
import { store, useCases } from '../state/store';
import { go } from '../state/router';

const METHODS: FollowUp['method'][] = ['電話', '到府', '門市', '訊息'];

function Seg<T extends string>(props: { options: Record<T, string>; value: T | ''; onChange: (v: T) => void; testId: string }) {
  return (
    <div className="seg sm wrap" data-testid={props.testId}>
      {(Object.keys(props.options) as T[]).map((k) => (
        <button key={k} type="button" className={'seg-btn' + (props.value === k ? ' on' : '')} onClick={() => props.onChange(k)} data-value={k}>
          {props.options[k]}
        </button>
      ))}
    </div>
  );
}

export function FollowTab({ c }: { c: ServiceCase }) {
  const all = useCases();
  const children = all.filter((x) => x.parentId === c.id);
  const open = c.status === 'completed' || c.status === 'following';
  const has = (cp: FollowCheckpoint) => c.followUps.some((f) => f.checkpoint === cp);
  const [at, setAt] = useState(new Date().toISOString().slice(0, 10));
  const [checkpoint, setCheckpoint] = useState<FollowCheckpoint>(has('D7') ? (has('D30') ? 'other' : 'D30') : 'D7');
  const [method, setMethod] = useState<FollowUp['method']>('電話');
  const [stillUsing, setStillUsing] = useState<Tri | ''>('');
  const [canOperate, setCanOperate] = useState<Autonomy | ''>('');
  const [painPersists, setPainPersists] = useState<Tri | ''>('');
  const [summary, setSummary] = useState('');
  const [nextStep, setNextStep] = useState<FollowNextStep>('none');
  const [remedyType, setRemedyType] = useState<RemedyType | ''>('');
  const [newNeeds, setNewNeeds] = useState('');
  const [err, setErr] = useState('');
  const remote = remoteRemedyStatus(c, at);

  const save = () => {
    if (!stillUsing || !canOperate || !painPersists) return setErr('請完成「是否仍持續使用」、「能否自主操作」與「原生活困擾是否仍存在」');
    let next: ServiceCase;
    try {
      next = addFollowUp(c, {
        at,
        checkpoint,
        method,
        stillUsing,
        canOperate,
        painPersists,
        summary: summary.trim(),
        nextStep,
        remedyType: remedyType || undefined,
        newNeeds: newNeeds.trim(),
      });
    } catch (e) {
      if (e instanceof FlowError) return setErr(e.message);
      throw e;
    }
    if (nextStep === 'update') {
      const id = nextCaseId(store.getCases());
      const child = createUpdateCase(next, id, newNeeds.trim());
      next = { ...next, history: [...next.history, { at: child.createdAt, text: `建立情境更新案件 ${id}（依需求另行報價）` }] };
      store.upsert(next);
      store.upsert(child);
      toast(`已建立情境更新案件 ${id}`);
      go(`case/${id}/needs`);
      return;
    }
    store.upsert(next);
    setSummary('');
    setNewNeeds('');
    setStillUsing('');
    setCanOperate('');
    setPainPersists('');
    setNextStep('none');
    setRemedyType('');
    setCheckpoint(checkpoint === 'D7' ? 'D30' : 'other');
    setErr('');
    toast('已新增回訪紀錄');
  };

  return (
    <div className="tab-body">
      <section className="card section aftercare" data-testid="aftercare-policy">
        <h3>售後服務範圍</h3>
        <div className="grid2">
          <div>
            <strong>建置服務包含</strong>
            <ul>
              {AFTERCARE_POLICY.included.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </div>
          <div>
            <strong>另行評估與報價</strong>
            <p className="small">{AFTERCARE_POLICY.extra}</p>
            <strong>原服務未履行之補救</strong>
            <p className="small">{AFTERCARE_POLICY.serviceGap}</p>
          </div>
        </div>
        {c.completedAt && (
          <p className="small muted" data-testid="remote-status">
            遠端補救：已使用 {remote.used}／{AFTERCARE_POLICY.remoteRemedyTimes} 次・驗收完成後第 {remote.days} 天
            {remote.withinWindow ? '' : '（已超過 30 天）'}
          </p>
        )}
      </section>
      {!open && <Notice kind="warn">案件驗收通過並標示完成後，才能建立回訪紀錄。</Notice>}

      <section className="card section">
        <header className="section-head">
          <h3>回訪紀錄</h3>
          <span className="small">
            <span className={'badge ' + (has('D7') ? 'ok' : 'muted')} data-testid="cp-D7">
              第 7 天：{has('D7') ? '已完成' : '未完成'}
            </span>{' '}
            <span className={'badge ' + (has('D30') ? 'ok' : 'muted')} data-testid="cp-D30">
              第 30 天：{has('D30') ? '已完成' : '未完成'}
            </span>
          </span>
        </header>
        <ul className="logs">
          {c.followUps.map((f) => (
            <li key={f.id} data-testid="followup">
              <span className="muted small">
                {f.at}・<strong>{CHECKPOINT_LABEL[f.checkpoint]}</strong>・{f.method}回訪
              </span>
              <div className="fu-grid small">
                <span>使用：{TRI_USING[f.stillUsing]}</span>
                <span>自主操作：{AUTONOMY_LABEL[f.canOperate]}</span>
                <span>原困擾：{TRI_PAIN[f.painPersists]}</span>
                <span>
                  後續：{NEXT_STEP_LABEL[f.nextStep]}
                  {f.remedyType && `（${REMEDY_LABEL[f.remedyType]}）`}
                </span>
              </div>
              <div>{f.summary}</div>
              {f.newNeeds && (
                <div className="small">
                  新需求：{f.newNeeds}
                  {f.nextStep === 'update' && <span className="badge red">已建立情境更新</span>}
                </div>
              )}
            </li>
          ))}
          {c.followUps.length === 0 && <li className="muted small">尚無回訪紀錄</li>}
        </ul>
        {children.length > 0 && (
          <div className="small">
            相關情境更新案件：
            {children.map((ch) => (
              <button key={ch.id} className="link" onClick={() => go(`case/${ch.id}/needs`)}>
                {ch.id}
              </button>
            ))}
          </div>
        )}
      </section>

      {open && (
        <section className="card section" data-testid="fu-form">
          <h3>新增回訪</h3>
          <div className="grid3">
            <Field label="追蹤時間點">
              <select value={checkpoint} onChange={(e) => setCheckpoint(e.target.value as FollowCheckpoint)} data-testid="fu-checkpoint">
                {(Object.keys(CHECKPOINT_LABEL) as FollowCheckpoint[]).map((k) => (
                  <option key={k} value={k}>
                    {CHECKPOINT_LABEL[k]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="日期">
              <input type="date" value={at} onChange={(e) => setAt(e.target.value)} data-testid="fu-date" />
            </Field>
            <Field label="方式">
              <select value={method} onChange={(e) => setMethod(e.target.value as FollowUp['method'])}>
                {METHODS.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </Field>
          </div>
          <div className="fu-questions">
            <div className="field">
              <span className="field-label">是否仍持續使用</span>
              <Seg options={TRI_USING} value={stillUsing} onChange={setStillUsing} testId="fu-using" />
            </div>
            <div className="field">
              <span className="field-label">是否能自主操作</span>
              <Seg options={AUTONOMY_LABEL} value={canOperate} onChange={setCanOperate} testId="fu-operate" />
            </div>
            <div className="field">
              <span className="field-label">原生活困擾是否仍存在</span>
              <Seg options={TRI_PAIN} value={painPersists} onChange={setPainPersists} testId="fu-pain" />
            </div>
          </div>
          <Field label="回訪摘要">
            <textarea rows={2} value={summary} onChange={(e) => setSummary(e.target.value)} data-testid="fu-summary" />
          </Field>
          <div className="field">
            <span className="field-label">是否需要補救或建立新的情境更新案件</span>
            <Seg options={NEXT_STEP_LABEL} value={nextStep} onChange={setNextStep} testId="fu-next" />
          </div>
          {nextStep === 'remedy' && (
            <div className="field">
              <span className="field-label">補救類型（區分原服務未履行與新增需求）</span>
              <Seg options={REMEDY_LABEL} value={remedyType} onChange={setRemedyType} testId="fu-remedy" />
            </div>
          )}
          {(nextStep === 'update' || nextStep === 'remedy') && (
            <Field label={nextStep === 'update' ? '新需求（情境更新依需求另行報價）' : '補救內容'} hint="例如：冬天傍晚客廳偏暗、希望調整閱讀燈位置">
              <textarea rows={2} value={newNeeds} onChange={(e) => setNewNeeds(e.target.value)} data-testid="fu-needs" />
            </Field>
          )}
          {err && <div className="error" role="alert">{err}</div>}
          <div className="step-footer">
            <button className="btn primary" onClick={save} data-testid="fu-save">
              {nextStep === 'update' ? '儲存並建立情境更新' : '儲存回訪紀錄'}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
