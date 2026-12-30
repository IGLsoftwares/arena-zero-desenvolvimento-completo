import { useEffect, useMemo, useState } from 'react';
import {
  AI_PROFILES, ARENAS, CLASSES, ELEMENT_COLOR, ROSTER, ROSTER_BY_ID, SKINS, applySkin, buildArcadeLadder, buildFighterDef,
  type Difficulty, type FighterLoadout,
} from '@arena-zero/shared';
import { useApp, type SelectMode } from '../app/context';
import { audio } from '../game/audio/AudioEngine';
import { Attr, Head } from '../components/ui';
import { profile } from '../services/profile';

const MODE_TITLE: Record<SelectMode, [string, string]> = {
  arcade: ['Modo Arcade', 'Escolha seu lutador'],
  versus: ['Versus', 'Jogador 1 contra Jogador 2 ou CPU'],
  cpu: ['Contra a CPU', 'Escolha os lutadores'],
  training: ['Treinamento', 'Escolha seu lutador e o boneco'],
  survival: ['Sobrevivência', 'Uma barra de vida. Quantos você derruba?'],
  online: ['Online', 'Escolha seu lutador para a partida'],
};

export const DIFFS: Difficulty[] = ['muito_facil', 'facil', 'normal', 'dificil', 'extremo', 'especialista'];

function info(l: FighterLoadout) {
  if (l.kind === 'roster') {
    const r = ROSTER_BY_ID[l.id];
    return { name: r.name, title: r.title, classId: r.classId, color: r.color, attrs: r.attributes, bio: r.bio, appearance: applySkin(r.appearance, l.skin ?? 0), roster: r, style: r.style as string };
  }
  const c = l.character;
  return { name: c.name, title: `${CLASSES[c.classId].name} · ${c.style}`, classId: c.classId, color: c.appearance.accent, attrs: CLASSES[c.classId].attributes, bio: CLASSES[c.classId].description, appearance: c.appearance, roster: null, style: c.style as string };
}

