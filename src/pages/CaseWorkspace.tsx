import { useCase } from '../state/store';
import { go } from '../state/router';
import { STAGES, STATUS_STAGE } from '../data/options';
import { DEMO_NOTICE } from '../data/seed';
import { isPlansStale, needsMissing, selectedPlan } from '../domain/caseLogic';
import { Notice, StatusBadge, fmtDate } from '../components/ui';
import { BuildAcceptance } from '../components/BuildAcceptance';
import { TABS, nextAction, type TabKey } from './caseMeta';
import { NeedsTab } from './NeedsTab';
import { InventoryTab } from './InventoryTab';
import { PlansTab } from './PlansTab';
import { ConfirmTab } from './ConfirmTab';
import { FollowTab } from './FollowTab';
import { Report } from './ReportPage';
import { HandoffSheet } from './TechPage';
import type { ServiceCase } from '../domain/types';

export function CaseWorkspace({ id, tab }: { id: string; tab: string }) {
  const c = useCase(id);
  if (!c) {
    return (
      <div className="page empty">
        找不到案件 {id}。<button className="link" onClick={() => go('')}>回案件列表</button>
      </div>
    );
  }
  const active = (TABS.find((t) => t.key === tab)?.key ?? 'needs') as TabKey;
  const stage = STATUS_STAGE[c.status];

  return (
    <div className="page workspace">
      <div className="case-header card">
        <div className="case-header-main">
          <button className="link small" onClick={() => go('')}>
            ← 案件列表
          </button>
          <h1>
            {c.customer.name}
            <span className="muted small">
              {c.customer.age !== '' && ` ${c.customer.age} 歲`}・{c.customer.household}
            </span>
          </h1>
          <div className="small muted">
            {c.id}・{c.consultant}・{c.store}・建立 {fmtDate(c.createdAt)}
          </div>
          {c.isDemo && <div className="demo-banner">{DEMO_NOTICE}</div>}
        </div>
        <div className="case-header-side">
          <StatusBadge status={c.status} />
          <div className="small">
            下一步：<strong>{nextAction(c)}</strong>
          </div>
        </div>
      </div>

      <ol className="stepper" aria-label="服務流程">
        {STAGES.map((s, i) => (
          <li key={s} className={i + 1 < stage ? 'past' : i + 1 === stage ? 'now' : ''}>
            <span className="step-n">{i + 1 < stage ? '✓' : i + 1}</span>
            <span className="step-l">{s}</span>
          </li>
        ))}
      </ol>

      <nav className="tabs" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={active === t.key}
            className={'tab' + (active === t.key ? ' on' : '')}
            onClick={() => go(`case/${c.id}/${t.key}`)}
            data-testid={`tab-${t.key}`}
          >
            {t.label}
            <TabDot c={c} k={t.key} />
          </button>
        ))}
      </nav>

      <div className="tab-panel" role="tabpanel">
        {active === 'needs' && <NeedsTab c={c} />}
        {active === 'inventory' && <InventoryTab c={c} />}
        {active === 'plans' && <PlansTab c={c} />}
        {active === 'confirm' && <ConfirmTab c={c} />}
        {active === 'report' && <ReportTab c={c} />}
        {active === 'build' && (
          <div className="tab-body">
            {selectedPlan(c) && c.status !== 'specialist_review' && (
              <div className="handoff-bar card">
                <span>
                  技師可在門市平板或另一個分頁開啟「技師視圖」，查看交接單並記錄建置與驗收（資料即時同步於本機）。
                </span>
                <button className="btn" onClick={() => go(`tech/${c.id}`)} data-testid="goto-tech">
                  開啟技師視圖
                </button>
              </div>
            )}
            {selectedPlan(c) && c.status !== 'specialist_review' && <HandoffSheet c={c} />}
            <BuildAcceptance c={c} role="consultant" />
          </div>
        )}
        {active === 'follow' && <FollowTab c={c} />}
      </div>
    </div>
  );
}

function TabDot({ c, k }: { c: ServiceCase; k: TabKey }) {
  let warn = false;
  if (k === 'needs') warn = needsMissing(c.needs).length > 0;
  if (k === 'plans') warn = isPlansStale(c);
  if (k === 'confirm') warn = c.status === 'specialist_review';
  if (k === 'build') warn = c.status === 'adjusting';
  return warn ? <span className="tab-dot" aria-label="需處理" /> : null;
}

function ReportTab({ c }: { c: ServiceCase }) {
  return (
    <div className="tab-body">
      <div className="handoff-bar card">
        <span>以下為顧客閱讀版預覽。可開啟全頁版本給顧客閱讀，或列印／輸出 PDF 交給顧客。</span>
        <button className="btn primary" onClick={() => go(`report/${c.id}`)} data-testid="open-report-full">
          開啟顧客版全頁・列印
        </button>
      </div>
      {!c.plans && <Notice kind="info">尚未產生方案，生活改善單目前僅包含需求與居家現況。</Notice>}
      <div className="report-preview">
        <Report c={c} />
      </div>
    </div>
  );
}
