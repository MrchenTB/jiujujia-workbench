import type { ReactNode } from 'react';
import type { Plan, ServiceCase } from '../domain/types';
import { useCase } from '../state/store';
import { go } from '../state/router';
import {
  OUT_OF_SCOPE,
  hasNewHardware,
  isNonStandard,
  latestAcceptance,
  linePrice as planTotalsLine,
  planTotals,
  selectedPlan,
} from '../domain/caseLogic';
import { AFTERCARE_POLICY, PRICE_DISCLAIMER, PRICE_VERSION, formatNTD } from '../data/pricing';
import { LEVEL_NAME, LEVEL_TAGLINE, STATUS_LABEL } from '../data/options';
import { DEMO_NOTICE } from '../data/seed';
import { fmtDate } from '../components/ui';

/** F05 生活改善單：顧客閱讀版（大字、生活語言、可列印） */
export function ReportPage({ id }: { id: string }) {
  const c = useCase(id);
  if (!c) return <div className="page empty">找不到案件 {id}</div>;
  return (
    <div className="report-shell">
      <div className="report-toolbar no-print">
        <button className="btn" onClick={() => go(`case/${c.id}/report`)}>
          ← 回工作台
        </button>
        <span className="muted small">顧客閱讀版・建議使用 A4 直式列印，或於列印視窗選擇「另存為 PDF」</span>
        <button className="btn primary" onClick={() => window.print()} data-testid="print-report">
          列印／輸出 PDF
        </button>
      </div>
      <Report c={c} />
    </div>
  );
}

