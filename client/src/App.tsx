import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ROSTER_BY_ID, type FighterLoadout } from '@arena-zero/shared';
import { Ctx, type AppCtx, type ArcadeRun, type FightSetup, type LastResult, type Screen, type SurvivalRun } from './app/context';
import { audio } from './game/audio/AudioEngine';
import { Game } from './game/Game';
import { LocalMatch } from './game/match/MatchController';
import { OnlineMatch } from './game/match/OnlineMatch';
import { net } from './game/multiplayer/NetClient';
import { loadSettings, saveSettings, type Settings } from './services/settings';
import { profile } from './services/profile';
import { LoadingScreen } from './components/LoadingScreen';
import { RotateDevice, useLandscapeGuard } from './components/RotateDevice';
import { MainMenu } from './pages/MainMenu';
import { SelectScreen } from './pages/SelectScreen';
import { FightPage } from './pages/FightPage';
import { VsScreen, ResultsScreen, EndingScreen } from './pages/ArcadeScreens';
import { CreatorPage } from './pages/CreatorPage';
import { RosterPage } from './pages/RosterPage';
import { SettingsPage } from './pages/SettingsPage';
import { ProfilePage } from './pages/ProfilePage';
import { OnlinePage } from './pages/OnlinePage';
import { TutorialPage } from './pages/TutorialPage';
import { ExitScreen } from './pages/ExitScreen';

