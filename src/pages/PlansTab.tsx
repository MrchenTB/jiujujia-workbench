import { useState } from 'react';
import type { AcceptanceTarget, Level, Plan, PlanLine, ServiceCase } from '../domain/types';
import {
  FlowError,
  generatePlans,
  hasNewHardware,
  isPlansStale,
  linePrice,
  needsMissing,
  planTotals,
  specialistReasons,
  uid,
  updatePlan,
} from '../domain/caseLogic';
import { ENGINE_DISCLAIMER } from '../domain/recommend';
import { CATALOG, PRICE_DISCLAIMER, formatNTD, getCatalogItem } from '../data/pricing';
import { LEVEL_NAME, LEVEL_TAGLINE } from '../data/options';
import { Field, LinesEditor, Notice, toast } from '../components/ui';
import { store } from '../state/store';
import { go } from '../state/router';
import { isLocked } from './NeedsTab';

export function PlansTab({ c }: { c: ServiceCase }) {
  const [editing, setEditing] = useState<Level | null>(null);
  const missing = needsMissing(c.needs);
  const locked = isLocked(c);
  const stale = isPlansStale(c);

  const regenerate = () => {
    if (c.plans && (c.plans.some((p) => p.edited) || c.selection)) {
      if (!confirm('重新產生會以最新需求與盤點覆蓋目前方案（含顧問修改內容），且需重新確認。確定繼續？')) return;
    }
    try {
      store.upsert(generatePlans(c));
      toast(c.plans ? '已依最新需求重新調整方案' : '已產生三層級改善方案');
    } catch (e) {
      toast((e as Error).message);
    }
  };

  if (missing.length > 0) {
    return (
      <div className="tab-body">
        <Notice kind="warn">
          生活需求尚未完成（{missing.map((m) => m.label).join('、')}），完成後才能產生方案。
          <button className="link" onClick={() => go(`case/${c.id}/needs`)}>前往需求診斷 →</button>
        </Notice>
      </div>
    );
  }

  if (!c.plans) {
    return (
      <div className="tab-body">
        <div className="card empty-cta">
          <h2>為顧客整理三種改善層級</h2>
          <p>系統會依「生活需求」與「居家盤點」內容，以固定規則產生三個層級的方案草案，顧問可再依現場討論修改。</p>
          <div className="level-preview">
            {([1, 2, 3] as Level[]).map((l) => (
              <div key={l} className={`lp lp-${l}`}>
                <strong>Level {l}｜{LEVEL_NAME[l]}</strong>
                <span>{LEVEL_TAGLINE[l]}</span>
              </div>
            ))}
          </div>
          <button className="btn primary lg" onClick={regenerate} data-testid="generate-plans">
            產生三層級改善方案
          </button>
          <p className="muted small">{ENGINE_DISCLAIMER}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="tab-body">
      {stale && !locked && (
        <Notice kind="warn" testId="stale-plans">
          <div>
            <strong>需求或盤點已修改。</strong>目前方案是依修改前的內容產生，請重新調整後再與顧客確認。
          </div>
          <button className="btn sm primary" onClick={regenerate} data-testid="regenerate-plans">
            依最新內容重新調整方案
          </button>
        </Notice>
      )}
      <div className="plans-head">
        <p className="muted small">
          {ENGINE_DISCLAIMER}　<span className="price-flag">{PRICE_DISCLAIMER}</span>
        </p>
        {!locked && !stale && (
          <button className="btn sm ghost" onClick={regenerate}>
            重新產生建議
          </button>
        )}
      </div>
      <div className="plan-grid">
        {c.plans.map((p) => (
          <PlanCard
            key={p.level}
            plan={p}
            selected={c.selection?.level === p.level}
            locked={locked}
            onEdit={() => setEditing(p.level)}
            onChoose={() => go(`case/${c.id}/confirm?level=${p.level}`)}
          />
        ))}
      </div>
      {editing && (
        <PlanEditor
          plan={c.plans.find((p) => p.level === editing)!}
          onClose={() => setEditing(null)}
          onSave={(plan) => {
            try {
              store.upsert(updatePlan(c, plan));
              toast(`已儲存 Level ${plan.level} 方案修改`);
              setEditing(null);
            } catch (e) {
              if (e instanceof FlowError) toast(e.message);
              else throw e;
            }
          }}
        />
      )}
    </div>
  );
}

export function PlanCard(props: { plan: Plan; selected?: boolean; locked?: boolean; onEdit?: () => void; onChoose?: () => void }) {
  const p = props.plan;
  const t = planTotals(p);
  const reasons = specialistReasons(p);
  const hw = p.lines.filter((l) => l.kind === 'hardware');
  const sv = p.lines.filter((l) => l.kind === 'service');
  return (
    <article className={`card plan plan-${p.level}` + (props.selected ? ' selected' : '')} data-testid={`plan-${p.level}`}>
      <header className="plan-top">
        <div className="plan-level">Level {p.level}</div>
        <div className="plan-name">{LEVEL_NAME[p.level]}</div>
        <div className="plan-badges">
          {!hasNewHardware(p) && <span className="badge ok">不需增購設備</span>}
          {reasons.length > 0 && (
            <span className="badge specialist" data-testid="nonstandard-badge">
              非標準・需專員確認
            </span>
          )}
          {p.edited && <span className="badge muted">顧問已修改</span>}
          {props.selected && <span className="badge red">顧客已選擇</span>}
        </div>
        <h3>{p.title}</h3>
        <p>{p.summary}</p>
      </header>

      <PlanBlock title="建議調整" items={p.adjustments} />
      <div className="plan-block">
        <h4>所需設備</h4>
        {hw.length === 0 ? (
          <p className="muted">不需增購新設備，使用家中既有設備</p>
        ) : (
          <ul className="lines">
            {hw.map((l) => (
              <LineRow key={l.id} l={l} />
            ))}
          </ul>
        )}
      </div>
      <div className="plan-block">
        <h4>服務內容</h4>
        <ul className="lines">
          {sv.map((l) => (
            <LineRow key={l.id} l={l} />
          ))}
        </ul>
      </div>
      <PlanBlock title="預期改善成果" items={p.outcomes} />
      <PlanBlock title="限制條件" items={p.limitations} className="limits" />
      {reasons.length > 0 && (
        <div className="specialist-box">
          <strong>需專員確認的原因</strong>
          <ul>
            {reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      )}
      <footer className="plan-price">
        <div>
          <span>硬體費用</span>
          <strong>{formatNTD(t.hardware)}</strong>
        </div>
        <div>
          <span>服務費用</span>
          <strong>{formatNTD(t.service)}</strong>
        </div>
        <div className="total">
          <span>合計（模擬）</span>
          <strong data-testid={`plan-${p.level}-total`}>{formatNTD(t.total)}</strong>
        </div>
      </footer>
      {!props.locked && (props.onEdit || props.onChoose) && (
        <div className="plan-actions">
          {props.onEdit && (
            <button className="btn" onClick={props.onEdit} data-testid={`edit-plan-${p.level}`}>
              修改方案
            </button>
          )}
          {props.onChoose && (
            <button className="btn primary" onClick={props.onChoose} data-testid={`choose-plan-${p.level}`}>
              選擇此方案
            </button>
          )}
        </div>
      )}
    </article>
  );
}

function LineRow({ l }: { l: PlanLine }) {
  const custom = !l.catalogId;
  const spec = getCatalogItem(l.catalogId)?.requiresSpecialist;
  return (
    <li>
      <span>
        {l.name} × {l.qty}
        {custom && <em className="flag">自訂品項・暫估</em>}
        {spec && <em className="flag">需專員評估</em>}
      </span>
      <span className="price">{formatNTD(linePrice(l))}</span>
    </li>
  );
}

function PlanBlock({ title, items, className }: { title: string; items: string[]; className?: string }) {
  return (
    <div className={'plan-block ' + (className ?? '')}>
      <h4>{title}</h4>
      <ul>
        {items.map((a, i) => (
          <li key={i}>{a}</li>
        ))}
      </ul>
    </div>
  );
}

// ── 顧問修改方案 ─────────────────────────────
function PlanEditor({ plan, onClose, onSave }: { plan: Plan; onClose: () => void; onSave: (p: Plan) => void }) {
  const [p, setP] = useState<Plan>(structuredClone(plan));
  const [addId, setAddId] = useState(CATALOG[0].id);
  const [cName, setCName] = useState('');
  const [cPrice, setCPrice] = useState<number | ''>('');
  const [cKind, setCKind] = useState<'hardware' | 'service'>('hardware');
  const set = (patch: Partial<Plan>) => setP({ ...p, ...patch });
  const setLine = (id: string, patch: Partial<PlanLine>) => set({ lines: p.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)) });
  const reasons = specialistReasons(p);
  const t = planTotals(p);

  const targetsOf = (type: AcceptanceTarget['type']) => p.targets.filter((x) => x.type === type).map((x) => x.text);
  const setTargets = (type: AcceptanceTarget['type'], texts: string[]) => {
    const others = p.targets.filter((x) => x.type !== type);
    const existing = p.targets.filter((x) => x.type === type);
    set({
      targets: [...others, ...texts.map((text, i) => ({ id: existing[i]?.id ?? uid('T'), type, text }))].sort((a, b) =>
        a.type === b.type ? 0 : a.type === 'life' ? -1 : 1,
      ),
    });
  };

  return (
    <div className="modal-back" role="dialog" aria-modal aria-label={`修改 Level ${p.level} 方案`}>
      <div className="modal card wide" data-testid="plan-editor">
        <h2>
          修改 Level {p.level}｜{LEVEL_NAME[p.level]}
        </h2>
        <p className="muted small">顧問可依與顧客討論的結果調整。加入不在價目表內的自訂品項，或勾選需專員確認時，此方案會成為「非標準方案」。</p>
        <div className="grid2">
          <Field label="方案標題">
            <input value={p.title} onChange={(e) => set({ title: e.target.value })} />
          </Field>
          <Field label="一句話說明（顧客語言）">
            <input value={p.summary} onChange={(e) => set({ summary: e.target.value })} />
          </Field>
        </div>
        <LinesEditor label="建議調整" value={p.adjustments} onChange={(adjustments) => set({ adjustments })} />

        <h4 className="mt">設備與服務品項</h4>
        <table className="line-table">
          <thead>
            <tr>
              <th>品項</th>
              <th>類型</th>
              <th>數量</th>
              <th>單價（模擬）</th>
              <th>小計</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {p.lines.map((l) => {
              const item = getCatalogItem(l.catalogId);
              return (
                <tr key={l.id}>
                  <td>
                    {l.name}
                    {!l.catalogId && <em className="flag">自訂・非標準</em>}
                    {item?.requiresSpecialist && <em className="flag">需專員評估</em>}
                  </td>
                  <td>{l.kind === 'hardware' ? '硬體' : '服務'}</td>
                  <td>
                    <input
                      type="number"
                      min={1}
                      className="qty"
                      value={l.qty}
                      onChange={(e) => setLine(l.id, { qty: Math.max(1, Number(e.target.value) || 1) })}
                      aria-label={`${l.name} 數量`}
                    />
                  </td>
                  <td>
                    {item ? (
                      formatNTD(item.price)
                    ) : (
                      <input
                        type="number"
                        min={0}
                        className="qty"
                        value={l.customPrice ?? 0}
                        onChange={(e) => setLine(l.id, { customPrice: Number(e.target.value) || 0 })}
                      />
                    )}
                  </td>
                  <td>{formatNTD(linePrice(l))}</td>
                  <td>
                    <button className="btn sm ghost" onClick={() => set({ lines: p.lines.filter((x) => x.id !== l.id) })} aria-label={`移除 ${l.name}`}>
                      移除
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="add-line">
          <select value={addId} onChange={(e) => setAddId(e.target.value)} aria-label="從模擬價目表加入" data-testid="catalog-select">
            {CATALOG.map((ci) => (
              <option key={ci.id} value={ci.id}>
                [{ci.kind === 'hardware' ? '硬體' : '服務'}] {ci.name}｜{formatNTD(ci.price)}
              </option>
            ))}
          </select>
          <button
            className="btn sm"
            onClick={() => {
              const ci = getCatalogItem(addId)!;
              set({ lines: [...p.lines, { id: uid('ln'), catalogId: ci.id, name: ci.name, qty: 1, kind: ci.kind }] });
            }}
          >
            ＋ 從價目表加入
          </button>
        </div>
        <div className="add-line custom">
          <input placeholder="自訂品項名稱（非標準）" value={cName} onChange={(e) => setCName(e.target.value)} data-testid="custom-name" />
          <select value={cKind} onChange={(e) => setCKind(e.target.value as 'hardware' | 'service')} aria-label="自訂品項類型">
            <option value="hardware">硬體</option>
            <option value="service">服務</option>
          </select>
          <input
            type="number"
            placeholder="暫估模擬單價"
            value={cPrice}
            onChange={(e) => setCPrice(e.target.value === '' ? '' : Number(e.target.value))}
            data-testid="custom-price"
          />
          <button
            className="btn sm"
            data-testid="add-custom"
            disabled={!cName.trim()}
            onClick={() => {
              set({ lines: [...p.lines, { id: uid('ln'), name: cName.trim(), qty: 1, kind: cKind, customPrice: Number(cPrice) || 0 }] });
              setCName('');
              setCPrice('');
            }}
          >
            ＋ 加入自訂品項
          </button>
        </div>

        <div className="grid2 mt">
          <LinesEditor label="預期改善成果" value={p.outcomes} onChange={(outcomes) => set({ outcomes })} rows={3} />
          <LinesEditor label="限制條件" value={p.limitations} onChange={(limitations) => set({ limitations })} rows={3} />
          <LinesEditor label="驗收目標：生活成果" value={targetsOf('life')} onChange={(v) => setTargets('life', v)} rows={3} />
          <LinesEditor label="驗收目標：自主操作" value={targetsOf('operation')} onChange={(v) => setTargets('operation', v)} rows={3} />
        </div>

        <label className="check mt">
          <input
            type="checkbox"
            checked={p.manualSpecialist}
            onChange={(e) => set({ manualSpecialist: e.target.checked })}
            data-testid="manual-specialist"
          />
          此方案超出標準服務範圍，需專員確認
        </label>
        {p.manualSpecialist && (
          <Field label="需專員確認的原因">
            <input value={p.specialistReason} onChange={(e) => set({ specialistReason: e.target.value })} placeholder="例如：需移動冷氣位置" />
          </Field>
        )}
        {reasons.length > 0 && (
          <Notice kind="warn">
            <div>
              <strong>此方案為非標準方案，顧客選擇後須經專員確認才能安排建置：</strong>
              <ul>
                {reasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </div>
          </Notice>
        )}
        <div className="modal-actions">
          <span className="muted">
            硬體 {formatNTD(t.hardware)}＋服務 {formatNTD(t.service)}＝<strong>{formatNTD(t.total)}</strong>（模擬）
          </span>
          <button className="btn" onClick={onClose}>
            取消
          </button>
          <button className="btn primary" onClick={() => onSave(p)} data-testid="save-plan">
            儲存修改
          </button>
        </div>
      </div>
    </div>
  );
}
