import { useEffect, useState } from 'react';
import { BUTTON_NAMES, type ButtonName } from '@arena-zero/shared';
import { useApp } from '../app/context';
import { Head, Seg, Slider, Tabs, Toggle } from '../components/ui';
import { BUTTON_LABELS, DEFAULT_KEYS_P1, DEFAULT_KEYS_P2 } from '../game/controls/InputManager';
import type { QualitySetting } from '../game/engine/Quality';
import { DEFAULT_SETTINGS, type Colorblind, type Settings } from '../services/settings';

type Tab = 'audio' | 'graficos' | 'controles' | 'acessibilidade';

export function SettingsPage() {
  const { settings, setSettings, game, sfx, toast } = useApp();
  const [tab, setTab] = useState<Tab>('audio');
  const [listen, setListen] = useState<{ p: 1 | 2; b: ButtonName } | null>(null);
  const s = settings;
  const up = (patch: (x: Settings) => void) => { const n = structuredClone(s); patch(n); setSettings(n); };

  useEffect(() => {
    if (!listen) return;
    const k = (e: KeyboardEvent) => {
      e.preventDefault();
      if (e.code === 'Escape') { setListen(null); return; }
      up((n) => { const map = listen.p === 1 ? n.controls.keysP1 : n.controls.keysP2; map[listen.b] = [e.code]; });
      sfx('uiClick');
      setListen(null);
    };
    window.addEventListener('keydown', k, { capture: true });
    return () => window.removeEventListener('keydown', k, { capture: true });
  });

  const keys = (p: 1 | 2) => {
    const map = p === 1 ? s.controls.keysP1 : s.controls.keysP2;
    return (
      <table className="table">
        <tbody>
          {BUTTON_NAMES.map((b) => (
            <tr key={b}>
              <td>{BUTTON_LABELS[b]}</td>
              <td style={{ textAlign: 'right' }}>
                <button className={`keycap ${listen?.p === p && listen.b === b ? 'listen' : ''}`} onClick={() => setListen({ p, b })}>
                  {listen?.p === p && listen.b === b ? 'aperte…' : map[b].map((c) => c.replace('Key', '').replace('Digit', '')).join(' / ')}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  };

  const st = game.engine;
  return (
    <div className="screen screen-solid">
      <Head kicker="Opções" title="Configurações" sub="As alterações são salvas automaticamente." right={<button className="btn ghost small" onClick={() => { setSettings(structuredClone(DEFAULT_SETTINGS)); toast('Configurações restauradas'); }}>Restaurar padrão</button>} />
      <div className="panel panel-pad scroll" style={{ flex: 1, minHeight: 0, maxWidth: 860 }}>
        <Tabs<Tab> value={tab} onChange={setTab} tabs={[{ id: 'audio', label: 'Áudio' }, { id: 'graficos', label: 'Gráficos e tela' }, { id: 'controles', label: 'Controles' }, { id: 'acessibilidade', label: 'Acessibilidade' }]} />
        {tab === 'audio' && <div className="col" style={{ maxWidth: 520 }}>
          <Slider label="Volume geral" value={s.volume.master} onChange={(v) => up((n) => { n.volume.master = v; })} />
          <Slider label="Música" value={s.volume.music} onChange={(v) => up((n) => { n.volume.music = v; })} />
          <Slider label="Efeitos sonoros" value={s.volume.sfx} onChange={(v) => up((n) => { n.volume.sfx = v; sfx('hitLight'); })} />
          <Toggle label="Locutor" value={s.accessibility.announcer} onChange={(v) => up((n) => { n.accessibility.announcer = v; })} hint="Anuncia rounds, início da luta e nocautes" />
          {s.accessibility.announcer && <div className="field"><span>Voz do locutor</span>
            <Seg<'gravada' | 'sintetizada'> options={[{ id: 'gravada', label: 'Gravada (inglês)' }, { id: 'sintetizada', label: 'Sintetizada (português)' }]} value={s.accessibility.announcerVoice} onChange={(v) => up((n) => { n.accessibility.announcerVoice = v; })} />
          </div>}
          <Toggle label="Sons gravados" value={s.recordedSfx} onChange={(v) => up((n) => { n.recordedSfx = v; })} hint="Impactos, bloqueios, espadas e magias gravados, em camada com a síntese" />
          <small className="muted">Música e efeitos base são originais, sintetizados em tempo real. Sons gravados e a locutora vêm de bancos de licença livre (CC0 e CC-BY 4.0); créditos em Perfil → Créditos e no arquivo ASSETS.md.</small>
        </div>}
        {tab === 'graficos' && <div className="col" style={{ maxWidth: 640 }}>
          <div className="field"><span>Qualidade gráfica</span>
            <Seg<QualitySetting> options={[{ id: 'auto', label: 'Automática' }, { id: 'baixa', label: 'Baixa' }, { id: 'media', label: 'Média' }, { id: 'alta', label: 'Alta' }, { id: 'ultra', label: 'Ultra' }]} value={s.quality} onChange={(v) => up((n) => { n.quality = v; })} />
          </div>
          <small className="muted">Atual: <b>{st.level.toUpperCase()}</b> · resolução dinâmica {Math.round(st.renderScale * 100)}% · GPU: {st.device.gpu}</small>
          <small className="muted">A qualidade controla resolução, sombras, reflexos planares, bloom, raios volumétricos, partículas, densidade de cenário e texturas. No modo automático, o jogo reduz a resolução e depois a qualidade quando o FPS cai.</small>
          <Toggle label="Mostrar FPS" value={s.showFps} onChange={(v) => up((n) => { n.showFps = v; })} />
          <Slider label="Tremor de câmera" value={s.camera.shake} onChange={(v) => up((n) => { n.camera.shake = v; })} />
          <Slider label="Distância da câmera" value={s.camera.distance} min={-1} max={2} step={0.1} onChange={(v) => up((n) => { n.camera.distance = v; })} format={(v) => (v > 0 ? `+${v.toFixed(1)}` : v.toFixed(1))} />
          <div className="row"><button className="btn small ghost" onClick={() => document.documentElement.requestFullscreen?.().catch(() => toast('Tela cheia indisponível'))}>Tela cheia</button></div>
        </div>}
        {tab === 'controles' && <div className="col">
          <div className="row wrap" style={{ alignItems: 'flex-start', gap: 24 }}>
            <div className="grow" style={{ minWidth: 280 }}><div className="kicker">Teclado · Jogador 1</div>{keys(1)}<button className="btn small ghost" onClick={() => up((n) => { n.controls.keysP1 = structuredClone(DEFAULT_KEYS_P1); })}>Padrão</button></div>
            <div className="grow" style={{ minWidth: 280 }}><div className="kicker">Teclado · Jogador 2 (versus local)</div>{keys(2)}<button className="btn small ghost" onClick={() => up((n) => { n.controls.keysP2 = structuredClone(DEFAULT_KEYS_P2); })}>Padrão</button></div>
          </div>
          <div className="divider" />
          <div className="kicker">Controle (gamepad)</div>
          <small className="muted">A: pular · X: leve · Y: pesado · B: especial 1 · LB: esquiva · RB: defesa · LT/RT: especiais 2 e 3 · LT+RT ou R3: supremo · Start: pausa. Analógico: movimento lateral e profundidade (para baixo forte = agachar). {game.input.anyGamepad() ? '✔ Controle detectado.' : 'Nenhum controle detectado.'}</small>
          <Slider label="Zona morta do analógico" value={s.controls.deadzone} min={0.1} max={0.7} onChange={(v) => up((n) => { n.controls.deadzone = v; })} />
          <Toggle label="Analógico para baixo forte = agachar" value={s.controls.stickCrouch} onChange={(v) => up((n) => { n.controls.stickCrouch = v; })} />
          <div className="kicker">Toque</div>
          <Slider label="Tamanho dos botões" value={s.controls.touchScale} min={0.7} max={1.4} onChange={(v) => up((n) => { n.controls.touchScale = v; })} />
          <Slider label="Opacidade dos botões" value={s.controls.touchOpacity} min={0.3} max={1} onChange={(v) => up((n) => { n.controls.touchOpacity = v; })} />
          <Toggle label="Vibração" value={s.controls.vibration} onChange={(v) => up((n) => { n.controls.vibration = v; })} />
          <Toggle label="Comandos simplificados (assistência)" value={s.controls.simpleMode} onChange={(v) => up((n) => { n.controls.simpleMode = v; })} hint="Segurar o ataque leve dispara o Especial 1 automaticamente" />
        </div>}
        {tab === 'acessibilidade' && <div className="col" style={{ maxWidth: 560 }}>
          <Toggle label="Alto contraste" value={s.accessibility.highContrast} onChange={(v) => up((n) => { n.accessibility.highContrast = v; })} />
          <div className="field"><span>Modo para daltonismo</span>
            <Seg<Colorblind> options={[{ id: 'nenhum', label: 'Nenhum' }, { id: 'protanopia', label: 'Protanopia' }, { id: 'deuteranopia', label: 'Deuteranopia' }, { id: 'tritanopia', label: 'Tritanopia' }]} value={s.accessibility.colorblind} onChange={(v) => up((n) => { n.accessibility.colorblind = v; })} />
          </div>
          <Toggle label="Reduzir flashes" value={s.accessibility.reduceFlashes} onChange={(v) => up((n) => { n.accessibility.reduceFlashes = v; })} hint="Diminui clarões de impacto e do golpe supremo" />
          <Slider label="Tamanho da interface" value={s.accessibility.uiScale} min={0.8} max={1.4} onChange={(v) => up((n) => { n.accessibility.uiScale = v; })} />
          <Toggle label="Legendas e falas de vitória" value={s.accessibility.subtitles} onChange={(v) => up((n) => { n.accessibility.subtitles = v; })} />
          <Slider label="Tamanho das legendas" value={s.accessibility.subtitleSize} min={0.8} max={1.8} onChange={(v) => up((n) => { n.accessibility.subtitleSize = v; })} />
          <small className="muted">Idioma: Português (Brasil).</small>
        </div>}
      </div>
    </div>
  );
}
