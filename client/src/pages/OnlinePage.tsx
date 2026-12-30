import { useEffect, useState } from 'react';
import { ARENAS, ARENA_BY_ID, ROSTER_BY_ID, applySkin, type FighterLoadout, type QueueStatus, type RoomUpdate } from '@arena-zero/shared';
import { useApp } from '../app/context';
import { loadoutLabel } from '../App';
import { Head, Seg } from '../components/ui';
import { net } from '../game/multiplayer/NetClient';
import { getToken } from '../services/api';
import { profile } from '../services/profile';

export function OnlinePage() {
  const { go, game, toast, sfx, lastSelect, settings, setSettings } = useApp();
  const [status, setStatus] = useState(net.status);
  const [room, setRoom] = useState<RoomUpdate | null>(null);
  const [queue, setQueue] = useState<QueueStatus | null>(null);
  const [code, setCode] = useState('');
  const [ping, setPing] = useState(Math.round(net.rtt));
  const [name, setName] = useState(settings.guestName || `Lutador${Math.floor(Math.random() * 900 + 100)}`);
  const [ranked, setRanked] = useState(false);
  // estável entre renderizações (reenviar a cada render zeraria o "pronto" na sala)
  const [loadout] = useState<FighterLoadout>(() => lastSelect.p1 ?? { kind: 'roster', id: 'tora' });

  useEffect(() => {
    const offs = [
      net.on('status', setStatus), net.on('room', setRoom), net.on('queue', setQueue), net.on('ping', setPing),
      net.on('roomClosed', (r) => { setRoom(null); toast(r); }), net.on('notice', toast),
    ];
    return () => offs.forEach((o) => o());
  }, [toast]);

  useEffect(() => {
    // vitrine com o lutador escolhido
    const app = loadout.kind === 'roster' ? applySkin(ROSTER_BY_ID[loadout.id].appearance, loadout.skin ?? 0) : loadout.character.appearance;
    const cls = loadout.kind === 'roster' ? ROSTER_BY_ID[loadout.id].classId : loadout.character.classId;
    game.showShowcase([{ appearance: app, classId: cls }], 'center', app.auraColor);
  }, [game, loadout]);

  // envia o lutador atual para a sala sempre que muda
  useEffect(() => { if (room?.code) net.roomSelect(loadout); }, [room?.code, loadout]); // eslint-disable-line react-hooks/exhaustive-deps

  const connect = async () => {
    try {
      setSettings({ ...settings, guestName: name });
      const id = await net.connect(getToken() ? { token: getToken()! } : { guestName: name });
      sfx('uiConfirm');
      toast(`Conectado como ${id.name}${id.guest ? ' (convidado)' : ''}`);
    } catch (e) { toast((e as Error).message); }
  };
  const quick = async () => {
    const r = await net.queueJoin(loadout, ranked);
    if (!r.ok) toast(r.error ?? 'Não foi possível entrar na fila');
    else { sfx('uiConfirm'); setQueue({ searching: true, waitingSec: 0, playersInQueue: 1 }); }
  };
  const create = async () => {
    const r = await net.roomCreate(loadout);
    if (!r.ok) toast(r.error ?? 'Erro ao criar sala'); else sfx('uiConfirm');
  };
  const join = async () => {
    const r = await net.roomJoin(code.trim().toUpperCase(), loadout);
    if (!r.ok) toast(r.error ?? 'Erro ao entrar'); else sfx('uiConfirm');
  };

  const me = room?.players[room.you];
  return (
    <div className="screen">
      <Head kicker="Multiplayer" title="Online" sub={status === 'conectado' ? `Conectado · ${ping} ms · ${net.identity?.name}` : 'Servidor autoritativo com predição e reconciliação'}
        right={status === 'conectado' ? <button className="btn ghost small" onClick={() => { net.disconnect(); setRoom(null); setQueue(null); }}>Desconectar</button> : undefined}
        onBack={() => { if (queue) net.queueLeave(); if (room) net.roomLeave(); go({ id: 'menu' }); }} />
      <div className="select-wrap">
        <div className="panel panel-pad scroll col" style={{ minHeight: 0 }}>
          {status !== 'conectado' ? <>
            <div className="kicker">Entrar</div>
            {profile.user ? <p>Você entrará como <b>{profile.user.username}</b> ({profile.user.rank}).</p> : <>
              <label className="field"><span>Nome de convidado</span><input className="input" maxLength={16} value={name} onChange={(e) => setName(e.target.value)} /></label>
              <small className="muted">Partidas ranqueadas exigem conta (Perfil → Entrar).</small>
            </>}
            <button className="btn hot" onClick={connect} disabled={status === 'conectando'}>{status === 'conectando' ? 'Conectando…' : 'Conectar'}</button>
          </> : room ? <>
            <div className="kicker">Sala privada</div>
            <div className="code-big">{room.code}</div>
            <small className="muted">Envie este código para um amigo entrar.</small>
            <button className="btn small ghost" onClick={() => { void navigator.clipboard?.writeText(room.code); toast('Código copiado'); }}>Copiar código</button>
            <div className="divider" />
            {room.players.map((p, i) => (
              <div key={i} className="move-row"><span>{p ? <><b>{p.name}</b> {i === room.hostIdx && <small className="tag">anfitrião</small>}<br /><small className="muted">{p.loadout ? loadoutLabel(p.loadout) : 'escolhendo…'}</small></> : <span className="muted">Aguardando jogador…</span>}</span><span className={p?.ready ? 'win' : 'muted'}>{p ? (p.ready ? 'PRONTO' : 'não pronto') : ''}</span></div>
            ))}
            <div className="kicker" style={{ marginTop: 6 }}>Arena</div>
            {room.hostIdx === room.you
              ? <div className="seg">{ARENAS.map((a) => <button key={a.id} className={room.arenaId === a.id ? 'on' : ''} onClick={() => net.roomArena(a.id)}>{a.name}</button>)}</div>
              : <div>{ARENA_BY_ID[room.arenaId]?.name}</div>}
            <div className="row wrap">
              <button className={`btn ${me?.ready ? 'ghost' : 'hot'}`} onClick={() => net.roomReady(!me?.ready)} disabled={room.status !== 'lobby'}>{me?.ready ? 'Cancelar' : 'Estou pronto'}</button>
              <button className="btn ghost" onClick={() => { net.roomLeave(); setRoom(null); }}>Sair da sala</button>
            </div>
            {room.status === 'playing' && <small className="muted">Partida em andamento…</small>}
          </> : <>
            <div className="kicker">Partida rápida</div>
            <Seg options={[{ id: 'c', label: 'Casual' }, { id: 'r', label: 'Ranqueada' }]} value={ranked ? 'r' : 'c'} onChange={(v) => { if (v === 'r' && !profile.user) { toast('Entre com uma conta para jogar ranqueada'); return; } setRanked(v === 'r'); }} />
            {queue?.searching
              ? <><p>Procurando adversário… <b>{queue.waitingSec}s</b> · {queue.playersInQueue} na fila</p><button className="btn ghost" onClick={() => { net.queueLeave(); setQueue(null); }}>Cancelar busca</button></>
              : <button className="btn hot" onClick={quick}>Procurar partida</button>}
            <div className="divider" />
            <div className="kicker">Sala privada</div>
            <button className="btn" onClick={create}>Criar sala</button>
            <div className="row"><input className="input grow" placeholder="CÓDIGO" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} style={{ letterSpacing: '0.3em' }} /><button className="btn" onClick={join} disabled={code.length !== 6}>Entrar</button></div>
          </>}
          <div className="divider" />
          <button className="btn ghost small" onClick={() => go({ id: 'select', mode: 'versus' })}>Versus local (mesmo dispositivo)</button>
        </div>
        <div aria-hidden />
        <div className="panel panel-pad col">
          <div className="kicker">Seu lutador</div>
          <div className="char-info"><div className="name">{loadoutLabel(loadout)}</div></div>
          <button className="btn ghost" onClick={() => go({ id: 'select', mode: 'online' })}>Trocar lutador</button>
          <div className="divider" />
          <div className="kicker">Como funciona</div>
          <small className="muted">O servidor executa a luta e decide dano e vitória. Seu jogo envia apenas os comandos, prevê o resultado localmente e se corrige a cada atualização do servidor (rollback). Se a conexão cair, você tem 20 segundos para voltar à partida.</small>
          {status === 'conectado' && <div className="muted">Ping: <b style={{ color: ping < 80 ? '#3dffb0' : ping < 150 ? '#ffd36b' : '#ff2e4d' }}>{ping} ms</b></div>}
        </div>
      </div>
    </div>
  );
}