export function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [game, setGame] = useState<Game | null>(null);
  const [settings, setSettingsState] = useState<Settings>(loadSettings);
  const [screen, setScreen] = useState<Screen>({ id: 'menu' });
  const [loading, setLoading] = useState({ p: 0, label: 'Carregando', done: false });
  const [started, setStarted] = useState(false);
  const [toastMsg, setToast] = useState<string | null>(null);
  const [setup, setSetup] = useState<FightSetup | null>(null);
  const [arcade, setArcade] = useState<ArcadeRun | null>(null);
  const [survival, setSurvival] = useState<SurvivalRun | null>(null);
  const [result, setResult] = useState<LastResult | null>(null);
  const [match, setMatch] = useState<LocalMatch | OnlineMatch | null>(null);
  const [matchSeq, setMatchSeq] = useState(0);
  const lastSelect = useRef<AppCtx['lastSelect']>({});
  const portrait = useLandscapeGuard();
  const toastTimer = useRef<number>(0);

  // inicialização do motor
  useEffect(() => {
    if (!canvasRef.current || game) return;
    const g = new Game(canvasRef.current, settings);
    setGame(g);
    (window as unknown as { __az: Game }).__az = g;
    if (import.meta.env.DEV) (window as unknown as { __audio: typeof audio }).__audio = audio;
    void profile.restoreSession();
    g.init((p, label) => setLoading({ p, label, done: false })).then(() => setLoading({ p: 1, label: 'Pronto', done: true }));
  }, [game, settings]);

  const toast = useCallback((msg: string) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  const sfx = useCallback((name: string) => audio.play(name, { ui: true }), []);

  const setSettings = useCallback((s: Settings) => {
    setSettingsState(s);
    saveSettings(s);
    game?.applySettings(s);
  }, [game]);

  // notificações de conquistas
  useEffect(() => profile.subscribe(() => {
    while (profile.newly.length) { const n = profile.newly.shift()!; toast(`Conquista desbloqueada: ${n}`); }
  }), [toast]);

  const go = useCallback((s: Screen) => {
    setScreen(s);
    if (s.id === 'menu') audio.playMusic('menu');
  }, []);

  const beginFight = useCallback((st: FightSetup) => {
    if (!game) return;
    setSetup(st);
    lastSelect.current = { p1: st.loadouts[0], p2: st.loadouts[1], arena: st.arenaId, difficulty: st.difficulty };
    let m: LocalMatch | OnlineMatch;
    if (st.online) m = new OnlineMatch(net, st.online, game.input);
    else {
      m = new LocalMatch({
        kind: st.kind, loadouts: st.loadouts, input: game.input, sides: st.sides, difficulty: st.difficulty,
        config: { arenaId: st.arenaId, roundsToWin: st.roundsToWin ?? 2, roundSeconds: st.roundSeconds ?? 99 }, training: st.training,
      });
      if (st.kind === 'survival' && survival) {
        const f = m.sim.state.fighters[0];
        f.hp = Math.max(1, Math.round(f.maxHp * survival.hp));
      }
    }
    setMatch(m);
    setMatchSeq((n) => n + 1);
    setScreen({ id: 'fight' });
  }, [game, survival]);

  // multiplayer: início de partida vindo do servidor (fila, sala ou reconexão)
  useEffect(() => net.on('matchStart', (start) => {
    const me = start.you;
    const l = start.loadouts;
    beginFight({ kind: 'online', loadouts: l, arenaId: start.config.arenaId, difficulty: 'normal', sides: me === 0 ? ['human', 'ai'] : ['ai', 'human'], online: start });
  }), [beginFight]);

  // primeiro gesto: libera áudio e tela cheia/orientação em celulares
  const unlockGesture = useCallback(() => {
    audio.unlock();
    audio.playMusic('menu');
    if (game?.engine.device.mobile) {
      const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> };
      const req = el.requestFullscreen?.bind(el) ?? el.webkitRequestFullscreen?.bind(el);
      const so = (window.screen as unknown as { orientation?: { lock?: (o: string) => Promise<void> } }).orientation;
      // a API Screen Orientation só trava a orientação em tela cheia
      req?.({ navigationUI: 'hide' } as FullscreenOptions)?.then(() => so?.lock?.('landscape')).catch(() => undefined);
    }
    setStarted(true);
  }, [game]);

  const ctx: AppCtx | null = useMemo(() => game && {
    game, settings, setSettings, go, toast, sfx, beginFight, arcade, setArcade, survival, setSurvival,
    setup, result, setResult, lastSelect: lastSelect.current,
  }, [game, settings, setSettings, go, toast, sfx, beginFight, arcade, survival, setup, result]);

  const root = `ui-root ${settings.accessibility.highContrast ? 'hc' : ''} cb-${settings.accessibility.colorblind}`;

  return (
    <>
      <canvas ref={canvasRef} className="game-canvas" />
      {ctx && (
        <Ctx.Provider value={ctx}>
          <div className={root} style={{ ['--ui-scale' as string]: String(settings.accessibility.uiScale) }}>
            {loading.done && started && renderScreen(screen, match, setMatch, matchSeq)}
          </div>
          {(!loading.done || !started) && <LoadingScreen progress={loading.p} label={loading.label} ready={loading.done} onStart={unlockGesture} />}
        </Ctx.Provider>
      )}
      {portrait && <RotateDevice />}
      {toastMsg && <div className="toast">{toastMsg}</div>}
    </>
  );
}

function renderScreen(s: Screen, match: LocalMatch | OnlineMatch | null, setMatch: (m: LocalMatch | OnlineMatch | null) => void, seq: number) {
  switch (s.id) {
    case 'menu': return <MainMenu />;
    case 'select': return <SelectScreen mode={s.mode} key={s.mode} />;
    case 'vs': return <VsScreen />;
    case 'fight': return match ? <FightPage key={seq} match={match} onExit={() => setMatch(null)} /> : <MainMenu />;
    case 'results': return <ResultsScreen />;
    case 'ending': return <EndingScreen />;
    case 'creator': return <CreatorPage edit={s.edit} />;
    case 'roster': return <RosterPage />;
    case 'settings': return <SettingsPage />;
    case 'profile': return <ProfilePage />;
    case 'online': return <OnlinePage />;
    case 'tutorial': return <TutorialPage />;
    case 'exit': return <ExitScreen />;
  }
}

/** utilitário compartilhado pelas páginas */
export function loadoutLabel(l: FighterLoadout): string {
  return l.kind === 'roster' ? ROSTER_BY_ID[l.id]?.name ?? l.id : l.character.name;
}
