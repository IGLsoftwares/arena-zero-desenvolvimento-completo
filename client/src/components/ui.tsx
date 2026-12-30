import { useEffect, useState, type ReactNode } from 'react';
import { useApp } from '../app/context';

export function Back({ onClick, label = 'Voltar' }: { onClick?: () => void; label?: string }) {
  const { go, sfx } = useApp();
  return <button className="back-btn" onClick={() => { sfx('uiBack'); (onClick ?? (() => go({ id: 'menu' })))(); }}>‹ {label}</button>;
}

export function Head({ kicker, title, sub, right, onBack }: { kicker: string; title: string; sub?: string; right?: ReactNode; onBack?: () => void }) {
  return (
    <div className="screen-head">
      <Back onClick={onBack} />
      <div className="grow">
        <div className="kicker">{kicker}</div>
        <h1 className="title">{title}</h1>
        {sub && <p className="subtitle">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

export function Toggle({ label, value, onChange, hint }: { label: string; value: boolean; onChange: (v: boolean) => void; hint?: string }) {
  const { sfx } = useApp();
  return (
    <div className={`toggle ${value ? 'on' : ''}`} role="switch" aria-checked={value} tabIndex={0}
      onClick={() => { sfx('uiClick'); onChange(!value); }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onChange(!value); }}>
      <span>{label}{hint && <small className="muted" style={{ display: 'block', fontSize: '0.8em' }}>{hint}</small>}</span>
      <span className="sw" />
    </div>
  );
}

export function Slider({ label, value, min = 0, max = 1, step = 0.01, onChange, format }: { label: string; value: number; min?: number; max?: number; step?: number; onChange: (v: number) => void; format?: (v: number) => string }) {
  return (
    <label className="field">
      <span>{label} <b style={{ color: 'var(--bone)', float: 'right' }}>{format ? format(value) : `${Math.round(value * 100)}%`}</b></span>
      <input className="slider" type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

export function Seg<T extends string | number>({ options, value, onChange }: { options: { id: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  const { sfx } = useApp();
  return (
    <div className="seg">
      {options.map((o) => <button key={String(o.id)} className={o.id === value ? 'on' : ''} onClick={() => { sfx('uiClick'); onChange(o.id); }}>{o.label}</button>)}
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  const { sfx } = useApp();
  return <div className="tabs">{tabs.map((t) => <button key={t.id} className={t.id === value ? 'on' : ''} onClick={() => { sfx('uiHover'); onChange(t.id); }}>{t.label}</button>)}</div>;
}

export function Swatches({ colors, value, onChange }: { colors: string[]; value: string; onChange: (c: string) => void }) {
  return (
    <div className="swatches">
      {colors.map((c) => <button key={c} className={`swatch ${c.toLowerCase() === value.toLowerCase() ? 'on' : ''}`} style={{ background: c }} onClick={() => onChange(c)} aria-label={c} />)}
      <input className="color-input" type="color" value={value} onChange={(e) => onChange(e.target.value)} aria-label="Cor personalizada" />
    </div>
  );
}

export function Attr({ label, value }: { label: string; value: number }) {
  return <div className="attr"><span>{label}</span><span className="bar"><i style={{ width: `${value * 10}%` }} /></span><b>{value}</b></div>;
}

/** Re-render periódico (para dados vindos do loop do jogo). */
export function useTicker(ms: number): number {
  const [t, setT] = useState(0);
  useEffect(() => { const id = setInterval(() => setT((x) => x + 1), ms); return () => clearInterval(id); }, [ms]);
  return t;
}
