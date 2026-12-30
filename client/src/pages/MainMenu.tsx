import { useEffect, useState } from 'react';
import { ROSTER } from '@arena-zero/shared';
import { useApp, type Screen } from '../app/context';
import { net } from '../game/multiplayer/NetClient';
import { profile } from '../services/profile';

interface Item { label: string; hint: string; screen: Screen }

const ITEMS: Item[] = [
  { label: 'JOGAR ARCADE', hint: 'Seis lutas até o Primeiro Vazio', screen: { id: 'select', mode: 'arcade' } },
  { label: 'MULTIPLAYER ONLINE', hint: 'Partida rápida, ranqueada e salas privadas', screen: { id: 'online' } },
  { label: 'VERSUS', hint: 'Dois jogadores locais ou contra a CPU', screen: { id: 'select', mode: 'versus' } },
  { label: 'TREINAMENTO', hint: 'Boneco, dados de golpes e gravação', screen: { id: 'select', mode: 'training' } },
  { label: 'SOBREVIVÊNCIA', hint: 'Quantos você derruba com uma barra de vida?', screen: { id: 'select', mode: 'survival' } },
  { label: 'CRIAR PERSONAGEM', hint: 'Aparência, classe, estilo e habilidades', screen: { id: 'creator' } },
  { label: 'PERSONAGENS', hint: 'Histórias, golpes e cores alternativas', screen: { id: 'roster' } },
  { label: 'COMO JOGAR', hint: 'Tutorial de comandos e mecânicas', screen: { id: 'tutorial' } },
  { label: 'CONFIGURAÇÕES', hint: 'Áudio, gráficos, controles, acessibilidade', screen: { id: 'settings' } },
  { label: 'PERFIL', hint: 'Conta, progresso, missões e conquistas', screen: { id: 'profile' } },
];

export function MainMenu() {
  const { game, go, sfx } = useApp();
  const [, force] = useState(0);
  useEffect(() => profile.subscribe(() => force((x) => x + 1)), []);
  useEffect(() => {
    // vitrine do menu: um lutador aleatório em destaque
    const pool = ROSTER.filter((r) => !r.boss || profile.isUnlocked(r.id));
    const r = pool[Math.floor(Math.random() * pool.length)];
    const anims = [...new Set(Object.values(r.specials).map((s) => s.move.anim)), r.ultimate.move.anim];
    game.showShowcase([{ appearance: r.appearance, classId: r.classId, anims, victory: r.victory }], 'menu', r.color);
  }, [game]);
  const lv = profile.level;
  const exitable = document.fullscreenElement || window.matchMedia('(display-mode: standalone)').matches || window.opener;
  return (
    <div className="screen screen-dim grain">
      <div className="giant-zero">0</div>
      <div className="menu">
        <div className="menu-left">
          <h1 className="logo"><span className="a">ARENA</span><span className="z">ZERO</span><span className="tagline">JOGO DE LUTA 3D · BETA</span></h1>
          <nav className="menu-list" aria-label="Menu principal">
            {ITEMS.map((it, i) => (
              <button key={it.label} className="menu-item" style={{ animationDelay: `${0.05 + i * 0.045}s` }}
                onMouseEnter={() => sfx('uiHover')} onFocus={() => sfx('uiHover')}
                onClick={() => { sfx('uiClick'); go(it.screen); }}>
                <span className="num">{String(i + 1).padStart(2, '0')}</span>{it.label}<span className="hint">{it.hint}</span>
              </button>
            ))}
            {exitable && (
              <button className="menu-item" style={{ animationDelay: `${0.05 + ITEMS.length * 0.045}s` }} onClick={() => go({ id: 'exit' })}>
                <span className="num">{String(ITEMS.length + 1).padStart(2, '0')}</span>SAIR
              </button>
            )}
          </nav>
        </div>
      </div>
      <button className="menu-profile" onClick={() => { sfx('uiClick'); go({ id: 'profile' }); }}>
        <span className="lv">NV {lv.level}</span>
        <span>{profile.user?.username ?? 'Convidado'}<br /><small className="muted">{profile.data.title} · {profile.data.credits + (profile.user?.credits ?? 0)} moedas</small></span>
      </button>
      <div className="menu-foot">
        <span><i className={`dot ${net.status === 'conectado' ? '' : 'off'}`} /> {net.status === 'conectado' ? 'Online' : 'Offline'}</span>
        <span>GPU: {game.engine.level.toUpperCase()}</span>
        <span>v0.1 beta</span>
      </div>
    </div>
  );
}
