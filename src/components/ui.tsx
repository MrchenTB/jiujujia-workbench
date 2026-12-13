import { useEffect, useState, type ReactNode } from 'react';
import type { CaseStatus, VerifyState } from '../domain/types';
import { STATUS_LABEL, VERIFY_HINT, VERIFY_LABEL } from '../data/options';

export function ChipGroup(props: {
  options: string[];
  value: string[];
  onChange: (v: string[]) => void;
  testId?: string;
  single?: boolean;
}) {
  const { options, value, onChange, single } = props;
  return (
    <div className="chips" data-testid={props.testId}>
      {options.map((o) => {
        const on = value.includes(o);
        return (
          <button
            type="button"
            key={o}
            className={'chip' + (on ? ' on' : '')}
            aria-pressed={on}
            onClick={() => {
              if (single) onChange(on ? [] : [o]);
              else onChange(on ? value.filter((x) => x !== o) : [...value, o]);
            }}
          >
            {on && <span aria-hidden>✓ </span>}
            {o}
          </button>
        );
      })}
    </div>
  );
}

export function StatusBadge({ status }: { status: CaseStatus }) {
  return <span className={`status status-${status}`}>{STATUS_LABEL[status]}</span>;
}

export function VerifyBadge({ v }: { v: VerifyState }) {
  return (
    <span className={`verify verify-${v}`} title={VERIFY_HINT[v]}>
      {VERIFY_LABEL[v]}
    </span>
  );
}

export function VerifySelect({ value, onChange }: { value: VerifyState; onChange: (v: VerifyState) => void }) {
  const opts: VerifyState[] = ['confirmed', 'pending', 'specialist'];
  return (
    <div className="seg" role="radiogroup" aria-label="確認狀態">
      {opts.map((o) => (
        <button
          type="button"
          key={o}
          role="radio"
          aria-checked={value === o}
          className={`seg-btn verify-${o}` + (value === o ? ' on' : '')}
          onClick={() => onChange(o)}
        >
          {VERIFY_LABEL[o]}
        </button>
      ))}
    </div>
  );
}

export function Field(props: { label: string; hint?: string; children: ReactNode; required?: boolean }) {
  return (
    <label className="field">
      <span className="field-label">
        {props.label}
        {props.required && <em className="req">必填</em>}
      </span>
      {props.children}
      {props.hint && <span className="field-hint">{props.hint}</span>}
    </label>
  );
}

export function Section(props: {
  title: string;
  step?: string;
  children: ReactNode;
  tip?: ReactNode;
  done?: boolean;
  id?: string;
  aside?: ReactNode;
}) {
  return (
    <section className="card section" id={props.id}>
      <header className="section-head">
        <div>
          {props.step && <span className="section-step">{props.step}</span>}
          <h3>
            {props.title}
            {props.done !== undefined && (
              <span className={'done-dot' + (props.done ? ' ok' : '')}>{props.done ? '已填寫' : '待填寫'}</span>
            )}
          </h3>
        </div>
        {props.aside}
      </header>
      {props.tip && <div className="tip">{props.tip}</div>}
      <div className="section-body">{props.children}</div>
    </section>
  );
}

/** 顧問話術提示：降低門市人員的詢問難度，提高服務一致性 */
export function Script({ children }: { children: ReactNode }) {
  return (
    <div className="script">
      <span className="script-label">建議問法</span>
      <span>{children}</span>
    </div>
  );
}

export function Notice(props: { kind?: 'info' | 'warn' | 'danger' | 'ok'; children: ReactNode; testId?: string }) {
  return (
    <div className={`notice notice-${props.kind ?? 'info'}`} data-testid={props.testId} role={props.kind === 'danger' ? 'alert' : undefined}>
      {props.children}
    </div>
  );
}

let toastSetter: ((m: string | null) => void) | null = null;
export function toast(msg: string) {
  toastSetter?.(msg);
}
export function ToastHost() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    toastSetter = setMsg;
    return () => {
      toastSetter = null;
    };
  }, []);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 2600);
    return () => clearTimeout(t);
  }, [msg]);
  return msg ? (
    <div className="toast" role="status">
      {msg}
    </div>
  ) : null;
}

/** 以 textarea 編輯字串清單（一行一項） */
export function LinesEditor(props: { value: string[]; onChange: (v: string[]) => void; rows?: number; label: string }) {
  const [text, setText] = useState(props.value.join('\n'));
  return (
    <Field label={props.label} hint="一行一項">
      <textarea
        rows={props.rows ?? 4}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          props.onChange(
            e.target.value
              .split('\n')
              .map((s) => s.trim())
              .filter(Boolean),
          );
        }}
      />
    </Field>
  );
}

export function fmtDate(iso: string) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