export function Report({ c }: { c: ServiceCase }) {
  const chosen = selectedPlan(c);
  const n = c.needs;
  const inv = c.inventory;
  const acc = latestAcceptance(c);
  return (
    <article className="report" data-testid="report">
      <header className="report-head">
        <div className="report-brand">
          <span className="brand-mark" aria-hidden>揪</span>
          <div>
            <div className="report-kicker">揪居家生活顧問</div>
            <h1>{c.customer.name} 的生活改善單</h1>
          </div>
        </div>
        <dl className="report-meta">
          <div>
            <dt>單號</dt>
            <dd>{c.id}</dd>
          </div>
          <div>
            <dt>顧問</dt>
            <dd>{c.consultant}</dd>
          </div>
          <div>
            <dt>目前進度</dt>
            <dd>{STATUS_LABEL[c.status]}</dd>
          </div>
          <div>
            <dt>製表</dt>
            <dd>{fmtDate(c.updatedAt)}</dd>
          </div>
        </dl>
      </header>
      {c.isDemo && <p className="report-demo">{DEMO_NOTICE}</p>}

      <section className="r-sec">
        <h2>
          <span className="r-num">1</span>您想要的生活
        </h2>
        <p className="r-lead">{n.goals.join('、') || '（尚未填寫）'}</p>
        {n.goalNote && <p className="quote">「{n.goalNote}」</p>}
        {n.spaces.length > 0 && (
          <p>
            主要在{' '}
            {n.spaces.map((s, i) => (
              <span key={s.id}>
                {i > 0 && '、'}
                <strong>{s.space}</strong>（{s.timeSlots.join('、')}
                {s.activity && `，${s.activity}`}）
              </span>
            ))}
          </p>
        )}
      </section>

      <section className="r-sec">
        <h2>
          <span className="r-num">2</span>家裡現在的情況
        </h2>
        <div className="r-two">
          <div>
            <h3>目前的困擾</h3>
            <ul>
              {n.painPoints.map((p) => (
                <li key={p}>{p}</li>
              ))}
              {n.painNote && <li>{n.painNote}</li>}
            </ul>
          </div>
          <div>
            <h3>家中既有設備</h3>
            <ul>
              {inv.devices.map((d) => (
                <li key={d.id}>
                  {d.name}
                  {d.ageYears !== '' && `（約 ${d.ageYears} 年）`}
                  {d.verify !== 'confirmed' && <span className="r-tag">到府確認</span>}
                </li>
              ))}
            </ul>
          </div>
        </div>
        {inv.environment.some((e) => e.verify !== 'confirmed') && (
          <p className="r-note">
            以下項目會在到府時再確認：
            {inv.environment
              .filter((e) => e.verify !== 'confirmed')
              .map((e) => e.label)
              .join('、')}
          </p>
        )}
      </section>

      {c.plans && (
        <section className="r-sec r-break">
          <h2>
            <span className="r-num">3</span>三種改善方式比較
          </h2>
          <table className="r-compare">
            <thead>
              <tr>
                <th />
                {c.plans.map((p) => (
                  <th key={p.level} className={chosen?.level === p.level ? 'chosen' : ''}>
                    <div className="r-level">Level {p.level}</div>
                    {LEVEL_NAME[p.level]}
                    {chosen?.level === p.level && <div className="r-chosen-tag">您的選擇</div>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <CompareRow label="簡單說" plans={c.plans} chosen={chosen} render={(p) => LEVEL_TAGLINE[p.level]} />
              <CompareRow
                label="要買的設備"
                plans={c.plans}
                chosen={chosen}
                render={(p) =>
                  hasNewHardware(p) ? (
                    <ul>
                      {p.lines
                        .filter((l) => l.kind === 'hardware')
                        .map((l) => (
                          <li key={l.id}>{l.name}</li>
                        ))}
                    </ul>
                  ) : (
                    <strong>不用買新設備</strong>
                  )
                }
              />
              <CompareRow
                label="會有什麼改變"
                plans={c.plans}
                chosen={chosen}
                render={(p) => (
                  <ul>
                    {p.outcomes.map((o) => (
                      <li key={o}>{o}</li>
                    ))}
                  </ul>
                )}
              />
              <CompareRow
                label="需要注意"
                plans={c.plans}
                chosen={chosen}
                render={(p) => (
                  <ul className="r-small">
                    {p.limitations
                      .filter((l) => !l.startsWith('本方案為規則式'))
                      .map((o) => (
                        <li key={o}>{o}</li>
                      ))}
                    {isNonStandard(p) && <li>此方案需由專員確認後才能進行</li>}
                  </ul>
                )}
              />
              <CompareRow label="預估費用（模擬）" plans={c.plans} chosen={chosen} render={(p) => <strong className="r-price">{formatNTD(planTotals(p).total)}</strong>} />
            </tbody>
          </table>
          <p className="r-note">{PRICE_DISCLAIMER}。方案為顧問依訪談整理之建議，設備相容性與環境條件須到府確認，不保證所有設備都能互相連動。</p>
        </section>
      )}

      <section className="r-sec">
        <h2>
          <span className="r-num">4</span>您確認的方案
        </h2>
        {!chosen ? (
          <p className="r-lead muted" data-testid="report-unconfirmed">
            尚未確認方案。
          </p>
        ) : (
          <ChosenDetail c={c} p={chosen} />
        )}
      </section>

      {chosen && (
        <section className="r-sec">
          <h2>
            <span className="r-num">5</span>完成時要一起確認的事（驗收目標）
          </h2>
          <div className="r-two">
            <div>
              <h3>生活上的改變</h3>
              <ul className="r-checks">
                {chosen.targets
                  .filter((t) => t.type === 'life')
                  .map((t) => (
                    <li key={t.id}>{t.text}</li>
                  ))}
              </ul>
            </div>
            <div>
              <h3>您可以自己操作</h3>
              <ul className="r-checks">
                {chosen.targets
                  .filter((t) => t.type === 'operation')
                  .map((t) => (
                    <li key={t.id}>{t.text}</li>
                  ))}
              </ul>
            </div>
          </div>
          {acc && (
            <p className="r-note">
              最近一次驗收（{fmtDate(acc.at)}）：
              <strong>{{ pass: '通過', partial: '部分通過', fail: '未通過' }[acc.overall]}</strong>
              {acc.overall !== 'pass' && '，我們會調整後再與您確認。'}
            </p>
          )}
        </section>
      )}

      <section className="r-sec">
        <h2>
          <span className="r-num">{chosen ? 6 : 5}</span>後續服務
        </h2>
        <ul>
          <li>{AFTERCARE_POLICY.text}</li>
          <li>完成後，顧問會主動回訪，了解使用情況；生活需求改變時，可以再一起更新情境。</li>
          <li>操作方式依您的習慣安排，不需要下載新的手機 App。</li>
        </ul>
        <p className="r-contact">
          負責顧問：{c.consultant}・{c.store}
        </p>
      </section>

      <footer className="report-foot">
        {PRICE_VERSION}・本文件由揪居家生活顧問工作台原型產生，內容為示範用途。
      </footer>
    </article>
  );
}

function CompareRow(props: { label: string; plans: Plan[]; chosen?: Plan; render: (p: Plan) => ReactNode }) {
  return (
    <tr>
      <th scope="row">{props.label}</th>
      {props.plans.map((p) => (
        <td key={p.level} className={props.chosen?.level === p.level ? 'chosen' : ''}>
          {props.render(p)}
        </td>
      ))}
    </tr>
  );
}

function ChosenDetail({ c, p }: { c: ServiceCase; p: Plan }) {
  const t = planTotals(p);
  const s = c.selection!;
  return (
    <div data-testid="report-chosen">
      <p className="r-lead">
        Level {p.level}｜{p.title}
      </p>
      <p>{p.summary}</p>
      <div className="r-two">
        <div>
          <h3>我們會幫您做的事</h3>
          <ul>
            {p.adjustments.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </div>
        <div>
          <h3>費用明細（模擬價格）</h3>
          <table className="r-fee">
            <tbody>
              {p.lines.map((l) => (
                <tr key={l.id}>
                  <td>
                    {l.name} × {l.qty}
                  </td>
                  <td>{formatNTD(planTotalsLine(l))}</td>
                </tr>
              ))}
              <tr className="sub">
                <td>硬體費用</td>
                <td>{formatNTD(t.hardware)}</td>
              </tr>
              <tr className="sub">
                <td>服務費用</td>
                <td>{formatNTD(t.service)}</td>
              </tr>
              <tr className="sum">
                <td>合計</td>
                <td data-testid="report-total">{formatNTD(t.total)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <div className="r-two">
        <div>
          <h3>服務範圍包含</h3>
          <ul>
            {p.lines.map((l) => (
              <li key={l.id}>{l.name}</li>
            ))}
          </ul>
        </div>
        <div>
          <h3>服務範圍不包含</h3>
          <ul>
            {OUT_OF_SCOPE.map((o) => (
              <li key={o}>{o}</li>
            ))}
          </ul>
        </div>
      </div>
      <p className="r-sign">
        顧客確認：{s.customerSign}（{fmtDate(s.confirmedAt)}）
        {s.specialistApproval && `　專員確認：${s.specialistApproval.approver}`}
        {s.needsSpecialist && !s.specialistApproval && '　※ 專員確認中'}
      </p>
    </div>
  );
}

