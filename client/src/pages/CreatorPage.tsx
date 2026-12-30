import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ABILITY_LIBRARY, ACCESSORIES, BODY_TYPES, BROW_STYLES, CLASS_LIST, CLASSES, DEFAULT_APPEARANCE, ELEMENTS, EYE_STYLES,
  HAIR_STYLES, MARKINGS, OUTFITS, SKIN_TONES, WEAPONS, sanitizeName, FACE_SHAPES, FACIAL_HAIR, GLOVES, SHOES, BOTTOMS, ACCESSORY_CONFLICTS,
  type AppearanceConfig, type ClassId, type CustomCharacter, type Element,
} from '@arena-zero/shared';
import { useApp } from '../app/context';
import { Head, Seg, Slider, Swatches, Tabs, Toggle, Attr } from '../components/ui';
import { profile } from '../services/profile';

const PALETTE = ['#ff2e4d', '#ff6a3d', '#ffb347', '#ffd36b', '#3dffb0', '#38e1ff', '#4f7bff', '#8a5cff', '#ff2bd6', '#f3efe6', '#9aa0aa', '#1d1f2b', '#0b0a14'];
const HAIR = ['#0c0c12', '#2a1210', '#3b2a1c', '#7a4a2a', '#d9a066', '#f2e6c8', '#e8f4ff', '#c0c4cc', '#ff4d6a', '#3dffb0', '#38e1ff', '#8a5cff'];

type Tab = 'corpo' | 'cabelo' | 'rosto' | 'roupa' | 'acessorios' | 'combate' | 'aura';

function freshCharacter(): CustomCharacter {
  return { name: 'Novato', classId: 'lutador', style: 'boxe', element: 'fire', abilities: ['onda_energia', 'golpe_ascendente', 'investida'], ultimate: 'ult_rajada', appearance: { ...DEFAULT_APPEARANCE } };
}

