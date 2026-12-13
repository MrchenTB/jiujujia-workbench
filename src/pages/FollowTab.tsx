import { useState } from 'react';
import type { FollowUp, ServiceCase } from '../domain/types';
import { addFollowUp, createUpdateCase, nextCaseId } from '../domain/caseLogic';
import { AFTERCARE_POLICY } from '../data/pricing';
import { Field, Notice, toast } from '../components/ui';
import { store, useCases } from '../state/store';
import { go } from '../state/router';

const METHODS: FollowUp['method'][] = ['電話', '到府', '門市', '訊息'];

export function FollowTab({ c }: { c: ServiceCase }) {
  const all = useCases();
  const children = all.filter((x) => x.parentId === c.id);
  const open = c.status === 'completed' || c.status === 'following';
  const [at, setAt] = useState(new Date().toISOString().slice(0, 10));
  const [method, setMethod] = useState<FollowUp['method']>('電話');
  const [summary, setSummary] = useState('');
  const [newNeeds, setNewNeeds] = useState('');
  const [err, setErr] = useState('');

  const save = (update: boolean) => {
    if (!summary.trim()) return setErr('請填寫回訪摘要');
    if (update && !newNeeds.trim()) return setErr('請填寫新需求，才能建立情境更新');
    let next = addFollowUp(c, { at, method, summary: summary.trim(), newNeeds: newNeeds.trim(), action: update ? 'update' : 'none' });
    if (update) {
      const id = nextCaseId(store.getCases());
      const child = createUpdateCase(next, id, newNeeds.trim());
      next = { ...next, history: [...next.history, { at: child.createdAt, text: `建立情境更新案件 ${id}` }] };
      store.upsert(next);
      store.upsert(child);
      toast(`已建立情境更新案件 ${id}`);
      go(`case/${id}/needs`);
      return;
    }
    store.upsert(next);
    setSummary('');
    setNewNeeds('');
    setErr('');
    toast('已新增回訪紀錄');
  };

  return (
    <div className="tab-body">
      <Notice kind="info">售後調整範圍：{AFTERCARE_POLICY.text}</Notice>
      {!open && <Notice kind="warn">案件驗收通過並標示完成後，才能建立回訪紀錄。</Notice>}

      <section className="card section">
        <h3>回訪紀錄</h3>
        <ul className="logs">
          {c.followUps.map((f) => (
            <li key={f.id} data-testid="followup">
              <span className="muted small">
                {f.at}・{f.method}回訪
              </span>
              <div>{f.summary}</div>
              {f.newNeeds && (
                <div className="small">
                  新需求：{f.newNeeds}
                  {f.action === 'update' && <span className="badge red">已建立情境更新</span>}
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
        <section className="card section">
          <h3>新增回訪</h3>
          <div className="grid2">
            <Field label="日期">
              <input type="date" value={at} onChange={(e) => setAt(e.target.value)} />
            </Field>
            <Field label="方式">
              <select value={method} onChange={(e) => setMethod(e.target.value as FollowUp['method'])}>
                {METHODS.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="回訪摘要（使用情況、是否仍能自行操作）">
            <textarea rows={2} value={summary} onChange={(e) => setSummary(e.target.value)} data-testid="fu-summary" />
          </Field>
          <Field label="新需求（選填）" hint="例如：冬天傍晚客廳偏暗、希望調整閱讀燈位置">
            <textarea rows={2} value={newNeeds} onChange={(e) => setNewNeeds(e.target.value)} data-testid="fu-needs" />
          </Field>
          {err && <div className="error">{err}</div>}
          <div className="step-footer">
            <button className="btn" onClick={() => save(false)} data-testid="fu-save">
              儲存回訪紀錄
            </button>
            <button className="btn primary" onClick={() => save(true)} data-testid="fu-update">
              儲存並建立情境更新
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
