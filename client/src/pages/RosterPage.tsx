import { useEffect, useState } from 'react';
import { CLASSES, ROSTER, SKINS, applySkin, buildFighterDef } from '@arena-zero/shared';
import { useApp } from '../app/context';
import { Attr, Head } from '../components/ui';
import { profile } from '../services/profile';

/** Enciclopédia de personagens: história, personalidade, atributos, golpes e cores. */
export function RosterPage() {
  const { game, sfx, toast } = useApp();
  const [id, setId] = useState(ROSTER[0].id);
  const [skin, setSkin] = useState(0);
  const [, force] = useState(0);
  const r = ROSTER.find((x) => x.id === id)!;
  const locked = !!r.unlock && !profile.isUnlocked(r.id);
  const def = buildFighterDef({ kind: 'roster', id });
  useEffect(() => {
    const anims = [...r.specials.map((s) => s.move.anim), r.ultimate.move.anim];
    game.showShowcase([{ appearance: applySkin(r.appearance, skin), classId: r.classId, anims, victory: r.victory }], 'center', r.color);
  }, [game, r, skin]);
  const pick = (s: number) => {
    if (s > 0 && !profile.isUnlocked(`skin:${r.id}:${s}`)) {
      const sk = SKINS[s];
      if (sk.price > 0 && profile.buySkin(r.id, s, sk.price)) { sfx('coins'); toast(`"${sk.name}" desbloqueada!`); force((x) => x + 1); }
      else { toast(sk.price > 0 ? `Precisa de ${sk.price} moedas (você tem ${profile.data.credits})` : sk.how); return; }
    }
    sfx('uiClick');
    setSkin(s);
  };
  const normals = ['L1', 'L2', 'L3', 'FL', 'H', 'BH', 'FH', 'CL', 'CH', 'AL', 'AH'] as const;
  return (
    <div className="screen">
      <Head kicker="Enciclopédia" title="Personagens" sub={`${ROSTER.length} lutadores · ${profile.data.credits} moedas`} />
      <div className="select-wrap">
        <div className="panel panel-pad scroll col" style={{ minHeight: 0 }}>
          <div className="char-grid">
            {ROSTER.map((x) => {
              const lk = !!x.unlock && !profile.isUnlocked(x.id);
              return (
                <button key={x.id} className={`char-tile ${x.id === id ? 'sel-1' : ''} ${lk ? 'locked' : ''}`} onClick={() => { sfx('uiHover'); setId(x.id); setSkin(0); }}>
                  <img src={game.portraits[x.id]} alt="" draggable={false} />
                  <span className="nm">{lk ? '???' : x.name}</span>
                </button>
              );
            })}
          </div>
          <div className="divider" />
          <div className="kicker">Cores alternativas</div>
          <div className="seg">{SKINS.map((s) => {
            const own = s.id === 0 || profile.isUnlocked(`skin:${r.id}:${s.id}`);
            return <button key={s.id} className={skin === s.id ? 'on' : ''} onClick={() => pick(s.id)} title={s.how}>{own ? s.name : `🔒 ${s.name} · ${s.price || '—'}`}</button>;
          })}</div>
          <small className="muted">A cor "Lendária" é liberada ao vencer o Arcade com o personagem.</small>
        </div>
        <div aria-hidden />
        <div className="panel panel-pad scroll col char-info" style={{ minHeight: 0 }}>
          <div className="ttl">{CLASSES[r.classId].name} · {r.title}</div>
          <div className="name" style={{ color: r.color }}>{locked ? '???' : r.name}</div>
          {locked ? <p className="muted">Termine o modo Arcade para revelar este lutador.</p> : <>
            <div className="row wrap" style={{ gap: 6 }}><span className="tag">{r.age}</span><span className="tag">{r.origin}</span><span className="tag">Estilo: {CLASSES[r.classId].styles.find((s) => s.id === r.style)?.label}</span></div>
            <p style={{ fontSize: '0.88em', lineHeight: 1.5, margin: 0 }}>{r.bio}</p>
            <p className="muted" style={{ fontSize: '0.84em', margin: 0 }}><b>Personalidade:</b> {r.personality}</p>
            <p style={{ fontStyle: 'italic', margin: 0 }}>“{r.quote}”</p>
            <Attr label="Força" value={r.attributes.forca} />
            <Attr label="Velocidade" value={r.attributes.velocidade} />
            <Attr label="Defesa" value={r.attributes.defesa} />
            <Attr label="Alcance" value={r.attributes.alcance} />
            <Attr label="Técnica" value={r.attributes.tecnica} />
            <div className="kicker" style={{ marginTop: 6 }}>Especiais</div>
            {[...r.specials, r.ultimate].map((s, i) => (
              <div key={s.move.id} className="move-row"><span><b>{s.move.name}</b><br /><small className="muted">{s.move.description}</small></span><span className="k">{['ESP 1', 'ESP 2', 'ESP 3', 'SUPREMO'][i]}</span></div>
            ))}
            <div className="kicker" style={{ marginTop: 6 }}>Golpes básicos</div>
            {normals.map((n) => { const m = def.moves[def.slots[n]!]; return m && <div key={n} className="move-row"><span>{m.name}</span><span className="muted" style={{ fontSize: '0.85em' }}>{m.startup}f · {m.damage} dano · {m.level}</span></div>; })}
            <div className="kicker" style={{ marginTop: 6 }}>Pontos fortes / fracos</div>
            <small className="muted">{CLASSES[r.classId].strengths.join(' · ')} / {CLASSES[r.classId].weaknesses.join(' · ')}</small>
          </>}
        </div>
      </div>
    </div>
  );
}
