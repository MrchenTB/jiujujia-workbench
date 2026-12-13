import { useMemo, useState } from 'react';
import { useCases, store } from '../state/store';
import { go } from '../state/router';
import { STAGES, STATUS_STAGE } from '../data/options';
import { createCase, nextCaseId } from '../domain/caseLogic';
import { DEMO_STORE } from '../data/seed';
import { Field, StatusBadge, fmtDate, toast } from '../components/ui';
import { STATUS_TAB, nextAction } from './caseMeta';
import type { ServiceCase } from '../domain/types';

const FILTERS: { key: string; label: string; match: (c: ServiceCase) => boolean }[] = [
  { key: 'all', label: '全部', match: () => true },
  { key: 'active', label: '進行中', match: (c) => !['completed', 'following'].includes(c.status) },
  { key: 'attention', label: '需處理', match: (c) => ['specialist_review', 'adjusting'].includes(c.status) },
  { key: 'done', label: '已完成／追蹤', match: (c) => ['completed', 'following'].includes(c.status) },
];

export function CaseList() {
  const cases = useCases();
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);

  const shown = useMemo(() => {
    const f = FILTERS.find((x) => x.key === filter)!;
    return cases.filter((c) => f.match(c) && (c.customer.name + c.id + c.consultant).includes(q.trim()));
  }, [cases, filter, q]);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>生活改善單｜案件列表</h1>
          <p className="muted">每一位顧客的生活改善需求都是一張「生活改善單」，從需求探索一路追蹤到驗收與回訪。</p>
        </div>
        <button className="btn primary lg" onClick={() => setCreating(true)} data-testid="new-case">
          ＋ 建立新案件
        </button>
      </div>

      <div className="toolbar">
        <div className="seg">
          {FILTERS.map((f) => (
            <button key={f.key} className={'seg-btn' + (filter === f.key ? ' on' : '')} onClick={() => setFilter(f.key)}>
              {f.label}（{cases.filter(f.match).length}）
            </button>
          ))}
        </div>
        <input className="search" placeholder="搜尋顧客、案件編號或顧問" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      <div className="case-list">
        {shown.map((c) => (
          <article key={c.id} className="card case-row" data-testid={`case-${c.id}`}>
            <div className="case-main">
              <div className="case-id">
                {c.id}
                {c.isDemo && <span className="demo-tag">虛構示範</span>}
                {c.parentId && <span className="demo-tag alt">情境更新・源自 {c.parentId}</span>}
              </div>
              <h2>
                {c.customer.name}
                <span className="muted small">
                  {c.customer.age !== '' && ` ${c.customer.age} 歲`}・{c.customer.household}
                </span>
              </h2>
              <div className="mini-stages" aria-label={`服務階段 ${STATUS_STAGE[c.status]} / 6`}>
                {STAGES.map((s, i) => (
                  <span key={s} className={'mini-stage' + (i + 1 < STATUS_STAGE[c.status] ? ' past' : i + 1 === STATUS_STAGE[c.status] ? ' now' : '')} title={s} />
                ))}
                <span className="small muted">
                  階段 {STATUS_STAGE[c.status]}／6・{STAGES[STATUS_STAGE[c.status] - 1]}
                </span>
              </div>
            </div>
            <div className="case-side">
              <StatusBadge status={c.status} />
              <div className="small">
                下一步：<strong>{nextAction(c)}</strong>
              </div>
              <div className="small muted">
                {c.consultant}・更新 {fmtDate(c.updatedAt)}
              </div>
              <div className="row-actions">
                <button className="btn primary" onClick={() => go(`case/${c.id}/${STATUS_TAB[c.status]}`)}>
                  開啟工作台
                </button>
                {['confirmed', 'installing', 'adjusting', 'completed', 'following'].includes(c.status) && (
                  <button className="btn" onClick={() => go(`tech/${c.id}`)}>
                    技師視圖
                  </button>
                )}
              </div>
            </div>
          </article>
        ))}
        {shown.length === 0 && <div className="empty">沒有符合條件的案件</div>}
      </div>

      {creating && <NewCaseDialog onClose={() => setCreating(false)} />}
    </div>
  );
}

function NewCaseDialog({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('');
  const [age, setAge] = useState<number | ''>('');
  const [household, setHousehold] = useState('');
  const [district, setDistrict] = useState('');
  const [contactNote, setContactNote] = useState('');
  const [consultant, setConsultant] = useState('示範顧問 A');
  const [err, setErr] = useState('');

  const submit = () => {
    if (!name.trim()) return setErr('請輸入顧客稱呼');
    const id = nextCaseId(store.getCases());
    store.upsert(
      createCase({
        id,
        customer: { name: name.trim(), age, household: household.trim() || '未填寫', district: district.trim(), contactNote },
        consultant: consultant.trim() || '未指定',
        store: DEMO_STORE,
      }),
    );
    toast(`已建立案件 ${id}`);
    go(`case/${id}/needs`);
  };

  return (
    <div className="modal-back" role="dialog" aria-modal aria-label="建立新案件">
      <div className="modal card">
        <h2>建立新案件</h2>
        <p className="muted small">請勿輸入真實個資；原型資料僅保存在此瀏覽器。</p>
        <div className="grid2">
          <Field label="顧客稱呼" required>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="例如：張女士" data-testid="nc-name" autoFocus />
          </Field>
          <Field label="年齡">
            <input type="number" min={0} value={age} onChange={(e) => setAge(e.target.value === '' ? '' : Number(e.target.value))} data-testid="nc-age" />
          </Field>
          <Field label="同住情形">
            <input value={household} onChange={(e) => setHousehold(e.target.value)} placeholder="例如：與配偶同住" data-testid="nc-household" />
          </Field>
          <Field label="居住區域">
            <input value={district} onChange={(e) => setDistrict(e.target.value)} placeholder="例如：示範區" />
          </Field>
          <Field label="聯絡偏好">
            <input value={contactNote} onChange={(e) => setContactNote(e.target.value)} placeholder="例如：平日下午電話" />
          </Field>
          <Field label="負責顧問">
            <input value={consultant} onChange={(e) => setConsultant(e.target.value)} />
          </Field>
        </div>
        {err && <div className="error">{err}</div>}
        <div className="modal-actions">
          <button className="btn" onClick={onClose}>
            取消
          </button>
          <button className="btn primary" onClick={submit} data-testid="nc-submit">
            建立並開始需求診斷
          </button>
        </div>
      </div>
    </div>
  );
}