export function CreatorPage({ edit }: { edit?: CustomCharacter }) {
  const { game, go, sfx, toast, lastSelect } = useApp();
  const [c, setC] = useState<CustomCharacter>(() => edit ? structuredClone(edit) : freshCharacter());
  const [tab, setTab] = useState<Tab>('corpo');
  const timer = useRef<number>(0);
  const cls = CLASSES[c.classId];
  const a = c.appearance;

  useEffect(() => {
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const anims = c.abilities.map((id) => ABILITY_LIBRARY[id]?.build('x', c.element).move.anim).filter(Boolean) as string[];
      game.showShowcase([{ appearance: c.appearance, classId: c.classId, anims }], 'center', c.appearance.auraColor);
    }, 140);
  }, [game, c]);

  const setA = (patch: Partial<AppearanceConfig>) => setC((x) => ({ ...x, appearance: { ...x.appearance, ...patch } }));
  const setClass = (id: ClassId) => {
    const k = CLASSES[id];
    setC((x) => ({ ...x, classId: id, style: k.styles[0].id, abilities: [k.abilityPool[0], k.abilityPool[1], k.abilityPool[2]], ultimate: k.ultimatePool[0] }));
  };
  const toggleAbility = (id: string) => {
    sfx('uiClick');
    setC((x) => {
      const has = x.abilities.includes(id);
      if (has) return x;
      const next = [...x.abilities.slice(1), id] as [string, string, string];
      return { ...x, abilities: next };
    });
  };
  const toggleAcc = (id: AppearanceConfig['accessories'][number]) => {
    const has = a.accessories.includes(id);
    if (!has && a.accessories.length >= 4) { toast('Máximo de 4 acessórios'); return; }
    if (has) { setA({ accessories: a.accessories.filter((x) => x !== id) }); return; }
    // ao vestir uma peça, tira as que ocupam o mesmo lugar (ex.: capacete tira o boné)
    const clash = ACCESSORY_CONFLICTS[id] ?? [];
    const kept = a.accessories.filter((x) => !clash.includes(x) && !(ACCESSORY_CONFLICTS[x] ?? []).includes(id));
    if (kept.length < a.accessories.length) toast('Acessório incompatível removido');
    setA({ accessories: [...kept, id] });
  };
  const randomize = () => {
    const r = <T,>(l: readonly T[]) => l[Math.floor(Math.random() * l.length)];
    const k = r(CLASS_LIST);
    const pool = [...k.abilityPool].sort(() => Math.random() - 0.5);
    // combinações coerentes: barba só em corpo masculino (ou às vezes andrógino); luva de boxe só sem arma;
    // acessórios sem conflito (capacete x boné x chifres...); roupa esportiva com tênis ou pé descalço
    const body = r(BODY_TYPES).id;
    const hairStyle = r(HAIR_STYLES).id;
    const outfit = r(OUTFITS).id;
    const unarmed = k.id === 'lutador';
    const accs: string[] = [];
    for (const x of [...ACCESSORIES].sort(() => Math.random() - 0.5)) {
      if (accs.length >= 2) break;
      if (accs.some((y) => (ACCESSORY_CONFLICTS[y] ?? []).includes(x.id) || (ACCESSORY_CONFLICTS[x.id] ?? []).includes(y))) continue;
      if (hairStyle === 'crespo' && (x.id === 'bone' || x.id === 'capacete')) continue;
      accs.push(x.id);
    }
    const sporty = outfit === 'regata' || outfit === 'rashguard' || outfit === 'moletom';
    setC({
      name: c.name, classId: k.id, style: r(k.styles).id, element: r(ELEMENTS).id, abilities: [pool[0], pool[1], pool[2]], ultimate: r(k.ultimatePool),
      appearance: {
        ...a, body, height: 0.92 + Math.random() * 0.18, build: Math.random(), skin: r(SKIN_TONES), hairStyle,
        hairColor: r(HAIR), hairTip: r(PALETTE), eyeStyle: r(EYE_STYLES).id, eyeColor: r(PALETTE), eyeGlow: Math.random() < 0.4, brows: r(BROW_STYLES).id,
        outfit, primary: r(PALETTE), secondary: r(PALETTE), accent: r(PALETTE), accessories: accs as typeof a.accessories,
        auraColor: r(PALETTE), auraIntensity: Math.random(), marking: r(MARKINGS).id, weapon: 'auto',
        faceShape: r(FACE_SHAPES).id,
        facialHair: body === 'masc' || (body === 'neutro' && Math.random() < 0.3) ? r(FACIAL_HAIR).id : 'nenhum',
        gloves: unarmed ? r(GLOVES).id : r(GLOVES.filter((g) => g.id === 'nenhuma' || g.id === 'faixas')).id,
        shoes: sporty ? r(SHOES.filter((x) => x.id === 'tenis' || x.id === 'descalco')).id : outfit === 'armadura' ? 'botas' : r(SHOES).id,
        bottoms: 'padrao', bottomColor: Math.random() < 0.5 ? r(PALETTE) : undefined,
      },
    });
    sfx('uiConfirm');
  };
  const save = (fight = false) => {
    const saved = profile.saveCharacter({ ...c, name: sanitizeName(c.name, 'Novato') });
    setC(saved);
    sfx('uiConfirm');
    toast(profile.loggedIn ? 'Personagem salvo na sua conta' : 'Personagem salvo neste dispositivo');
    if (fight) { lastSelect.p1 = { kind: 'custom', character: saved }; go({ id: 'select', mode: 'versus' }); }
  };

  const abilities = useMemo(() => cls.abilityPool.map((id) => ABILITY_LIBRARY[id]).filter(Boolean), [cls]);
  const ults = cls.ultimatePool.map((id) => ABILITY_LIBRARY[id]);

  return (
    <div className="screen">
      <Head kicker="Criador de personagens" title={c.name || 'Novato'} sub={`${cls.name} · ${cls.styles.find((s) => s.id === c.style)?.label}`}
        right={<div className="row"><button className="btn ghost small" onClick={randomize}>Aleatório</button><button className="btn" onClick={() => save(false)}>Salvar</button><button className="btn hot" onClick={() => save(true)}>Salvar e lutar ›</button></div>} />
      <div className="select-wrap">
        <div className="panel panel-pad scroll col" style={{ minHeight: 0 }}>
          <label className="field"><span>Nome</span><input className="input" maxLength={16} value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} /></label>
          <Tabs<Tab> value={tab} onChange={setTab} tabs={[{ id: 'corpo', label: 'Corpo' }, { id: 'cabelo', label: 'Cabelo' }, { id: 'rosto', label: 'Rosto' }, { id: 'roupa', label: 'Roupa' }, { id: 'acessorios', label: 'Acessórios' }, { id: 'combate', label: 'Combate' }, { id: 'aura', label: 'Aura' }]} />
          {tab === 'corpo' && <>
            <div className="field"><span>Tipo de corpo</span><Seg options={BODY_TYPES.map((b) => ({ id: b.id, label: b.label }))} value={a.body} onChange={(v) => setA({ body: v })} /></div>
            <Slider label="Altura" value={a.height} min={0.88} max={1.12} onChange={(v) => setA({ height: v })} format={(v) => `${Math.round(v * 172)} cm`} />
            <Slider label="Porte físico" value={a.build} onChange={(v) => setA({ build: v })} format={(v) => (v < 0.33 ? 'Esguio' : v < 0.66 ? 'Atlético' : 'Robusto')} />
            <Slider label="Tamanho da cabeça" value={a.headSize} min={0.9} max={1.15} onChange={(v) => setA({ headSize: v })} />
            <div className="field"><span>Tom de pele</span><Swatches colors={SKIN_TONES} value={a.skin} onChange={(v) => setA({ skin: v })} /></div>
          </>}
          {tab === 'cabelo' && <>
            <div className="field"><span>Penteado</span><Seg options={HAIR_STYLES.map((h) => ({ id: h.id, label: h.label }))} value={a.hairStyle} onChange={(v) => setA({ hairStyle: v })} /></div>
            <div className="field"><span>Cor</span><Swatches colors={HAIR} value={a.hairColor} onChange={(v) => setA({ hairColor: v })} /></div>
            <div className="field"><span>Pontas (degradê)</span><Swatches colors={PALETTE} value={a.hairTip} onChange={(v) => setA({ hairTip: v })} /></div>
            <div className="field"><span>Barba e bigode</span><Seg options={FACIAL_HAIR.map((f) => ({ id: f.id, label: f.label }))} value={a.facialHair ?? 'nenhum'} onChange={(v) => setA({ facialHair: v })} /></div>
          </>}
          {tab === 'rosto' && <>
            <div className="field"><span>Formato do rosto</span><Seg options={FACE_SHAPES.map((f) => ({ id: f.id, label: f.label }))} value={a.faceShape ?? 'oval'} onChange={(v) => setA({ faceShape: v })} /></div>
            <div className="field"><span>Olhos</span><Seg options={EYE_STYLES.map((e) => ({ id: e.id, label: e.label }))} value={a.eyeStyle} onChange={(v) => setA({ eyeStyle: v })} /></div>
            <div className="field"><span>Cor dos olhos</span><Swatches colors={PALETTE} value={a.eyeColor} onChange={(v) => setA({ eyeColor: v })} /></div>
            <Toggle label="Olhos brilhantes" value={a.eyeGlow} onChange={(v) => setA({ eyeGlow: v })} />
            <div className="field"><span>Sobrancelhas</span><Seg options={BROW_STYLES.map((b) => ({ id: b.id, label: b.label }))} value={a.brows} onChange={(v) => setA({ brows: v })} /></div>
            <div className="field"><span>Marcas</span><Seg options={MARKINGS.map((m) => ({ id: m.id, label: m.label }))} value={a.marking} onChange={(v) => setA({ marking: v })} /></div>
          </>}
          {tab === 'roupa' && <>
            <div className="field"><span>Traje</span><Seg options={OUTFITS.map((o) => ({ id: o.id, label: o.label }))} value={a.outfit} onChange={(v) => setA({ outfit: v })} /></div>
            <div className="field"><span>Cor principal</span><Swatches colors={PALETTE} value={a.primary} onChange={(v) => setA({ primary: v })} /></div>
            <div className="field"><span>Cor secundária</span><Swatches colors={PALETTE} value={a.secondary} onChange={(v) => setA({ secondary: v })} /></div>
            <div className="field"><span>Detalhes</span><Swatches colors={PALETTE} value={a.accent} onChange={(v) => setA({ accent: v })} /></div>
            <div className="field"><span>Calça / shorts</span><Seg options={BOTTOMS.map((o) => ({ id: o.id, label: o.label }))} value={a.bottoms ?? 'padrao'} onChange={(v) => setA({ bottoms: v })} /></div>
            <div className="field"><span>Cor da calça / shorts</span><Swatches colors={PALETTE} value={a.bottomColor ?? a.secondary} onChange={(v) => setA({ bottomColor: v })} /></div>
            <div className="field"><span>Calçado</span><Seg options={SHOES.map((o) => ({ id: o.id, label: o.label }))} value={a.shoes ?? 'padrao'} onChange={(v) => setA({ shoes: v })} /></div>
            <div className="field"><span>Luvas</span><Seg options={GLOVES.map((o) => ({ id: o.id, label: o.label }))} value={a.gloves ?? 'nenhuma'} onChange={(v) => setA({ gloves: v })} /></div>
          </>}
          {tab === 'acessorios' && <>
            <div className="field"><span>Acessórios (até 4)</span>
              <div className="seg">{ACCESSORIES.map((x) => <button key={x.id} className={a.accessories.includes(x.id) ? 'on' : ''} onClick={() => toggleAcc(x.id)}>{x.label}</button>)}</div>
            </div>
            <div className="field"><span>Arma</span><Seg options={WEAPONS.map((w) => ({ id: w.id, label: w.label }))} value={a.weapon} onChange={(v) => setA({ weapon: v })} /></div>
          </>}
          {tab === 'combate' && <>
            <div className="field"><span>Classe</span><Seg options={CLASS_LIST.map((k) => ({ id: k.id, label: k.name }))} value={c.classId} onChange={setClass} /></div>
            <small className="muted">{cls.description}</small>
            <div className="field"><span>Estilo de luta</span><Seg options={cls.styles.map((s) => ({ id: s.id, label: s.label }))} value={c.style} onChange={(v) => setC({ ...c, style: v })} /></div>
            <small className="muted">{cls.styles.find((s) => s.id === c.style)?.description}</small>
            <div className="field"><span>Elemento</span><Seg options={ELEMENTS.map((e) => ({ id: e.id, label: e.label }))} value={c.element} onChange={(v: Element) => setC({ ...c, element: v })} /></div>
            <div className="field"><span>Habilidades (escolha 3)</span>
              <div className="col" style={{ gap: 4 }}>
                {abilities.map((ab) => {
                  const on = c.abilities.includes(ab.id);
                  return <button key={ab.id} className={`btn small ${on ? 'hot' : 'ghost'}`} style={{ textAlign: 'left', clipPath: 'none' }} onClick={() => toggleAbility(ab.id)}>{on ? `ESP ${c.abilities.indexOf(ab.id) + 1} · ` : ''}{ab.name} <small style={{ opacity: 0.7, textTransform: 'none', letterSpacing: 0 }}>— {ab.description}</small></button>;
                })}
              </div>
            </div>
            <div className="field"><span>Golpe supremo</span><Seg options={ults.map((u) => ({ id: u.id, label: u.name }))} value={c.ultimate} onChange={(v) => setC({ ...c, ultimate: v })} /></div>
          </>}
          {tab === 'aura' && <>
            <div className="field"><span>Cor da aura e efeitos</span><Swatches colors={PALETTE} value={a.auraColor} onChange={(v) => setA({ auraColor: v })} /></div>
            <Slider label="Intensidade da aura" value={a.auraIntensity} onChange={(v) => setA({ auraIntensity: v })} />
          </>}
        </div>
        <div aria-hidden />
        <div className="panel panel-pad scroll col" style={{ minHeight: 0 }}>
          <div className="kicker">{cls.name}</div>
          <div className="char-info"><div className="name" style={{ color: a.accent }}>{c.name || 'Novato'}</div></div>
          <Attr label="Força" value={cls.attributes.forca} />
          <Attr label="Velocidade" value={cls.attributes.velocidade} />
          <Attr label="Defesa" value={cls.attributes.defesa} />
          <Attr label="Alcance" value={cls.attributes.alcance} />
          <Attr label="Técnica" value={cls.attributes.tecnica} />
          <div className="divider" />
          <div className="kicker">Vantagens</div>
          <div className="muted" style={{ fontSize: '0.82em' }}>{cls.strengths.join(' · ')}</div>
          <div className="kicker">Limitações</div>
          <div className="muted" style={{ fontSize: '0.82em' }}>{cls.weaknesses.join(' · ')}</div>
          <div className="divider" />
          <div className="kicker">Salvos</div>
          {profile.data.characters.length === 0 && <small className="muted">Nenhum personagem salvo ainda.</small>}
          {profile.data.characters.map((x) => (
            <div key={x.id} className="row" style={{ justifyContent: 'space-between', fontSize: '0.85em' }}>
              <span>{x.name} <small className="muted">{CLASSES[x.classId].name}</small></span>
              <span className="row" style={{ gap: 4 }}>
                <button className="btn small ghost" onClick={() => setC(structuredClone(x))}>Editar</button>
                <button className="btn small ghost" onClick={() => { profile.deleteCharacter(x.id!); toast('Personagem removido'); setC((cur) => ({ ...cur })); }}>✕</button>
              </span>
            </div>
          ))}
          <small className="muted">Arraste o personagem para girar a câmera. Role para aproximar.</small>
        </div>
      </div>
    </div>
  );
}