export function SelectScreen({ mode }: { mode: SelectMode }) {
  const { game, go, sfx, beginFight, setArcade, setSurvival, lastSelect, toast, settings } = useApp();
  useEffect(() => {
    const t = setTimeout(() => audio.speak('select_your_character', 'Escolha seu lutador', { enabled: settings.accessibility.announcer, mode: settings.accessibility.announcerVoice }), 250);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const two = mode === 'versus' || mode === 'cpu' || mode === 'training';
  const [picker, setPicker] = useState<0 | 1>(0);
  const [p1, setP1] = useState<FighterLoadout>(lastSelect.p1 ?? { kind: 'roster', id: 'tora' });
  const [p2, setP2] = useState<FighterLoadout>(lastSelect.p2 ?? { kind: 'roster', id: 'yuzuki' });
  const [focus, setFocus] = useState<FighterLoadout>(p1);
  const [diff, setDiff] = useState<Difficulty>(lastSelect.difficulty ?? 'normal');
  const [arena, setArena] = useState<string>(lastSelect.arena ?? 'random');
  const [p2Human, setP2Human] = useState(mode === 'versus');
  const [rounds, setRounds] = useState(2);
  const portraits = game.portraits;
  const customs = profile.data.characters;
  const available = ROSTER.filter((r) => !r.unlock || profile.isUnlocked(r.id));

  // vitrine 3D
  useEffect(() => {
    // um lutador grande à direita (o que está em foco), girável; a grade de cartões fica à esquerda
    const i = info(focus);
    const anims = i.roster ? [...i.roster.specials.map((s) => s.move.anim), i.roster.ultimate.move.anim] : ['heavyPunch'];
    game.showShowcase([{ appearance: i.appearance, classId: i.classId, anims, victory: i.roster?.victory, intro: i.roster?.intro, modelUrl: i.roster?.modelUrl, style: i.style }], 'select', i.color);
  }, [game, focus]);

  const assign = (l: FighterLoadout) => {
    sfx('uiClick');
    setFocus(l);
    if (!two || picker === 0) { setP1(l); if (two) setPicker(1); } else setP2(l);
  };
  const random = () => {
    const r = available.filter((x) => !x.boss)[Math.floor(Math.random() * available.filter((x) => !x.boss).length)];
    assign({ kind: 'roster', id: r.id });
  };
  const cur = info(focus);
  const def = useMemo(() => buildFighterDef(focus), [focus]);
  const moves = (['S1', 'S2', 'S3', 'ULT'] as const).map((s) => def.moves[def.slots[s]!]);

  const setSkin = (skin: number) => {
    if (focus.kind !== 'roster') return;
    const key = `skin:${focus.id}:${skin}`;
    if (skin > 0 && !profile.isUnlocked(key)) {
      const sk = SKINS[skin];
      if (sk.price > 0 && profile.buySkin(focus.id, skin, sk.price)) { sfx('coins'); toast(`Cor "${sk.name}" desbloqueada!`); }
      else { toast(sk.price > 0 ? `Precisa de ${sk.price} moedas` : sk.how); return; }
    }
    const l: FighterLoadout = { kind: 'roster', id: focus.id, skin };
    setFocus(l);
    if (!two || picker === 0) setP1(l); else setP2(l);
  };

  const arenaId = () => (arena === 'random' ? ARENAS[Math.floor(Math.random() * ARENAS.length)].id : arena);

  const confirm = () => {
    sfx('uiConfirm');
    switch (mode) {
      case 'arcade': {
        const ladder = buildArcadeLadder(p1.kind === 'roster' ? p1.id : null, diff, (Math.random() * 1e9) >>> 0);
        setArcade({ player: p1, difficulty: diff, ladder, stage: 0, score: 0, continues: 3 });
        go({ id: 'vs' });
        break;
      }
      case 'versus':
      case 'cpu':
        beginFight({ kind: p2Human ? 'versus' : 'cpu', loadouts: [p1, p2], arenaId: arenaId(), difficulty: diff, sides: ['human', p2Human ? 'human2' : 'ai'], roundsToWin: rounds });
        break;
      case 'training':
        beginFight({ kind: 'training', loadouts: [p1, p2], arenaId: arenaId(), difficulty: diff, sides: ['human', 'dummy'], training: { dummy: 'parado', cpuLevel: 'normal', infiniteHp: true, infiniteEnergy: true, showHitboxes: false, showFrameData: true } });
        break;
      case 'survival': {
        setSurvival({ player: p1, difficulty: diff, wins: 0, hp: 1 });
        const opp = available.filter((r) => !r.boss && (p1.kind !== 'roster' || r.id !== p1.id));
        const o = opp[Math.floor(Math.random() * opp.length)];
        beginFight({ kind: 'survival', loadouts: [p1, { kind: 'roster', id: o.id }], arenaId: o.homeArena, difficulty: diff, sides: ['human', 'ai'], roundsToWin: 1 });
        break;
      }
      case 'online':
        lastSelect.p1 = p1;
        go({ id: 'online' });
        break;
    }
  };

  // lista navegável (teclado/controle): elenco disponível + criados
  const entries: { l: FighterLoadout; key: string; locked: boolean; boss: boolean }[] = [
    ...ROSTER.map((r) => ({ l: { kind: 'roster', id: r.id } as FighterLoadout, key: r.id, locked: !!r.unlock && !profile.isUnlocked(r.id), boss: !!r.boss })),
    ...customs.map((c) => ({ l: { kind: 'custom', character: c } as FighterLoadout, key: c.id ?? c.name, locked: false, boss: false })),
  ];
  const same = (a: FighterLoadout, b: FighterLoadout) => JSON.stringify({ ...a, skin: undefined }) === JSON.stringify({ ...b, skin: undefined });
  const focusIdx = Math.max(0, entries.findIndex((e) => same(e.l, focus)));
  const move = (d: number) => {
    const n = entries.length;
    for (let k = 1; k <= n; k++) { const e = entries[(focusIdx + d * k + n * 4) % n]; if (!e.locked) { sfx('uiHover'); setFocus(e.l); return; } }
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'SELECT') return;
      if (e.code === 'ArrowRight') move(1);
      else if (e.code === 'ArrowLeft') move(-1);
      else if (e.code === 'ArrowDown') move(3);
      else if (e.code === 'ArrowUp') move(-3);
      else if (e.code === 'Enter' || e.code === 'Space') { const en = entries[focusIdx]; if (en && !en.locked) assign(en.l); }
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const card = (e: (typeof entries)[number]) => {
    const i = info(e.l);
    const style = CLASSES[i.classId].styles.find((x) => x.id === i.style)?.label ?? '';
    const sel1 = same(p1, e.l);
    const sel2 = two && same(p2, e.l);
    const img = e.l.kind === 'roster' ? portraits[e.l.id] : undefined;
    const bar = (v: number) => <span className="sb"><i style={{ width: `${(v / 10) * 100}%` }} /></span>;
    return (
      <button key={e.key} className={`fcard ${same(focus, e.l) ? 'focus' : ''} ${sel1 ? 'p1' : ''} ${sel2 ? 'p2' : ''} ${e.locked ? 'locked' : ''}`} style={{ ['--c' as string]: i.color }}
        onMouseEnter={() => { if (!e.locked) setFocus(e.l); }} onClick={() => (!e.locked ? assign(e.l) : toast('Termine o Arcade para desbloquear'))}>
        <span className="art">{img ? <img src={img} alt="" draggable={false} /> : <span className="initial">{i.name[0]}</span>}</span>
        {sel1 && <span className="tag1">J1</span>}{sel2 && <span className="tag2">{mode === 'training' ? 'BONECO' : 'J2'}</span>}
        {e.boss && <span className="tagb">CHEFE</span>}
        <span className="info">
          <b>{e.locked ? '???' : i.name}</b>
          <small>{e.locked ? 'Bloqueado' : `${CLASSES[i.classId].name} · ${style}`}</small>
          {!e.locked && <span className="stats"><em>FOR</em>{bar(i.attrs.forca)}<em>VEL</em>{bar(i.attrs.velocidade)}<em>TÉC</em>{bar(i.attrs.tecnica)}</span>}
        </span>
      </button>
    );
  };

  const [k, t] = MODE_TITLE[mode];
  const style = CLASSES[cur.classId].styles.find((x) => x.id === cur.style)?.label ?? '';
  return (
    <div className="screen select2">
      <Head kicker={k} title={t} />
      <div className="sel-body">
        <div className="sel-grid-frame">
          <div className="sel-grid">
            {entries.map(card)}
            <button className="fcard random" onClick={random} onMouseEnter={() => sfx('uiHover')} title="Personagem aleatório">
              <span className="art"><span className="initial">?</span></span>
              <span className="info"><b>Aleatório</b><small>Sorteia um lutador</small></span>
            </button>
            <button className="fcard random" onClick={() => go({ id: 'creator' })} onMouseEnter={() => sfx('uiHover')}>
              <span className="art"><span className="initial">+</span></span>
              <span className="info"><b>Criar</b><small>Novo personagem</small></span>
            </button>
          </div>
        </div>
        <div className="sel-side">
          <div className="sel-hero">
            <div className="kicker" style={{ color: cur.color }}>{CLASSES[cur.classId].name} · {style}</div>
            <div className="name" style={{ color: cur.color }}>{cur.name}</div>
            <div className="ttl">{cur.title}</div>
          </div>
          <div className="sel-sheet panel panel-pad scroll">
            <p className="muted bio">{cur.bio}</p>
            <Attr label="Força" value={cur.attrs.forca} />
            <Attr label="Velocidade" value={cur.attrs.velocidade} />
            <Attr label="Defesa" value={cur.attrs.defesa} />
            <Attr label="Alcance" value={cur.attrs.alcance} />
            <Attr label="Técnica" value={cur.attrs.tecnica} />
            <div className="divider" />
            {moves.map((m, i) => m && (
              <div className="move-row" key={m.id}><span>{m.name}{m.energyCost ? <small className="muted"> · {m.energyCost}</small> : null}</span><span className="k">{['ESP 1', 'ESP 2', 'ESP 3', 'SUPREMO'][i]}</span></div>
            ))}
            {focus.kind === 'roster' && (
              <div className="seg" style={{ marginTop: 6 }}>
                {SKINS.map((sk) => {
                  const owned = sk.id === 0 || profile.isUnlocked(`skin:${focus.id}:${sk.id}`);
                  return <button key={sk.id} className={(focus.skin ?? 0) === sk.id ? 'on' : ''} onClick={() => setSkin(sk.id)} title={sk.how}>{owned ? sk.name : `🔒 ${sk.name}`}</button>;
                })}
              </div>
            )}
            <small className="muted" style={{ color: ELEMENT_COLOR[def.element] }}>Elemento: {def.element} · arraste o lutador para girar</small>
          </div>
        </div>
      </div>
      <div className="sel-bar">
        {two && <>
          <button className={`btn small ${picker === 0 ? 'hot' : 'ghost'}`} onClick={() => { setPicker(0); setFocus(p1); }}>J1: {info(p1).name}</button>
          <button className={`btn small ${picker === 1 ? 'hot' : 'ghost'}`} onClick={() => { setPicker(1); setFocus(p2); }}>{mode === 'training' ? 'Boneco' : 'J2'}: {info(p2).name}</button>
        </>}
        <button className="btn small ghost arrow" onClick={() => move(-1)} aria-label="Anterior">‹</button>
        <button className="btn small ghost arrow" onClick={() => move(1)} aria-label="Próximo">›</button>
        <span className="grow" />
        {(mode === 'arcade' || mode === 'survival' || mode === 'cpu' || (mode === 'versus' && !p2Human)) && (
          <label className="mini-select">Dificuldade
            <select value={diff} onChange={(e) => setDiff(e.target.value as Difficulty)}>{DIFFS.map((d) => <option key={d} value={d}>{AI_PROFILES[d].label}</option>)}</select>
          </label>
        )}
        {mode === 'versus' && <>
          <label className="mini-select">J2
            <select value={p2Human ? 'h' : 'c'} onChange={(e) => setP2Human(e.target.value === 'h')}><option value="h">Humano</option><option value="c">CPU</option></select>
          </label>
          <label className="mini-select">Rounds
            <select value={rounds} onChange={(e) => setRounds(Number(e.target.value))}><option value={1}>Melhor de 1</option><option value={2}>Melhor de 3</option><option value={3}>Melhor de 5</option></select>
          </label>
        </>}
        {two && (
          <label className="mini-select">Arena
            <select value={arena} onChange={(e) => setArena(e.target.value)}><option value="random">Aleatória</option>{ARENAS.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
          </label>
        )}
        <button className="btn ghost" onClick={() => go({ id: 'menu' })}>Voltar</button>
        <button className="btn hot" onClick={confirm}>{mode === 'online' ? 'Confirmar' : 'Lutar'} ›</button>
      </div>
    </div>
  );
}
