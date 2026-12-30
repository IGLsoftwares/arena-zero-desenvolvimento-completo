import { useEffect, useState } from 'react';
import { ROSTER_BY_ID, rankName } from '@arena-zero/shared';
import { useApp } from '../app/context';
import { Head, Tabs } from '../components/ui';
import { api } from '../services/api';
import { ACHIEVEMENTS, profile } from '../services/profile';
import { CREDITS } from '../game/audio/credits';

type Tab = 'resumo' | 'missoes' | 'conquistas' | 'historico' | 'ranking' | 'conta' | 'creditos';

export function ProfilePage() {
  const { toast, sfx } = useApp();
  const [tab, setTab] = useState<Tab>('resumo');
  const [, force] = useState(0);
  const [form, setForm] = useState({ username: '', password: '', register: false, busy: false, error: '' });
  const [board, setBoard] = useState<{ username: string; rating: number; rank: string; wins: number; losses: number }[] | null>(null);
  const [remote, setRemote] = useState<{ matches: { id: string; opponent: string; result: string; createdAt: string; mode: string; ranked: boolean }[] } | null>(null);
  useEffect(() => profile.subscribe(() => force((x) => x + 1)), []);
  useEffect(() => {
    if (tab === 'ranking') api<{ rows: typeof board }>('/leaderboard', { auth: false }).then((r) => setBoard(r.rows)).catch(() => setBoard([]));
    if (tab === 'historico' && profile.user) api<typeof remote>('/profile').then(setRemote).catch(() => setRemote(null));
  }, [tab]);
  const d = profile.data;
  const lv = profile.level;
  const submit = async () => {
    setForm((f) => ({ ...f, busy: true, error: '' }));
    try {
      await profile.login(form.username.trim(), form.password, form.register);
      sfx('uiConfirm');
      toast(form.register ? 'Conta criada! Bem-vindo à Arena Zero.' : `Bem-vindo de volta, ${profile.user?.username}!`);
      setForm({ username: '', password: '', register: false, busy: false, error: '' });
    } catch (e) {
      setForm((f) => ({ ...f, busy: false, error: (e as Error).message }));
    }
  };
  const winRate = d.stats.fights ? Math.round((d.stats.wins / d.stats.fights) * 100) : 0;
  const fav = Object.entries(d.stats.perChar).sort((a, b) => b[1].played - a[1].played)[0];
  return (
    <div className="screen screen-solid">
      <Head kicker="Perfil" title={profile.user?.username ?? 'Convidado'} sub={`Nível ${lv.level} · ${d.title}${profile.user ? ` · ${profile.user.rank} (${profile.user.rating})` : ''}`} />
      <div className="panel panel-pad scroll" style={{ flex: 1, minHeight: 0, maxWidth: 900 }}>
        <Tabs<Tab> value={tab} onChange={setTab} tabs={[{ id: 'resumo', label: 'Resumo' }, { id: 'missoes', label: 'Missões' }, { id: 'conquistas', label: 'Conquistas' }, { id: 'historico', label: 'Histórico' }, { id: 'ranking', label: 'Ranking' }, { id: 'conta', label: profile.user ? 'Conta' : 'Entrar / Cadastrar' }, { id: 'creditos', label: 'Créditos' }]} />
        {tab === 'resumo' && <div className="col">
          <div className="row wrap" style={{ gap: 18 }}>
            {[['Nível', lv.level], ['Moedas', d.credits + (profile.user?.credits ?? 0)], ['Lutas', d.stats.fights], ['Vitórias', d.stats.wins], ['Taxa de vitória', `${winRate}%`], ['Combo recorde', d.stats.maxCombo], ['Supremos', d.stats.ultimates], ['Parries', d.stats.parries]].map(([k, v]) => (
              <div key={k as string} className="panel panel-pad" style={{ minWidth: 120 }}><div className="kicker">{k}</div><div className="display" style={{ fontSize: 26 }}>{v}</div></div>
            ))}
          </div>
          <div className="muted">Progresso do nível: {lv.current}/{lv.next} XP</div>
          <div className="guard" style={{ width: '100%', height: 6 }}><i style={{ width: `${(lv.current / lv.next) * 100}%`, background: 'var(--gold)' }} /></div>
          {fav && <div className="muted">Lutador mais usado: <b style={{ color: 'var(--bone)' }}>{ROSTER_BY_ID[fav[0]]?.name ?? 'Personagem criado'}</b> ({fav[1].played} lutas, {fav[1].wins} vitórias)</div>}
          {profile.user && <div className="muted">Online: {profile.user.wins}V · {profile.user.losses}D · classificação {profile.user.rating} ({rankName(profile.user.rating)})</div>}
        </div>}
        {tab === 'missoes' && <div className="col">
          {[['Diárias', d.daily.list], ['Semanais', d.weekly.list]].map(([label, list]) => (
            <div key={label as string}><div className="kicker">{label as string}</div>
              {(list as typeof d.daily.list).map((m) => (
                <div key={m.id} className="mission">
                  <span>{m.text}</span>
                  <span>{m.claimed ? <span className="win">Resgatado</span> : m.progress >= m.goal ? <button className="btn small hot" onClick={() => { profile.claim(m); sfx('coins'); toast(`+${m.reward} moedas`); }}>Resgatar {m.reward}</button> : <span className="muted">{m.progress}/{m.goal} · {m.reward} moedas</span>}</span>
                  <div className="pbar"><i style={{ width: `${(m.progress / m.goal) * 100}%` }} /></div>
                </div>
              ))}
            </div>
          ))}
        </div>}
        {tab === 'conquistas' && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 8 }}>
          {ACHIEVEMENTS.map((a) => { const got = d.achievements.includes(a.id); return (
            <div key={a.id} className={`ach ${got ? '' : 'locked'}`}><span className="ic">{got ? '✓' : '?'}</span><span><b>{a.name}</b><br /><small className="muted">{a.desc} · {a.reward} moedas</small></span></div>
          ); })}
        </div>}
        {tab === 'historico' && <table className="table">
          <thead><tr><th>Data</th><th>Modo</th><th>Lutador</th><th>Adversário</th><th>Resultado</th></tr></thead>
          <tbody>
            {remote?.matches.map((m) => <tr key={m.id}><td>{new Date(m.createdAt).toLocaleString('pt-BR')}</td><td>Online{m.ranked ? ' (ranq.)' : ''}</td><td>—</td><td>{m.opponent}</td><td className={m.result === 'vitória' ? 'win' : 'loss'}>{m.result}</td></tr>)}
            {d.history.map((h, i) => <tr key={i}><td>{new Date(h.date).toLocaleString('pt-BR')}</td><td>{h.mode}</td><td>{h.me}</td><td>{h.opponent}</td><td className={h.result === 'vitória' ? 'win' : h.result === 'derrota' ? 'loss' : ''}>{h.result}</td></tr>)}
            {!d.history.length && !remote?.matches.length && <tr><td colSpan={5} className="muted">Nenhuma luta registrada ainda.</td></tr>}
          </tbody>
        </table>}
        {tab === 'ranking' && <table className="table">
          <thead><tr><th>#</th><th>Jogador</th><th>Liga</th><th>Pontos</th><th>V/D</th></tr></thead>
          <tbody>
            {board === null && <tr><td colSpan={5} className="muted">Carregando…</td></tr>}
            {board?.length === 0 && <tr><td colSpan={5} className="muted">Ranking indisponível (servidor offline ou sem jogadores).</td></tr>}
            {board?.map((r, i) => <tr key={r.username}><td>{i + 1}</td><td>{r.username}</td><td>{r.rank}</td><td>{r.rating}</td><td>{r.wins}/{r.losses}</td></tr>)}
          </tbody>
        </table>}
        {tab === 'creditos' && <div className="col" style={{ maxWidth: 720 }}>
          <p>ARENA ZERO: personagens, arenas, golpes, música e efeitos base originais, gerados proceduralmente pelo jogo.</p>
          <div className="kicker">Sons gravados</div>
          <table className="table"><tbody>
            {CREDITS.map((c) => <tr key={c.pack}><td><b>{c.pack}</b><br /><small className="muted">{c.author}</small></td><td>{c.license}</td><td><small className="muted">{c.url}</small></td></tr>)}
          </tbody></table>
          <small className="muted">A locutora: “Announcer Voice Pack: Fighting (Female)”, de Aimee Smith (aimeesmithva.com), publicado por WinterWalrus, licença CC-BY 4.0. Os arquivos foram recortados e normalizados.</small>
          <div className="kicker">Fontes tipográficas</div>
          <small className="muted">Dela Gothic One e Chakra Petch (SIL Open Font License 1.1).</small>
        </div>}
        {tab === 'conta' && (profile.user ? (
          <div className="col" style={{ maxWidth: 420 }}>
            <p>Conectado como <b>{profile.user.username}</b>. Seus personagens criados e partidas online são salvos no servidor.</p>
            <button className="btn ghost" onClick={() => { profile.logout(); toast('Você saiu da conta'); }}>Sair da conta</button>
          </div>
        ) : (
          <form className="col" style={{ maxWidth: 380 }} onSubmit={(e) => { e.preventDefault(); void submit(); }}>
            <label className="field"><span>Usuário</span><input className="input" autoComplete="username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} /></label>
            <label className="field"><span>Senha (8+ caracteres)</span><input className="input" type="password" autoComplete={form.register ? 'new-password' : 'current-password'} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></label>
            {form.error && <div className="loss">{form.error}</div>}
            <div className="row">
              <button className="btn hot" disabled={form.busy}>{form.register ? 'Criar conta' : 'Entrar'}</button>
              <button type="button" className="btn ghost small" onClick={() => setForm({ ...form, register: !form.register, error: '' })}>{form.register ? 'Já tenho conta' : 'Criar conta'}</button>
            </div>
            <small className="muted">Sem conta, seu progresso fica salvo apenas neste dispositivo. O multiplayer funciona também como convidado.</small>
          </form>
        ))}
      </div>
    </div>
  );
}
