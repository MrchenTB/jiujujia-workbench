import type { BlockingCategory, BlockingFlag, Device, DeviceCategory, DeviceCondition, EnvItem, Inventory, ServiceCase } from '../domain/types';
import { CONDITION_LABEL, DEVICE_CATEGORIES, VERIFY_HINT, VERIFY_LABEL } from '../data/options';
import { Field, Notice, Script, Section, VerifyBadge, VerifySelect, toast } from '../components/ui';
import { BLOCKING_CONFIRMER, inventoryStats, isPlansStale, nowISO, saveInventory, uid } from '../domain/caseLogic';
import { store } from '../state/store';
import { go } from '../state/router';
import { linInventory } from '../data/seed';
import { isLocked } from './NeedsTab';

export function InventoryTab({ c }: { c: ServiceCase }) {
  const inv = c.inventory;
  const locked = isLocked(c);
  const stats = inventoryStats(inv);

  const set = (patch: Partial<Inventory>) => store.upsert({ ...c, inventory: { ...inv, ...patch }, updatedAt: nowISO() });
  const setDev = (id: string, p: Partial<Device>) => set({ devices: inv.devices.map((d) => (d.id === id ? { ...d, ...p } : d)) });
  const setEnv = (id: string, p: Partial<EnvItem>) => set({ environment: inv.environment.map((d) => (d.id === id ? { ...d, ...p } : d)) });

  const addDevice = () =>
    set({
      devices: [
        ...inv.devices,
        { id: uid('dev'), category: '冷氣', name: '', location: '', ageYears: '', condition: 'unknown', controlMethod: '', verify: 'pending', note: '' },
      ],
    });

  const finish = () => {
    store.upsert(saveInventory(c, inv));
    toast('居家盤點已儲存');
    go(`case/${c.id}/plans`);
  };

  return (
    <div className="tab-body">
      {locked && <Notice kind="info">案件已進入建置，盤點內容僅供檢視；現場確認結果請記錄於技師建置工作紀錄。</Notice>}
      {!locked && isPlansStale(c) && (
        <Notice kind="warn" testId="stale-notice">
          需求或盤點內容在產生方案後有修改，請到「方案比較」重新調整方案。
          <button className="link" onClick={() => go(`case/${c.id}/plans`)}>前往方案比較 →</button>
        </Notice>
      )}
      {!locked && inv.devices.length === 0 && (
        <Notice kind="info">
          展示用：可一鍵帶入「林女士」虛構情境的盤點資料。
          <button className="btn sm" data-testid="fill-demo-inventory" onClick={() => set(linInventory())}>
            套用示範內容
          </button>
        </Notice>
      )}

      <div className="verify-summary card">
        <div>
          <strong>資訊確認狀態</strong>
          <p className="muted small">
            本工具不進行設備辨識或相容性檢測；請依資訊來源標示，待確認與需專員處理的項目會自動轉入技師交接單。若發現安全、相容性或施工的關鍵問題，請勾選「列為阻擋條件」：經相關人員確認前，對應工作不能完成。一般待確認資訊不需勾選。
          </p>
        </div>
        <div className="verify-counts">
          {(['confirmed', 'pending', 'specialist'] as const).map((k) => (
            <div key={k} className={`vcount verify-${k}`} title={VERIFY_HINT[k]} data-testid={`vcount-${k}`}>
              <span className="n">{stats[k]}</span>
              <span>{VERIFY_LABEL[k]}</span>
            </div>
          ))}
        </div>
      </div>

      <fieldset disabled={locked} className="plain">
        <Section title="既有設備" step="A" tip={<Script>「這個空間現在有哪些設備？大約用了幾年？平常怎麼操作？有沒有哪裡怪怪的？」</Script>}>
          <div className="device-list">
            {inv.devices.map((d) => (
              <div key={d.id} className={`device card inner verify-border-${d.verify}`} data-testid="device-row">
                <div className="device-head">
                  <VerifyBadge v={d.verify} />
                  <button className="btn sm ghost" onClick={() => set({ devices: inv.devices.filter((x) => x.id !== d.id) })}>
                    移除
                  </button>
                </div>
                <div className="grid4">
                  <Field label="類別">
                    <select value={d.category} onChange={(e) => setDev(d.id, { category: e.target.value as DeviceCategory })}>
                      {DEVICE_CATEGORIES.map((o) => (
                        <option key={o}>{o}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="設備名稱">
                    <input value={d.name} onChange={(e) => setDev(d.id, { name: e.target.value })} placeholder="例如：客廳分離式冷氣" />
                  </Field>
                  <Field label="位置">
                    <input value={d.location} onChange={(e) => setDev(d.id, { location: e.target.value })} />
                  </Field>
                  <Field label="使用年數">
                    <input
                      type="number"
                      min={0}
                      value={d.ageYears}
                      onChange={(e) => setDev(d.id, { ageYears: e.target.value === '' ? '' : Number(e.target.value) })}
                    />
                  </Field>
                  <Field label="設備狀況">
                    <select value={d.condition} onChange={(e) => setDev(d.id, { condition: e.target.value as DeviceCondition })}>
                      {(Object.keys(CONDITION_LABEL) as DeviceCondition[]).map((k) => (
                        <option key={k} value={k}>
                          {CONDITION_LABEL[k]}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="操作方式">
                    <input value={d.controlMethod} onChange={(e) => setDev(d.id, { controlMethod: e.target.value })} />
                  </Field>
                  <Field label="備註">
                    <input value={d.note} onChange={(e) => setDev(d.id, { note: e.target.value })} />
                  </Field>
                  <div className="field">
                    <span className="field-label">確認狀態</span>
                    <VerifySelect value={d.verify} onChange={(verify) => setDev(d.id, { verify })} />
                  </div>
                </div>
                <BlockingToggle flag={d.blocking} by={c.consultant} onChange={(blocking) => setDev(d.id, { blocking })} />
              </div>
            ))}
          </div>
          <button className="btn sm" onClick={addDevice} data-testid="add-device">
            ＋ 新增設備
          </button>
        </Section>

        <Section title="空間條件與待確認事項" step="B" tip={<Script>「窗戶大概朝哪個方向？幾點開始曬？牆面方便鑽孔嗎？」不確定就標示「待確認」，不要猜。</Script>}>
          <table className="env-table">
            <thead>
              <tr>
                <th>項目</th>
                <th>門市紀錄</th>
                <th>確認狀態</th>
                <th>備註</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {inv.environment.map((e) => (
                <tr key={e.id} className={`verify-row-${e.verify}`}>
                  <td>
                    <input value={e.label} onChange={(ev) => setEnv(e.id, { label: ev.target.value })} aria-label="項目" />
                  </td>
                  <td>
                    <input value={e.value} onChange={(ev) => setEnv(e.id, { value: ev.target.value })} aria-label="門市紀錄" />
                  </td>
                  <td>
                    <VerifySelect value={e.verify} onChange={(verify) => setEnv(e.id, { verify })} />
                  </td>
                  <td>
                    <input value={e.note} onChange={(ev) => setEnv(e.id, { note: ev.target.value })} aria-label="備註" />
                    <BlockingToggle flag={e.blocking} by={c.consultant} onChange={(blocking) => setEnv(e.id, { blocking })} />
                  </td>
                  <td>
                    <button className="btn sm ghost" onClick={() => set({ environment: inv.environment.filter((x) => x.id !== e.id) })}>
                      移除
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <button
            className="btn sm"
            onClick={() => set({ environment: [...inv.environment, { id: uid('env'), label: '', value: '', verify: 'pending', note: '' }] })}
          >
            ＋ 新增條件
          </button>
        </Section>
      </fieldset>

      {!locked && (
        <div className="step-footer">
          <span className="autosave">✓ 內容已自動儲存於本機</span>
          {inv.devices.length === 0 && <span className="muted small">請至少記錄一項既有設備</span>}
          <button className="btn primary lg" disabled={inv.devices.length === 0} onClick={finish} data-testid="inventory-next">
            完成盤點・前往方案比較 →
          </button>
        </div>
      )}
    </div>
  );
}

const BLOCKING_CATEGORIES = Object.keys(BLOCKING_CONFIRMER) as BlockingCategory[];

/** 將盤點項目標記為阻擋條件（安全、相容性、施工等關鍵問題） */
function BlockingToggle({ flag, by, onChange }: { flag?: BlockingFlag; by: string; onChange: (f: BlockingFlag | undefined) => void }) {
  return (
    <div className={'blocking-toggle' + (flag ? ' on' : '')} data-testid="blocking-toggle">
      <label className="check">
        <input
          type="checkbox"
          checked={!!flag}
          onChange={(e) => onChange(e.target.checked ? { category: '安全', reason: '', markedBy: by, at: nowISO() } : undefined)}
          data-testid="blocking-check"
        />
        列為阻擋條件（安全／相容性／施工等關鍵問題）
      </label>
      {flag && (
        <div className="add-line">
          <select value={flag.category} onChange={(e) => onChange({ ...flag, category: e.target.value as BlockingCategory })} aria-label="阻擋條件類別" data-testid="blocking-category">
            {BLOCKING_CATEGORIES.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
          <input
            value={flag.reason}
            onChange={(e) => onChange({ ...flag, reason: e.target.value })}
            placeholder="阻擋原因，例如：插座有焦痕，需電工確認"
            aria-label="阻擋原因"
            data-testid="blocking-reason"
          />
          <span className="muted small">確認人員：{BLOCKING_CONFIRMER[flag.category]}</span>
        </div>
      )}
    </div>
  );
}
