import { useEffect, useRef, useState } from 'react';
import { BTN } from '@arena-zero/shared';
import type { InputManager } from '../game/controls/InputManager';
import type { HudBus } from '../game/scenes/hud';

interface Btn { id: string; label: string; bits: number; x: number; y: number; size: number; kind?: 'ult' | 'skill' }

/** Layout otimizado para horizontal: ataques sob o polegar direito, utilitários em arco. */
const BUTTONS: Btn[] = [
  { id: 'L', label: 'LEVE', bits: BTN.LIGHT, x: 66, y: 64, size: 78 },
  { id: 'H', label: 'PESADO', bits: BTN.HEAVY, x: 84, y: 40, size: 70 },
  { id: 'J', label: 'PULO', bits: BTN.JUMP, x: 47, y: 84, size: 62 },
  { id: 'B', label: 'DEFESA', bits: BTN.BLOCK, x: 88, y: 76, size: 62 },
  { id: 'D', label: 'ESQUIVA', bits: BTN.DODGE, x: 30, y: 86, size: 52 },
  { id: 'C', label: 'AGACHAR', bits: BTN.CROUCH, x: 13, y: 86, size: 46 },
  { id: 'S1', label: 'ESP 1', bits: BTN.S1, x: 52, y: 52, size: 50, kind: 'skill' },
  { id: 'S2', label: 'ESP 2', bits: BTN.S2, x: 63, y: 30, size: 50, kind: 'skill' },
  { id: 'S3', label: 'ESP 3', bits: BTN.S3, x: 78, y: 14, size: 50, kind: 'skill' },
  { id: 'U', label: 'SUPREMO', bits: BTN.ULT, x: 96, y: 12, size: 56, kind: 'ult' },
  { id: 'T', label: 'AGARRAR', bits: BTN.BLOCK | BTN.LIGHT, x: 36, y: 64, size: 44 },
];

/**
 * Controles de toque com multitoque: analógico virtual (lateral + profundidade) e botões.
 * Escreve o bitmask diretamente no InputManager.
 */
export function TouchControls({ input, bus, scale, opacity, localIdx }: { input: InputManager; bus: HudBus; scale: number; opacity: number; localIdx: number }) {
  const stickRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const stickBits = useRef(0);
  const buttonBits = useRef(new Map<number, number>());
  const stickTouch = useRef<number | null>(null);
  const [pressed, setPressed] = useState<Set<string>>(new Set());
  const [, tick] = useState(0);

  useEffect(() => {
    const id = setInterval(() => tick((x) => x + 1), 120);
    return () => { clearInterval(id); input.touchBits = 0; };
  }, [input]);

  const sync = () => {
    let b = stickBits.current;
    buttonBits.current.forEach((v) => { b |= v; });
    input.touchBits = b;
  };

  const onStick = (e: React.PointerEvent) => {
    const el = stickRef.current!;
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const dx = (e.clientX - cx) / (r.width / 2), dy = (e.clientY - cy) / (r.height / 2);
    const len = Math.min(1, Math.hypot(dx, dy));
    const ang = Math.atan2(dy, dx);
    const kx = Math.cos(ang) * len, ky = Math.sin(ang) * len;
    if (knobRef.current) knobRef.current.style.transform = `translate(${kx * 60}%, ${ky * 60}%)`;
    let bits = 0;
    if (kx < -0.35) bits |= BTN.LEFT;
    if (kx > 0.35) bits |= BTN.RIGHT;
    if (ky < -0.5) bits |= BTN.UP;
    if (ky > 0.5) bits |= BTN.DOWN;
    stickBits.current = bits;
    sync();
  };
  const endStick = () => {
    stickTouch.current = null;
    stickBits.current = 0;
    if (knobRef.current) knobRef.current.style.transform = '';
    sync();
  };

  const s = bus.state;
  const me = s ? s.fighters[localIdx < 0 ? 0 : localIdx] : null;

  return (
    <div className="touch" style={{ opacity, ['--touch-scale' as string]: String(scale) }}>
      <div ref={stickRef} className="stick"
        onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); stickTouch.current = e.pointerId; onStick(e); }}
        onPointerMove={(e) => { if (stickTouch.current === e.pointerId) onStick(e); }}
        onPointerUp={endStick} onPointerCancel={endStick}>
        <div ref={knobRef} className="knob" />
      </div>
      <div className="tbtns">
        {BUTTONS.map((b) => {
          let extra = '';
          if (me && b.kind === 'skill') { const i = Number(b.id[1]) - 1; if (me.cooldowns[i] > 0 || me.energy < me.specialCosts[i]) extra = 'cd'; }
          if (me && b.kind === 'ult') extra = me.energy >= 100 ? 'ready' : 'cd';
          return (
            <div key={b.id} className={`tb ${pressed.has(b.id) ? 'on' : ''} ${extra}`}
              style={{ left: `${b.x}%`, top: `${b.y}%`, width: `calc(${b.size}px * var(--touch-scale))`, height: `calc(${b.size}px * var(--touch-scale))`, transform: 'translate(-50%, -50%)' }}
              onPointerDown={(e) => {
                (e.target as HTMLElement).setPointerCapture(e.pointerId);
                buttonBits.current.set(e.pointerId, b.bits);
                setPressed((p) => new Set(p).add(b.id));
                sync();
                try { navigator.vibrate?.(8); } catch { /* sem suporte */ }
              }}
              onPointerUp={(e) => { buttonBits.current.delete(e.pointerId); setPressed((p) => { const n = new Set(p); n.delete(b.id); return n; }); sync(); }}
              onPointerCancel={(e) => { buttonBits.current.delete(e.pointerId); setPressed((p) => { const n = new Set(p); n.delete(b.id); return n; }); sync(); }}>
              {b.label}
            </div>
          );
        })}
      </div>
    </div>
  );
}
