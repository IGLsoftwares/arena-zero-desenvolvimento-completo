import { useEffect, useState } from 'react';

const TIPS = [
  '<b>Parry:</b> aperte Defesa no instante exato do golpe para atordoar o adversário.',
  '<b>Esquiva perfeita:</b> esquivar no último momento deixa o rival em câmera lenta.',
  '<b>Agarrão:</b> Defesa + Leve. Segure para trás para arremessar para o outro lado.',
  '<b>Escapar do agarrão:</b> aperte Leve + Defesa logo que for agarrado.',
  '<b>Golpe carregado:</b> segure o Pesado e solte para quebrar guardas.',
  '<b>Lançador:</b> Trás + Pesado joga o rival para o alto. Aperte Pular no acerto para um combo aéreo.',
  '<b>Contra de guarda:</b> aperte Esquiva enquanto bloqueia (custa 25 de energia).',
  '<b>Despertar:</b> com metade da vida, aperte Especial 1 + Especial 2 para se transformar.',
  '<b>Rolamento:</b> aperte Esquiva ao bater no chão para levantar rápido.',
  '<b>Profundidade:</b> esquivas laterais fazem golpes lineares errarem. Golpes em área acertam mesmo assim.',
  '<b>Supremo:</b> com a barra de energia cheia, aperte Supremo. Cancele um especial nele para garantir o acerto.',
];

export function LoadingScreen({ progress, label, ready, onStart }: { progress: number; label: string; ready: boolean; onStart: () => void }) {
  const [tip, setTip] = useState(() => Math.floor(Math.random() * TIPS.length));
  useEffect(() => { const id = setInterval(() => setTip((t) => (t + 1) % TIPS.length), 3800); return () => clearInterval(id); }, []);
  useEffect(() => {
    if (!ready) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') onStart(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [ready, onStart]);
  return (
    <div className="loading grain" onClick={ready ? onStart : undefined}>
      <div className="giant-zero">0</div>
      <h1 className="logo"><span className="a">ARENA</span><span className="z">ZERO</span><span className="tagline">ONDE TODA LUTA COMEÇA</span></h1>
      <div className="step">{ready ? 'Pronto para lutar' : label}</div>
      <p className="tip" dangerouslySetInnerHTML={{ __html: TIPS[tip] }} />
      <div className="bar"><i style={{ width: `${Math.round(progress * 100)}%` }} /></div>
      {ready ? <button className="tap-start" onClick={onStart}>TOQUE OU APERTE ENTER PARA COMEÇAR</button> : <div className="spinner-slash" />}
    </div>
  );
}
