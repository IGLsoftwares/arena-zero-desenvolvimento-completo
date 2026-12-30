import { useEffect, useState, useSyncExternalStore } from 'react';
import type { HudBus, HudState, FighterHud, Announcement } from '../game/scenes/hud';
import { useApp } from '../app/context';
import { net } from '../game/multiplayer/NetClient';

function useHud(bus: HudBus): HudState | null {
  return useSyncExternalStore((cb) => bus.subscribe(cb), () => bus.state, () => bus.state);
}

function Side({ f, right, roundsToWin, portrait }: { f: FighterHud; right: boolean; roundsToWin: number; portrait?: string }) {
  const hpPct = Math.max(0, f.hp / f.maxHp) * 100;
  const lagPct = Math.max(hpPct, f.lag * 100);
  const shieldPct = Math.min(100, (f.shield / f.maxHp) * 100);
  const segs = [0, 1, 2, 3];
  return (
    <div className={`hud-side ${right ? 'right' : ''}`}>
      <div className="portrait" style={{ borderColor: f.color }}>{portrait ? <img src={portrait} alt="" /> : null}</div>
      <div className="bars">
        <div className="nameplate"><span style={{ color: f.awakened ? f.color : undefined }}>{f.name.toUpperCase()}</span><small>{f.title}</small></div>
        <div className={`hp ${hpPct < 25 ? 'low' : ''}`} role="progressbar" aria-valuenow={Math.round(hpPct)} aria-label={`Vida de ${f.name}`}>
          <i className="lag" style={{ width: `${lagPct}%` }} />
          <i className="cur" style={{ width: `${hpPct}%` }} />
          {shieldPct > 0 && <i className="shield" style={{ width: `${shieldPct}%` }} />}
        </div>
        <div className={`energy ${f.energy >= 100 ? 'full' : ''}`} aria-label={`Energia ${Math.round(f.energy)}`}>
          {segs.map((s) => <b key={s}><i style={{ width: `${Math.max(0, Math.min(1, (f.energy - s * 25) / 25)) * 100}%` }} /></b>)}
        </div>
        <div className="guard"><i style={{ width: `${(f.guard / f.guardMax) * 100}%` }} /></div>
        <div className="row" style={{ gap: 8, flexDirection: right ? 'row-reverse' : 'row' }}>
          <div className="wins">{Array.from({ length: roundsToWin }, (_, i) => <span key={i} className={i < f.wins ? 'on' : ''} />)}</div>
          <div className="skills">
            {[0, 1, 2].map((i) => {
              const ready = f.cooldowns[i] <= 0 && f.energy >= f.specialCosts[i];
              return <span key={i} className={`skill ${ready ? 'ok' : ''}`} title={f.specialNames[i]}>{i + 1}{f.cooldowns[i] > 0 && <span className="cd" style={{ height: `${Math.min(100, f.cooldowns[i] / 3)}%` }} />}</span>;
            })}
            <span className={`skill ${f.energy >= 100 ? 'ok' : ''}`} title={f.ultName} style={{ width: 'auto', padding: '0 5px' }}>SUP</span>
            {f.canAwaken && <span className="skill ok" style={{ width: 'auto', padding: '0 5px', borderColor: 'var(--gold)', color: 'var(--gold)' }}>DESP</span>}
          </div>
        </div>
      </div>
    </div>
  );
}

export function Hud({ bus, onPause }: { bus: HudBus; onPause: () => void }) {
  const { game, settings } = useApp();
  const s = useHud(bus);
  const [anns, setAnns] = useState<Announcement[]>([]);
  useEffect(() => bus.onAnnounce((a) => {
    setAnns((list) => [...list.filter((x) => x.kind === 'small' ? x.side !== a.side || a.kind !== 'small' : a.kind === 'small'), a].slice(-4));
    const ttl = a.kind === 'small' ? 900 : a.kind === 'win' || a.kind === 'lose' ? 4200 : a.kind === 'ult' ? 1400 : 1300;
    setTimeout(() => setAnns((list) => list.filter((x) => x.id !== a.id)), ttl);
  }), [bus]);
  if (!s) return null;
  const [a, b] = s.fighters;
  const p = game.portraits;
  const big = anns.filter((x) => x.kind !== 'small').slice(-1)[0];
  const smalls = anns.filter((x) => x.kind === 'small');
  const showSpeed = big?.kind === 'ult';
  return (
    <div className="hud">
      {showSpeed && <div className="speedlines" />}
      <div className="hud-top">
        <Side f={a} right={false} roundsToWin={s.roundsToWin} portrait={p[a.portrait]} />
        <div className={`timer ${s.timer <= 10 && !s.infinite ? 'low' : ''}`}>{s.infinite ? '∞' : s.timer}<small>ROUND {s.round}</small></div>
        <Side f={b} right roundsToWin={s.roundsToWin} portrait={p[b.portrait]} />
      </div>
      <button className="pause-btn" onClick={onPause} aria-label="Pausar">II</button>
      {s.online && <OnlineBadge />}
      {[a, b].map((f, i) => f.combo >= 2 && (
        <div key={`${i}-${f.combo}`} className={`combo ${i === 0 ? 'left' : 'right'}`}>
          <div className="n">{f.combo}</div><div className="t">GOLPES</div><div className="d">{f.comboDamage} de dano</div>
        </div>
      ))}
      {big && (
        <div className={`ann ${big.kind === 'ult' ? 'ult' : ''}`} key={big.id}>
          <div className="big" style={{ color: big.color ?? (big.kind === 'win' ? '#ffd36b' : big.kind === 'lose' ? '#ff2e4d' : '#f3efe6') }}>{big.text}</div>
          {big.sub && settings.accessibility.subtitles && <div className="sub" style={{ fontSize: `${settings.accessibility.subtitleSize}em` }}>{big.sub}</div>}
        </div>
      )}
      {smalls.map((x) => <div key={x.id} className={`ann-small s${x.side ?? '-'}`} style={{ color: x.color }}>{x.text}</div>)}
      {s.training && <TrainingPanel s={s} />}
      {settings.showFps && <div className="hud-fps">{s.fps} FPS · {game.engine.level.toUpperCase()} · {Math.round(game.engine.renderScale * 100)}%</div>}
    </div>
  );
}

function OnlineBadge() {
  const [ping, setPing] = useState(Math.round(net.rtt));
  useEffect(() => net.on('ping', (ms) => setPing(ms)), []);
  const color = ping < 80 ? '#3dffb0' : ping < 150 ? '#ffd36b' : '#ff2e4d';
  return <div className="netbadge"><i style={{ background: color }} /> {ping} ms</div>;
}

function TrainingPanel({ s }: { s: HudState }) {
  const t = s.training!;
  return (
    <div className="training-panel panel panel-pad">
      <div className="kicker">Dados do golpe</div>
      {t.frameData.length ? t.frameData.map((l, i) => <div key={i} style={{ fontWeight: i === 0 ? 700 : 400 }}>{l}</div>) : <div className="muted">Execute um golpe para ver os dados</div>}
      <div className="divider" />
      <div className="muted">Combo atual: <b style={{ color: 'var(--gold)' }}>{s.fighters[1].combo}</b> · Dano {s.fighters[1].comboDamage}</div>
      {t.recording && <div style={{ color: 'var(--crimson)' }}>● GRAVANDO ({Math.round(t.tape / 60)}s)</div>}
      {!t.recording && t.tape > 0 && <div className="muted">Gravação pronta: {Math.round(t.tape / 60)}s</div>}
    </div>
  );
}
