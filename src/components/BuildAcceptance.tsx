import { useState } from 'react';
import type {
  AcceptanceCheck,
  Autonomy,
  Baseline,
  BlockingCategory,
  CheckResult,
  ComfortScore,
  FollowAction,
  Improvement,
  ServiceCase,
  TaskState,
} from '../domain/types';
import {
  BLOCKING_CONFIRMER,
  FlowError,
  acceptanceOverall,
  completeCase,
  completionBlockers,
  confirmCritical,
  criticalStatus,
  defaultBaseline,
  markAllTodoDone,
  markInventoryBlocking,
  nowISO,
  saveBaseline,
  selectedPlan,
  setTaskState,
  startBuild,
  submitAcceptance,
  taskBlockers,
  uid,
} from '../domain/caseLogic';
import { AUTONOMY_LABEL, COMFORT_LABEL, FAIL_REASONS, IMPROVEMENT_LABEL } from '../data/options';
import { store } from '../state/store';
import { ChipGroup, Field, LinesEditor, Notice, fmtDate, toast } from './ui';

const TASK_LABEL: Record<TaskState, string> = { todo: '待辦', done: '完成', issue: '有問題' };
const RESULT_LABEL: Record<Exclude<CheckResult, ''>, string> = { pass: '通過', partial: '部分通過', fail: '未通過' };
const SCORES: ComfortScore[] = [1, 2, 3, 4, 5];

const run = (fn: () => ServiceCase, ok?: string, onErr?: (m: string) => void) => {
  try {
    store.upsert(fn());
    if (ok) toast(ok);
    return true;
  } catch (e) {
    if (!(e instanceof FlowError)) throw e;
    (onErr ?? toast)(e.message);
    return false;
  }
};

export function BuildAcceptance({ c, role }: { c: ServiceCase; role: 'consultant' | 'technician' }) {
  if (['diagnosis', 'inventory', 'planning'].includes(c.status)) {
    return <Notice kind="info">顧客確認方案後，才會產生技師建置工作。</Notice>;
  }
  if (c.status === 'specialist_review') {
    return (
      <Notice kind="danger" testId="build-blocked">
        非標準方案尚未經專員確認，不可開始建置。
      </Notice>
    );
  }
  if (c.status === 'confirmed') {
    return (
      <div className="build-wrap">
        {c.baseline ? <BaselineSummary c={c} /> : <BaselineForm c={c} />}
        <CriticalPanel c={c} />
        <StartBuild c={c} role={role} />
      </div>
    );
  }
  return (
    <div className="build-wrap">
      <BaselineSummary c={c} />
      <CriticalPanel c={c} />
      <BuildTasks c={c} />
      <AcceptancePanel c={c} />
    </div>
  );
}

