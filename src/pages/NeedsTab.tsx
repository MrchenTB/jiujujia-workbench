import type { BudgetRange, Needs, ServiceCase, SpaceUsage } from '../domain/types';
import {
  BUDGET_LABEL,
  GOAL_OPTIONS,
  OPERATION_OPTIONS,
  PAIN_OPTIONS,
  SOLUTION_OPTIONS,
  SPACE_OPTIONS,
  TIME_SLOTS,
} from '../data/options';
import { ChipGroup, Field, Notice, Script, Section, toast } from '../components/ui';
import { canReplan, isPlansStale, needsMissing, nowISO, saveNeeds, uid } from '../domain/caseLogic';
import { store } from '../state/store';
import { go } from '../state/router';
import { linNeeds } from '../data/seed';
import { SERVICE_FEES, formatNTD } from '../data/pricing';

export function isLocked(c: ServiceCase) {
  return !canReplan(c);
}

export function NeedsTab({ c }: { c: ServiceCase }) {
  const n = c.needs;
  const locked = isLocked(c);
  const missing = needsMissing(n);
  const has = (k: string) => !missing.some((m) => m.key === k);

  const set = (patch: Partial<Needs>) => {
    store.upsert({ ...c, needs: { ...n, ...patch }, updatedAt: nowISO() });
  };
  const setSpace = (id: string, patch: Partial<SpaceUsage>) =>
    set({ spaces: n.spaces.map((s) => (s.id === id ? { ...s, ...patch } : s)) });

  const finish = () => {
    store.upsert(saveNeeds(c, n));
    toast('生活需求已儲存');
    go(`case/${c.id}/inventory`);
  };

  return (
    <div className="tab-body">
      {locked && <Notice kind="info">案件已進入建置，需求內容僅供檢視。如有新需求，請於「持續追蹤」建立情境更新。</Notice>}
      {!locked && isPlansStale(c) && (
        <Notice kind="warn" testId="stale-notice">
          需求或盤點內容在產生方案後有修改，請到「方案比較」依最新內容重新調整方案。
          <button className="link" onClick={() => go(`case/${c.id}/plans`)}>前往方案比較 →</button>
        </Notice>
      )}
      {!locked && n.goals.length === 0 && (
        <Notice kind="info">
          展示用：可一鍵帶入「林女士」虛構情境的示範回答，再依現場調整。
          <button className="btn sm" data-testid="fill-demo-needs" onClick={() => set(linNeeds())}>
            套用示範內容
          </button>
        </Notice>
      )}

      {!locked && (
        <Notice kind="info" testId="fee-notice">
          收費說明（金額皆含稅，測試價格）：初步需求篩選免費；進入生活診斷與規劃後收取診斷費 {formatNTD(SERVICE_FEES.diagnosis)}，顧客確認方案後另收情境建置服務費，診斷費最多可折抵{' '}
          {formatNTD(SERVICE_FEES.diagnosisCreditCap)}。不需實際收款，原型僅作說明。
        </Notice>
      )}
      <fieldset disabled={locked} className="plain">
        <Section step="1" title="想改善的生活目標" done={has('goals')} tip={<Script>「退休後，您最希望在家裡哪段時間過得更舒服？想做些什麼？」</Script>}>
          <ChipGroup options={GOAL_OPTIONS} value={n.goals} onChange={(goals) => set({ goals })} testId="goals" />
          <Field label="顧客的話（盡量用顧客自己的說法）">
            <textarea rows={2} value={n.goalNote} onChange={(e) => set({ goalNote: e.target.value })} />
          </Field>
        </Section>

        <Section step="2" title="主要居家空間與使用時段" done={has('spaces')} tip={<Script>「那個時間您通常待在哪個空間？在做什麼？」</Script>}>
          {n.spaces.map((s) => (
            <div key={s.id} className="space-row">
              <Field label="空間">
                <select value={s.space} onChange={(e) => setSpace(s.id, { space: e.target.value })}>
                  {SPACE_OPTIONS.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              </Field>
              <div className="field">
                <span className="field-label">使用時段</span>
                <ChipGroup options={TIME_SLOTS} value={s.timeSlots} onChange={(timeSlots) => setSpace(s.id, { timeSlots })} />
              </div>
              <Field label="在做什麼">
                <input value={s.activity} onChange={(e) => setSpace(s.id, { activity: e.target.value })} placeholder="例如：閱讀、午睡" />
              </Field>
              <button className="btn sm ghost" onClick={() => set({ spaces: n.spaces.filter((x) => x.id !== s.id) })} aria-label="移除空間">
                移除
              </button>
            </div>
          ))}
          <button
            className="btn sm"
            data-testid="add-space"
            onClick={() => set({ spaces: [...n.spaces, { id: uid('sp'), space: SPACE_OPTIONS[0], timeSlots: [], activity: '' }] })}
          >
            ＋ 新增空間
          </button>
        </Section>

        <Section step="3" title="目前的生活困擾" done={has('pain')} tip={<Script>「在那段時間，最讓您覺得不舒服或不方便的是什麼？」</Script>}>
          <ChipGroup options={PAIN_OPTIONS} value={n.painPoints} onChange={(painPoints) => set({ painPoints })} testId="pains" />
          <Field label="補充說明">
            <textarea rows={2} value={n.painNote} onChange={(e) => set({ painNote: e.target.value })} />
          </Field>
        </Section>

        <Section step="4" title="目前的解決方式" done={has('solutions')} tip={<Script>「遇到這種情況時，您現在都怎麼處理？效果如何？」</Script>}>
          <ChipGroup options={SOLUTION_OPTIONS} value={n.currentSolutions} onChange={(currentSolutions) => set({ currentSolutions })} testId="solutions" />
          <Field label="效果與不滿意的地方">
            <textarea rows={2} value={n.solutionNote} onChange={(e) => set({ solutionNote: e.target.value })} />
          </Field>
        </Section>

        <Section step="5" title="操作偏好、生活習慣與預算" done={has('ops')} tip={<Script>「您比較習慣用遙控器、按鍵，還是手機？我們不會要求您一定要下載 App。」</Script>}>
          <div className="field">
            <span className="field-label">
              操作偏好<em className="req">必填</em>
            </span>
            <ChipGroup options={OPERATION_OPTIONS} value={n.operationPrefs} onChange={(operationPrefs) => set({ operationPrefs })} testId="ops" />
          </div>
          <Field label="生活習慣（作息、使用時間）">
            <textarea rows={2} value={n.habits} onChange={(e) => set({ habits: e.target.value })} />
          </Field>
          <div className="grid2">
            <Field label="預算範圍">
              <select value={n.budget} onChange={(e) => set({ budget: e.target.value as BudgetRange })} data-testid="budget">
                {(Object.keys(BUDGET_LABEL) as BudgetRange[]).map((k) => (
                  <option key={k} value={k}>
                    {BUDGET_LABEL[k]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="預算備註">
              <input value={n.budgetNote} onChange={(e) => set({ budgetNote: e.target.value })} />
            </Field>
          </div>
        </Section>
      </fieldset>

      {!locked && (
        <div className="step-footer">
          <span className="autosave">✓ 內容已自動儲存於本機</span>
          {missing.length > 0 && <span className="muted small">尚待填寫：{missing.map((m) => m.label).join('、')}</span>}
          <button className="btn primary lg" disabled={missing.length > 0} onClick={finish} data-testid="needs-next">
            完成需求診斷・前往居家盤點 →
          </button>
        </div>
      )}
    </div>
  );
}
