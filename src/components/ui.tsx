import { useEffect, useRef, useState, type ReactNode } from 'react';

export function Sheet({ open, onClose, title, children }: {
  open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}>
        <div className="sheet-grip" />
        {title && <h2 className="sheet-title">{title}</h2>}
        {children}
      </div>
    </div>
  );
}

export function Confirm({ open, title, body, yes, onYes, onNo, danger }: {
  open: boolean; title: string; body?: ReactNode; yes: string; onYes: () => void; onNo: () => void; danger?: boolean;
}) {
  return (
    <Sheet open={open} onClose={onNo} title={title}>
      {body && <div className="muted" style={{ marginBottom: 16 }}>{body}</div>}
      <div className="row gap">
        <button className="btn btn-ghost grow" onClick={onNo}>Cancel</button>
        <button className={`btn grow ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={onYes}>{yes}</button>
      </div>
    </Sheet>
  );
}

export function Stepper({ value, onChange, min = 1, max = 1000, step = 5 }: {
  value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number;
}) {
  const clamp = (v: number) => Math.max(min, Math.min(max, v));
  // What the box shows while typing. It may be empty or out of range;
  // only valid numbers reach onChange, and leaving the box tidies it up.
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);

  // Buttons snap to multiples of `step`: 1 → 5 → 10 and 12 → 10 → 5 → 1.
  const up = () => onChange(clamp(Math.floor(value / step) * step + step));
  const down = () => onChange(clamp(Math.ceil(value / step) * step - step));

  // Value when the box was focused: an empty box goes back to it.
  const before = useRef(value);
  const commit = () => {
    const n = parseInt(text, 10);
    const v = Number.isNaN(n) ? before.current : clamp(n);
    setText(String(v));
    if (v !== value) onChange(v);
  };

  return (
    <div className="stepper">
      <button type="button" className="btn btn-round" onClick={down} disabled={value <= min} aria-label="Less">−</button>
      <input
        className="stepper-input"
        inputMode="numeric"
        pattern="[0-9]*"
        value={text}
        onFocus={e => {
          before.current = value;
          // Select the number so typing replaces it (deferred so mobile taps don't undo it).
          const el = e.target;
          window.setTimeout(() => el.select(), 0);
        }}
        onChange={e => {
          const digits = e.target.value.replace(/\D/g, '').slice(0, String(max).length);
          setText(digits);
          const n = parseInt(digits, 10);
          if (!Number.isNaN(n) && n >= min && n <= max) onChange(n);
        }}
        onBlur={commit}
        onKeyDown={e => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        }}
        aria-label="XP"
      />
      <button type="button" className="btn btn-round" onClick={up} disabled={value >= max} aria-label="More">+</button>
    </div>
  );
}

export function EmojiInput({ value, onChange, presets }: {
  value: string; onChange: (v: string) => void; presets: string[];
}) {
  return (
    <div>
      <div className="emoji-row">
        {presets.map(e => (
          <button type="button" key={e} className={`emoji-pick ${e === value ? 'on' : ''}`} onClick={() => onChange(e)}>
            {e}
          </button>
        ))}
      </div>
      <input className="input" value={value} onChange={e => onChange(e.target.value)} placeholder="or type any emoji" maxLength={8} />
    </div>
  );
}

export const CHORE_EMOJI = ['🛏️', '🧹', '🍽️', '🗑️', '🐶', '📚', '👕', '📖', '🌿', '⭐', '🚗', '🧺', '🧽', '🛁', '🦷', '🎒', '🏃', '🎹'];
export const REWARD_EMOJI = ['🍦', '🎮', '🍕', '💎', '🎢', '🎬', '🍩', '🛹', '⚽', '🎟️', '🧸', '💵', '🏆', '🌙'];

export function PinPad({ value, onChange, onSubmit, length = 8, shake, placeholder = 'Enter PIN' }: {
  value: string; onChange: (v: string) => void; onSubmit: () => void; length?: number; shake?: boolean;
  placeholder?: string;
}) {
  const press = (d: string) => value.length < length && onChange(value + d);
  // One dot per digit typed, so the pad never hints at a fixed PIN length.
  return (
    <div className={`pinpad ${shake ? 'shake' : ''}`}>
      <div className="pin-dots" aria-live="polite" aria-label={`${value.length} digits entered`}>
        {value.length === 0
          ? <span className="pin-placeholder">{placeholder}</span>
          : Array.from({ length: value.length }).map((_, i) => <span key={i} className="pin-dot on" />)}
      </div>
      <div className="pin-keys">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(d => (
          <button type="button" key={d} className="pin-key" onClick={() => press(d)}>{d}</button>
        ))}
        <button type="button" className="pin-key pin-key-alt" onClick={() => onChange(value.slice(0, -1))} aria-label="Delete">⌫</button>
        <button type="button" className="pin-key" onClick={() => press('0')}>0</button>
        <button type="button" className="pin-key pin-key-go" onClick={onSubmit} disabled={value.length < 4} aria-label="Enter">GO</button>
      </div>
    </div>
  );
}

export function CopyText({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="copy"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1500);
        } catch {
          /* clipboard blocked */
        }
      }}
    >
      <code>{text}</code>
      <span className="copy-label">{copied ? 'Copied!' : 'Copy'}</span>
    </button>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}