// ── P1-01 建置前紀錄 ─────────────────────────
function BaselineForm({ c }: { c: ServiceCase }) {
  const [b, setB] = useState<Baseline>(defaultBaseline(c));
  const [err, setErr] = useState('');
  const set = (p: Partial<Baseline>) => setB({ ...b, ...p });
  return (
    <section className="card section" data-testid="baseline-form">
      <h3>建置前紀錄：生活困擾、現況與共同確認的改善目標</h3>
      <p className="muted small">
        開始建置前，由顧問與顧客一起確認。舒適程度為顧客主觀自評，不是環境量測；驗收時會用同一個量表比較建置前後。
      </p>
      <div className="grid2">
        <LinesEditor label="建置前的生活困擾" value={b.painRecords} onChange={(painRecords) => set({ painRecords })} rows={4} />
        <LinesEditor label="顧客與顧問共同確認的生活改善目標" value={b.agreedGoals} onChange={(agreedGoals) => set({ agreedGoals })} rows={4} />
      </div>
      <Field label="目前現況（顧客描述或顧問觀察）">
        <textarea rows={2} value={b.situation} onChange={(e) => set({ situation: e.target.value })} data-testid="baseline-situation" />
      </Field>
      <div className="grid3">
        <Field label="建置前舒適程度（顧客自評）">
          <select value={b.comfortBefore} onChange={(e) => set({ comfortBefore: Number(e.target.value) as ComfortScore })} data-testid="baseline-comfort">
            {SCORES.map((n) => (
              <option key={n} value={n}>
                {COMFORT_LABEL[n]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="顧客確認姓名" required>
          <input value={b.customerAgreed} onChange={(e) => set({ customerAgreed: e.target.value })} data-testid="baseline-customer" />
        </Field>
        <Field label="顧問確認姓名" required>
          <input value={b.consultantAgreed} onChange={(e) => set({ consultantAgreed: e.target.value })} data-testid="baseline-consultant" />
        </Field>
      </div>
      {err && <div className="error" role="alert">{err}</div>}
      <div className="step-footer">
        <button className="btn primary" data-testid="save-baseline" onClick={() => run(() => saveBaseline(c, b), '已記錄建置前現況與改善目標', setErr)}>
          儲存建置前紀錄
        </button>
      </div>
    </section>
  );
}

function BaselineSummary({ c }: { c: ServiceCase }) {
  const b = c.baseline;
  if (!b) return null;
  return (
    <section className="card section baseline" data-testid="baseline-summary">
      <header className="section-head">
        <h3>建置前紀錄與共同確認的改善目標</h3>
        <span className="muted small">
          {b.customerAgreed}／{b.consultantAgreed}・{fmtDate(b.at)}
        </span>
      </header>
      <div className="grid2">
        <div>
          <h4>建置前的生活困擾</h4>
          <ul>
            {b.painRecords.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
          {b.situation && <p className="small">現況：{b.situation}</p>}
          <p className="small">
            建置前舒適程度（自評）：<strong>{COMFORT_LABEL[b.comfortBefore]}</strong>
          </p>
        </div>
        <div>
          <h4>共同確認的生活改善目標</h4>
          <ul>
            {b.agreedGoals.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

// ── P1-03 關鍵條件 ───────────────────────────
function CriticalPanel({ c }: { c: ServiceCase }) {
  const { all, confirmedIds } = criticalStatus(c);
  const closed = c.status === 'completed' || c.status === 'following';
  if (all.length === 0) {
    return (
      <section className="card section" data-testid="critical-panel">
        <h3>關鍵條件</h3>
        <p className="muted small">此方案未涉及設備相容性、電源、管線或施工等需專業人員先行確認的工作。一般待確認事項由技師到府確認即可。</p>
        {!closed && <MarkBlocking c={c} />}
      </section>
    );
  }
  return (
    <section className="card section" data-testid="critical-panel">
      <header className="section-head">
        <h3>關鍵條件（未確認前不可執行相關工作）</h3>
        <span className="progress-pill">
          {confirmedIds.size >= all.length ? '全部已確認' : `${all.filter((k) => confirmedIds.has(k.id)).length}／${all.length} 已確認`}
        </span>
      </header>
      <p className="muted small">
        涉及設備相容性、電源、管線或施工的條件，須由相關專業人員確認後，才能執行對應的安裝工作。系統依方案品項以固定規則列出，不具真實相容性診斷能力。
      </p>
      <ul className="critical-list">
        {all.map((k) => (
          <CriticalRow key={k.id} c={c} k={k} closed={closed} />
        ))}
      </ul>
      {!closed && <MarkBlocking c={c} />}
    </section>
  );
}

/** 技師或顧問在現場將盤點項目標記為阻擋條件 */
function MarkBlocking({ c }: { c: ServiceCase }) {
  const items = [
    ...c.inventory.devices.filter((d) => !d.blocking).map((d) => ({ id: d.id, name: `設備：${d.name || d.category}` })),
    ...c.inventory.environment.filter((e) => !e.blocking).map((e) => ({ id: e.id, name: `環境：${e.label}` })),
  ];
  const [itemId, setItemId] = useState(items[0]?.id ?? '');
  const [category, setCategory] = useState<BlockingCategory>('安全');
  const [reason, setReason] = useState('');
  const [by, setBy] = useState('');
  const marker = by.trim() || c.build.technician || c.consultant;
  const [err, setErr] = useState('');
  if (items.length === 0) return null;
  const selected = items.some((x) => x.id === itemId) ? itemId : items[0].id;
  return (
    <div className="mark-blocking" data-testid="mark-blocking">
      <h4>現場發現關鍵問題？標記為阻擋條件</h4>
      <p className="muted small">涉及安全、相容性或施工的關鍵問題才需要標記；標記後，相關工作在專業人員確認前不能完成。一般待確認資訊不需標記。</p>
      <div className="add-line">
        <select value={selected} onChange={(e) => setItemId(e.target.value)} aria-label="盤點項目" data-testid="mb-item">
          {items.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
        <select value={category} onChange={(e) => setCategory(e.target.value as BlockingCategory)} aria-label="類別" data-testid="mb-category">
          {(Object.keys(BLOCKING_CONFIRMER) as BlockingCategory[]).map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="阻擋原因" data-testid="mb-reason" />
        <input value={by} onChange={(e) => setBy(e.target.value)} placeholder={`標記人員（${marker}）`} style={{ maxWidth: 180 }} data-testid="mb-by" />
        <button
          className="btn sm"
          data-testid="mb-submit"
          onClick={() => {
            if (run(() => markInventoryBlocking(c, selected, category, reason, marker), '已標記為阻擋條件', setErr)) {
              setReason('');
              setErr('');
            }
          }}
        >
          標記阻擋條件
        </button>
      </div>
      {err && <div className="error">{err}</div>}
    </div>
  );
}

function CriticalRow({ c, k, closed }: { c: ServiceCase; k: ReturnType<typeof criticalStatus>['all'][number]; closed: boolean }) {
  const done = c.build.criticalConfirmations.find((x) => x.conditionId === k.id);
  const [name, setName] = useState('');
  const [role, setRole] = useState(k.confirmer);
  const [note, setNote] = useState('');
  return (
    <li className={'critical-row ' + (done ? 'ok' : 'open')} data-testid="critical-row">
      <div>
        <span className="badge specialist">{k.category}</span> {k.text}
        <span className="muted small">｜{k.source}</span>
      </div>
      {done ? (
        <div className="small">
          ✓ 已確認：{done.role} {done.confirmer}・{fmtDate(done.at)}
          {done.note && `｜${done.note}`}
        </div>
      ) : closed ? null : (
        <div className="add-line">
          <input placeholder="確認人員姓名" value={name} onChange={(e) => setName(e.target.value)} data-testid="critical-name" style={{ maxWidth: 160 }} />
          <input placeholder="專業身分" value={role} onChange={(e) => setRole(e.target.value)} style={{ maxWidth: 200 }} />
          <input placeholder="確認說明（例如：已現場確認可鑽孔）" value={note} onChange={(e) => setNote(e.target.value)} />
          <button
            className="btn sm"
            data-testid="critical-confirm"
            disabled={!name.trim() || !role.trim()}
            onClick={() => run(() => confirmCritical(c, k.id, name, role, note), '關鍵條件已確認')}
          >
            專業人員確認
          </button>
        </div>
      )}
    </li>
  );
}

function StartBuild({ c, role }: { c: ServiceCase; role: string }) {
  const [tech, setTech] = useState(role === 'technician' ? '示範技師 B' : '');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [err, setErr] = useState('');
  return (
    <section className="card section">
      <h3>安排到府建置</h3>
      <p className="muted small">開始建置後，系統會依確認方案與盤點待確認事項，自動產生技師工作清單；涉及關鍵條件的工作會在專業人員確認前鎖定。</p>
      {!c.baseline && <Notice kind="warn">請先完成上方「建置前紀錄」，才能開始建置。</Notice>}
      <div className="grid2">
        <Field label="負責技師" required>
          <input value={tech} onChange={(e) => setTech(e.target.value)} data-testid="tech-name" />
        </Field>
        <Field label="到府日期">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
      </div>
      {err && <div className="error">{err}</div>}
      <div className="step-footer">
        <button className="btn primary lg" data-testid="start-build" disabled={!c.baseline} onClick={() => run(() => startBuild(c, tech, date), '已開始情境建置', setErr)}>
          開始建置
        </button>
      </div>
    </section>
  );
}

function BuildTasks({ c }: { c: ServiceCase }) {
  const closed = c.status === 'completed' || c.status === 'following';
  const [author, setAuthor] = useState(c.build.technician);
  const [text, setText] = useState('');
  const done = c.build.tasks.filter((t) => t.state === 'done').length;

  return (
    <section className="card section" data-testid="build-tasks">
      <header className="section-head">
        <h3>建置工作紀錄</h3>
        <span className="progress-pill">
          {done}／{c.build.tasks.length} 完成
        </span>
      </header>
      <p className="muted small">
        技師：{c.build.technician}・到府日期：{c.build.scheduledDate || '未排定'}
      </p>
      <ol className="tasks">
        {c.build.tasks.map((t) => {
          const blockers = taskBlockers(c, t);
          return (
            <li key={t.id} className={`task task-${t.state}` + (blockers.length ? ' locked' : '')} data-testid={blockers.length ? 'task-locked' : 'task'}>
              <div className="task-text">
                {t.text}
                {blockers.length > 0 && <div className="task-lock small">🔒 需先確認關鍵條件：{blockers.map((k) => k.text).join('；')}</div>}
              </div>
              <div className="seg sm">
                {(Object.keys(TASK_LABEL) as TaskState[]).map((s) => (
                  <button
                    key={s}
                    disabled={closed || (s === 'done' && blockers.length > 0)}
                    className={`seg-btn task-${s}` + (t.state === s ? ' on' : '')}
                    onClick={() => run(() => setTaskState(c, t.id, s))}
                  >
                    {TASK_LABEL[s]}
                  </button>
                ))}
              </div>
              {(t.state === 'issue' || t.note) && (
                <input
                  className="task-note"
                  disabled={closed}
                  placeholder="問題說明／處理方式"
                  value={t.note}
                  onChange={(e) => run(() => setTaskState(c, t.id, t.state, e.target.value))}
                />
              )}
            </li>
          );
        })}
      </ol>
      {!closed && (
        <button className="btn sm ghost" data-testid="all-tasks-done" onClick={() => store.upsert(markAllTodoDone(c))}>
          將所有待辦標示為完成（展示用；關鍵條件未確認的工作會略過）
        </button>
      )}

      <h4 className="mt">現場紀錄</h4>
      <ul className="logs">
        {c.build.logs.map((l) => (
          <li key={l.id}>
            <span className="muted small">
              {fmtDate(l.at)}・{l.author}
            </span>
            <div>{l.text}</div>
          </li>
        ))}
        {c.build.logs.length === 0 && <li className="muted small">尚無紀錄</li>}
      </ul>
      {!closed && (
        <div className="add-line">
          <input value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="記錄人" style={{ maxWidth: 140 }} />
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="例如：窗戶實際尺寸 176×205 cm" data-testid="log-text" />
          <button
            className="btn sm"
            disabled={!text.trim()}
            data-testid="add-log"
            onClick={() => {
              store.upsert({
                ...c,
                updatedAt: nowISO(),
                build: { ...c.build, logs: [...c.build.logs, { id: uid('log'), at: nowISO(), author: author || '技師', text: text.trim() }] },
              });
              setText('');
            }}
          >
            新增紀錄
          </button>
        </div>
      )}
    </section>
  );
}

function AcceptancePanel({ c }: { c: ServiceCase }) {
  const plan = selectedPlan(c)!;
  const closed = c.status === 'completed' || c.status === 'following';
  const blank = () => plan.targets.map((t): AcceptanceCheck => ({ targetId: t.id, result: '', note: '' }));
  const [checks, setChecks] = useState<AcceptanceCheck[]>(blank);
  const [inspector, setInspector] = useState(c.build.technician);
  const [comment, setComment] = useState('');
  const [comfortAfter, setComfortAfter] = useState<ComfortScore | ''>('');
  const [improvement, setImprovement] = useState<Improvement | ''>('');
  const [observation, setObservation] = useState('');
  const [autonomy, setAutonomy] = useState<Autonomy | ''>('');
  const [aids, setAids] = useState('大字操作卡');
  const [failReasons, setFailReasons] = useState<string[]>([]);
  const [followAction, setFollowAction] = useState<FollowAction>('none');
  const [followNote, setFollowNote] = useState('');
  const [err, setErr] = useState('');
  const overall = acceptanceOverall({ checks, improvement, autonomy });
  const blockers = completionBlockers(c);

  const setCheck = (id: string, patch: Partial<AcceptanceCheck>) => setChecks(checks.map((x) => (x.targetId === id ? { ...x, ...patch } : x)));

  const submit = () => {
    const ok = run(
      () =>
        submitAcceptance(c, {
          inspector,
          customerComment: comment,
          checks,
          comfortAfter,
          improvement,
          observation,
          autonomy,
          aids: autonomy === 'with_aid' ? aids : '',
          failReasons,
          followAction,
          followNote,
        }),
      undefined,
      setErr,
    );
    if (!ok) return;
    toast(`驗收結果：${overall ? RESULT_LABEL[overall] : ''}`);
    setChecks(blank());
    setComment('');
    setComfortAfter('');
    setImprovement('');
    setObservation('');
    setAutonomy('');
    setFailReasons([]);
    setFollowAction('none');
    setFollowNote('');
    setErr('');
  };

  const group = (type: 'life' | 'operation', title: string, desc: string) => (
    <div className="acc-group">
      <h4>{title}</h4>
      <p className="muted small">{desc}</p>
      {plan.targets
        .filter((t) => t.type === type)
        .map((t) => {
          const ck = checks.find((x) => x.targetId === t.id)!;
          return (
            <div key={t.id} className="acc-row" data-testid="acc-row">
              <div className="acc-text">{t.text}</div>
              <div className="seg sm">
                {(['pass', 'partial', 'fail'] as const).map((r) => (
                  <button key={r} className={`seg-btn res-${r}` + (ck.result === r ? ' on' : '')} onClick={() => setCheck(t.id, { result: r })}>
                    {RESULT_LABEL[r]}
                  </button>
                ))}
              </div>
              {ck.result && ck.result !== 'pass' && (
                <input className="task-note" placeholder="未達成的情況" value={ck.note} onChange={(e) => setCheck(t.id, { note: e.target.value })} />
              )}
            </div>
          );
        })}
    </div>
  );

  return (
    <section className="card section" data-testid="acceptance">
      <h3>生活成果與自主操作雙重驗收</h3>
      <p className="muted small">
        依建置前共同確認的目標，由技師與顧客一起確認。以顧客主觀感受與現場可觀察的條件為準，不進行環境儀器量測，也不做健康或醫療相關量測。
      </p>

      {c.acceptance.length > 0 && (
        <div className="rounds">
          {c.acceptance.map((r, i) => (
            <div key={r.id} className={`round res-${r.overall}`} data-testid="acc-round">
              <strong>
                第 {i + 1} 次驗收：{RESULT_LABEL[r.overall]}
              </strong>
              <span className="muted small">
                {' '}
                {fmtDate(r.at)}・{r.inspector}
              </span>
              <div className="small">
                舒適程度：{c.baseline ? COMFORT_LABEL[c.baseline.comfortBefore] : '—'} → {r.comfortAfter ? COMFORT_LABEL[r.comfortAfter] : '—'}・改善幅度：
                {r.improvement ? IMPROVEMENT_LABEL[r.improvement] : '—'}・自主操作：{r.autonomy ? AUTONOMY_LABEL[r.autonomy] : '—'}
                {r.aids && `（${r.aids}）`}
              </div>
              {r.observation && <div className="small">觀察：{r.observation}</div>}
              {r.overall !== 'pass' && (
                <div className="small">
                  未通過原因：<strong>{r.failReasons.join('、')}</strong>｜後續處理：<strong>{r.followAction === 'specialist' ? '需要專員處理' : '待調整'}</strong>
                  {r.followNote && `｜${r.followNote}`}
                </div>
              )}
              {r.customerComment && <div className="small">顧客回饋：{r.customerComment}</div>}
            </div>
          ))}
        </div>
      )}

      {!closed && (
        <>
          {group('life', '一、生活成果驗收', '共同確認的生活改善目標是否達成')}
          <div className="acc-group" data-testid="life-assessment">
            <h4>建置後的生活成果評估（簡易主觀量表）</h4>
            <div className="grid3">
              <Field label={`建置後舒適程度（建置前：${c.baseline ? COMFORT_LABEL[c.baseline.comfortBefore] : '未記錄'}）`}>
                <select value={comfortAfter} onChange={(e) => setComfortAfter(e.target.value === '' ? '' : (Number(e.target.value) as ComfortScore))} data-testid="acc-comfort">
                  <option value="">請選擇</option>
                  {SCORES.map((n) => (
                    <option key={n} value={n}>
                      {COMFORT_LABEL[n]}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="field">
                <span className="field-label">顧客感受的改善幅度</span>
                <div className="seg sm">
                  {(Object.keys(IMPROVEMENT_LABEL) as Improvement[]).map((k) => (
                    <button key={k} className={'seg-btn' + (improvement === k ? ' on' : '')} onClick={() => setImprovement(k)} data-testid={`acc-improve-${k}`}>
                      {IMPROVEMENT_LABEL[k]}
                    </button>
                  ))}
                </div>
              </div>
              <Field label="具體觀察條件（非儀器量測）">
                <input value={observation} onChange={(e) => setObservation(e.target.value)} placeholder="例如：14:30 閱讀椅書頁無直射陽光" data-testid="acc-observation" />
              </Field>
            </div>
          </div>

          {group(
            'operation',
            '二、自主操作驗收',
            '請顧客實際操作一次，不由技師代為操作。顧客可使用自己能獨立使用的大字操作卡等輔助工具，不需要背下操作步驟。',
          )}
          <div className="acc-group" data-testid="autonomy">
            <h4>顧客自主操作程度</h4>
            {(Object.keys(AUTONOMY_LABEL) as Autonomy[]).map((k) => (
              <label key={k} className="check">
                <input type="radio" name="autonomy" checked={autonomy === k} onChange={() => setAutonomy(k)} data-testid={`autonomy-${k}`} />
                {AUTONOMY_LABEL[k]}
              </label>
            ))}
            {autonomy === 'with_aid' && (
              <Field label="使用的輔助工具">
                <input value={aids} onChange={(e) => setAids(e.target.value)} />
              </Field>
            )}
          </div>

          <div className="grid2">
            <Field label="驗收人員">
              <input value={inspector} onChange={(e) => setInspector(e.target.value)} />
            </Field>
            <Field label="顧客回饋">
              <input value={comment} onChange={(e) => setComment(e.target.value)} />
            </Field>
          </div>
          <div className={`overall res-${overall ?? 'none'}`} data-testid="overall">
            整體結果：<strong>{overall ? RESULT_LABEL[overall] : '尚未完成判定'}</strong>
            <span className="muted small">（顧客自評沒有改善或無法自主操作時，整體結果會下修）</span>
          </div>
          {overall && overall !== 'pass' && (
            <div className="follow-action">
              <span className="field-label">未通過原因（必選，可複選）</span>
              <ChipGroup options={FAIL_REASONS} value={failReasons} onChange={setFailReasons} testId="fail-reasons" />
              <span className="field-label">後續處理（必選）</span>
              <label className="check">
                <input type="radio" name="fa" checked={followAction === 'adjust'} onChange={() => setFollowAction('adjust')} data-testid="fa-adjust" />
                待調整（技師可處理，調整後重新驗收）
              </label>
              <label className="check">
                <input type="radio" name="fa" checked={followAction === 'specialist'} onChange={() => setFollowAction('specialist')} data-testid="fa-specialist" />
                需要專員處理
              </label>
              <input placeholder="處理說明" value={followNote} onChange={(e) => setFollowNote(e.target.value)} />
            </div>
          )}
          {err && <div className="error" role="alert">{err}</div>}
          <div className="step-footer">
            <button className="btn primary" disabled={!overall} onClick={submit} data-testid="submit-acceptance">
              送出驗收結果
            </button>
          </div>
        </>
      )}

      <div className="complete-box">
        {closed ? (
          <Notice kind="ok" testId="case-completed">
            案件已於驗收通過後標示為完成。
          </Notice>
        ) : (
          <>
            {blockers.length > 0 && (
              <Notice kind="warn" testId="complete-blockers">
                <div>
                  <strong>尚不能標示為完成：</strong>
                  <ul>
                    {blockers.map((b) => (
                      <li key={b}>{b}</li>
                    ))}
                  </ul>
                </div>
              </Notice>
            )}
            <button
              className="btn primary lg"
              disabled={blockers.length > 0}
              data-testid="complete-case"
              onClick={() => run(() => completeCase(c), '案件已完成')}
            >
              驗收通過・標示案件完成
            </button>
          </>
        )}
      </div>
    </section>
  );
}
