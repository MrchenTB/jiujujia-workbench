import { useState } from 'react';
import type { AcceptanceCheck, CheckResult, FollowAction, ServiceCase, TaskState } from '../domain/types';
import {
  completeCase,
  completionBlockers,
  computeOverall,
  nowISO,
  selectedPlan,
  startBuild,
  submitAcceptance,
  uid,
} from '../domain/caseLogic';
import { store } from '../state/store';
import { Field, Notice, fmtDate, toast } from './ui';

const TASK_LABEL: Record<TaskState, string> = { todo: '待辦', done: '完成', issue: '有問題' };
const RESULT_LABEL: Record<Exclude<CheckResult, ''>, string> = { pass: '通過', partial: '部分通過', fail: '未通過' };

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
  if (c.status === 'confirmed') return <StartBuild c={c} role={role} />;
  return (
    <div className="build-wrap">
      <BuildTasks c={c} />
      <AcceptancePanel c={c} />
    </div>
  );
}

function StartBuild({ c, role }: { c: ServiceCase; role: string }) {
  const [tech, setTech] = useState(role === 'technician' ? '示範技師 B' : '');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [err, setErr] = useState('');
  return (
    <section className="card section">
      <h3>安排到府建置</h3>
      <p className="muted small">開始建置後，系統會依確認方案與盤點待確認事項，自動產生技師工作清單。</p>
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
        <button
          className="btn primary lg"
          data-testid="start-build"
          onClick={() => {
            try {
              store.upsert(startBuild(c, tech, date));
              toast('已開始情境建置');
            } catch (e) {
              setErr((e as Error).message);
            }
          }}
        >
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
  const setTask = (id: string, patch: Partial<(typeof c.build.tasks)[number]>) =>
    store.upsert({ ...c, updatedAt: nowISO(), build: { ...c.build, tasks: c.build.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) } });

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
        {c.build.tasks.map((t) => (
          <li key={t.id} className={`task task-${t.state}`}>
            <div className="task-text">{t.text}</div>
            <div className="seg sm">
              {(Object.keys(TASK_LABEL) as TaskState[]).map((s) => (
                <button
                  key={s}
                  disabled={closed}
                  className={`seg-btn task-${s}` + (t.state === s ? ' on' : '')}
                  onClick={() => setTask(t.id, { state: s })}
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
                onChange={(e) => setTask(t.id, { note: e.target.value })}
              />
            )}
          </li>
        ))}
      </ol>
      {!closed && (
        <button
          className="btn sm ghost"
          data-testid="all-tasks-done"
          onClick={() =>
            store.upsert({ ...c, updatedAt: nowISO(), build: { ...c.build, tasks: c.build.tasks.map((t) => (t.state === 'todo' ? { ...t, state: 'done' } : t)) } })
          }
        >
          將所有待辦標示為完成（展示用）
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
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="例如：窗戶實際尺寸 176×205 cm，已確認可鑽孔" data-testid="log-text" />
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
  const [checks, setChecks] = useState<AcceptanceCheck[]>(plan.targets.map((t) => ({ targetId: t.id, result: '', note: '' })));
  const [inspector, setInspector] = useState(c.build.technician);
  const [comment, setComment] = useState('');
  const [followAction, setFollowAction] = useState<FollowAction>('none');
  const [followNote, setFollowNote] = useState('');
  const [err, setErr] = useState('');
  const overall = computeOverall(checks);
  const blockers = completionBlockers(c);

  const setCheck = (id: string, patch: Partial<AcceptanceCheck>) => setChecks(checks.map((x) => (x.targetId === id ? { ...x, ...patch } : x)));

  const submit = () => {
    try {
      const next = submitAcceptance(c, { inspector, customerComment: comment, checks, followAction, followNote });
      store.upsert(next);
      toast(`驗收結果：${RESULT_LABEL[next.acceptance[next.acceptance.length - 1].overall]}`);
      setChecks(plan.targets.map((t) => ({ targetId: t.id, result: '', note: '' })));
      setComment('');
      setFollowAction('none');
      setFollowNote('');
      setErr('');
    } catch (e) {
      setErr((e as Error).message);
    }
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
      <h3>生活成果與自主操作驗收</h3>
      <p className="muted small">依顧客確認時約定的驗收目標，由技師與顧客一起確認。以顧客實際感受與實際操作為準，不進行健康或醫療相關量測。</p>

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
              {r.overall !== 'pass' && (
                <div className="small">
                  後續處理：<strong>{r.followAction === 'specialist' ? '需要專員處理' : '待調整'}</strong>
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
          {group('life', '生活成果驗收', '顧客期待的生活改善是否達成')}
          {group('operation', '自主操作驗收', '請顧客實際操作一次，不由技師代為操作')}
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
          </div>
          {overall && overall !== 'pass' && (
            <div className="follow-action">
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
              onClick={() => {
                try {
                  store.upsert(completeCase(c));
                  toast('案件已完成');
                } catch (e) {
                  toast((e as Error).message);
                }
              }}
            >
              驗收通過・標示案件完成
            </button>
          </>
        )}
      </div>
    </section>
  );
}
