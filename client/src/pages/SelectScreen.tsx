import { useEffect, useMemo, useState } from 'react';
import {
  AI_PROFILES, ARENAS, CLASSES, ELEMENT_COLOR, ROSTER, ROSTER_BY_ID, SKINS, applySkin, buildArcadeLadder, buildFighterDef,
  type Difficulty, type FighterLoadout,
} from '@arena-zero/shared';
import { useApp, type SelectMode } from '../app/context';
import { audio } from '../game/audio/AudioEngine';
import { Attr, Head, Seg } from '../components/ui';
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
    return { name: r.name, title: r.title, classId: r.classId, color: r.color, attrs: r.attributes, bio: r.bio, appearance: applySkin(r.appearance, l.skin ?? 0), roster: r };
  }
  const c = l.character;
  return { name: c.name, title: `${CLASSES[c.classId].name} · ${c.style}`, classId: c.classId, color: c.appearance.accent, attrs: CLASSES[c.classId].attributes, bio: CLASSES[c.classId].description, appearance: c.appearance, roster: null };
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
    const entries = (two ? [p1, p2] : [focus]).map((l) => {
      const i = info(l);
      const anims = i.roster ? [...i.roster.specials.map((s) => s.move.anim), i.roster.ultimate.move.anim] : ['heavyPunch'];
      return { appearance: i.appearance, classId: i.classId, anims, victory: i.roster?.victory };
    });
    game.showShowcase(entries, two ? 'versus' : 'center', info(two ? (picker === 0 ? p1 : p2) : focus).color);
  }, [game, p1, p2, focus, two, picker]);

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

  const tile = (l: FighterLoadout, key: string, label: string, img?: string, locked = false, badge?: string) => {
    const sel1 = JSON.stringify({ ...p1, skin: undefined }) === JSON.stringify({ ...l, skin: undefined });
    const sel2 = two && JSON.stringify({ ...p2, skin: undefined }) === JSON.stringify({ ...l, skin: undefined });
    return (
      <button key={key} className={`char-tile ${sel1 ? 'sel-1' : ''} ${sel2 ? 'sel-2' : ''} ${locked ? 'locked' : ''}`}
        onMouseEnter={() => { sfx('uiHover'); if (!locked) setFocus(l); }} onClick={() => !locked ? assign(l) : toast('Termine o Arcade para desbloquear')}>
        {img ? <img src={img} alt="" draggable={false} /> : <span className="display" style={{ fontSize: '2em', display: 'grid', placeItems: 'center', height: '100%' }}>{label[0]}</span>}
        {badge && <span className="badge">{badge}</span>}
        <span className="nm">{locked ? '???' : label}</span>
      </button>
    );
  };

  const [k, t] = MODE_TITLE[mode];
  return (
    <div className="screen">
      <Head kicker={k} title={t} right={
        <div className="row">
          {two && <Seg options={[{ id: 0 as const, label: 'Escolher J1' }, { id: 1 as const, label: mode === 'training' ? 'Escolher boneco' : 'Escolher J2' }]} value={picker} onChange={(v) => { setPicker(v); setFocus(v === 0 ? p1 : p2); }} />}
          <button className="btn hot" onClick={confirm}>{mode === 'online' ? 'Confirmar' : 'Lutar'} ›</button>
        </div>
      } />
      <div className="select-wrap">
        <div className="panel panel-pad scroll col" style={{ minHeight: 0 }}>
          <div className="kicker">Elenco</div>
          <div className="char-grid">
            {ROSTER.map((r) => tile({ kind: 'roster', id: r.id }, r.id, r.name, portraits[r.id], !!r.unlock && !profile.isUnlocked(r.id), r.boss ? 'CHEFE' : undefined))}
            <button className="char-tile random" onClick={random} onMouseEnter={() => sfx('uiHover')} title="Personagem aleatório">?<span className="nm">Aleatório</span></button>
          </div>
          {customs.length > 0 && <>
            <div className="kicker" style={{ marginTop: 8 }}>Criados por você</div>
            <div className="char-grid">{customs.map((c) => tile({ kind: 'custom', character: c }, c.id ?? c.name, c.name, undefined, false, CLASSES[c.classId].name.slice(0, 4).toUpperCase()))}</div>
          </>}
          <button className="btn ghost small" onClick={() => go({ id: 'creator' })}>+ Criar personagem</button>
        </div>
        <div aria-hidden />
        <div className="panel panel-pad scroll col char-info" style={{ minHeight: 0 }}>
          <div>
            <div className="ttl">{CLASSES[cur.classId].name} · {cur.title}</div>
            <div className="name" style={{ color: cur.color }}>{cur.name}</div>
          </div>
          <p className="muted" style={{ fontSize: '0.82em', margin: 0 }}>{cur.bio}</p>
          <Attr label="Força" value={cur.attrs.forca} />
          <Attr label="Velocidade" value={cur.attrs.velocidade} />
          <Attr label="Defesa" value={cur.attrs.defesa} />
          <Attr label="Alcance" value={cur.attrs.alcance} />
          <Attr label="Técnica" value={cur.attrs.tecnica} />
          <div className="divider" />
          {moves.map((m, i) => m && (
            <div className="move-row" key={m.id}><span>{m.name}{m.energyCost ? <small className="muted"> · {m.energyCost} energia</small> : null}</span><span className="k">{['ESP 1', 'ESP 2', 'ESP 3', 'SUPREMO'][i]}</span></div>
          ))}
          {focus.kind === 'roster' && (
            <>
              <div className="kicker" style={{ marginTop: 6 }}>Cores</div>
              <div className="seg">
                {SKINS.map((s) => {
                  const owned = s.id === 0 || profile.isUnlocked(`skin:${focus.id}:${s.id}`);
                  return <button key={s.id} className={(focus.skin ?? 0) === s.id ? 'on' : ''} onClick={() => setSkin(s.id)} title={s.how}>{owned ? s.name : `🔒 ${s.name}`}</button>;
                })}
              </div>
            </>
          )}
          {(mode === 'arcade' || mode === 'survival' || mode === 'cpu' || (mode === 'versus' && !p2Human)) && <>
            <div className="kicker" style={{ marginTop: 6 }}>Dificuldade</div>
            <Seg options={DIFFS.map((d) => ({ id: d, label: AI_PROFILES[d].label }))} value={diff} onChange={setDiff} />
            <small className="muted">{AI_PROFILES[diff].description}</small>
          </>}
          {mode === 'versus' && <>
            <div className="kicker" style={{ marginTop: 6 }}>Jogador 2</div>
            <Seg options={[{ id: 'h', label: 'Humano (teclado 2 / controle 2)' }, { id: 'c', label: 'CPU' }]} value={p2Human ? 'h' : 'c'} onChange={(v) => setP2Human(v === 'h')} />
            <div className="kicker" style={{ marginTop: 6 }}>Rounds</div>
            <Seg options={[{ id: 1, label: 'Melhor de 1' }, { id: 2, label: 'Melhor de 3' }, { id: 3, label: 'Melhor de 5' }]} value={rounds} onChange={setRounds} />
          </>}
          {(two || mode === 'online') && mode !== 'online' && <>
            <div className="kicker" style={{ marginTop: 6 }}>Arena</div>
            <div className="seg">
              <button className={arena === 'random' ? 'on' : ''} onClick={() => setArena('random')}>Aleatória</button>
              {ARENAS.map((a) => <button key={a.id} className={arena === a.id ? 'on' : ''} onClick={() => setArena(a.id)} style={{ borderLeft: `3px solid ${a.color}` }}>{a.name}</button>)}
            </div>
          </>}
          <small className="muted" style={{ color: ELEMENT_COLOR[def.element] }}>Elemento: {def.element}</small>
        </div>
      </div>
    </div>
  );
}
