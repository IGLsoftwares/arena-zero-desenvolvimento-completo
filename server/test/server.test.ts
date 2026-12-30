import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as ioc, type Socket } from 'socket.io-client';
import { BTN, type MatchEnd, type MatchStart, type RoomUpdate, type Snapshot } from '@arena-zero/shared';
import { createApp, type App } from '../src/app';
import { loadConfig } from '../src/config';

let app: App;
let base: string;

beforeAll(async () => {
  process.env.LOG_SILENT = '1';
  const cfg = loadConfig({
    ...process.env,
    PORT: '0', HOST: '127.0.0.1', DEV_STORE: 'memory', ARENA_TICK_SCALE: '8', RECONNECT_GRACE_MS: '1500',
    JWT_SECRET: 'test-secret-test-secret-test-secret-1234',
    DATABASE_URL: process.env.TEST_DATABASE_URL ?? '', REDIS_URL: process.env.TEST_REDIS_URL ?? '',
  });
  app = await createApp(cfg);
  base = `http://127.0.0.1:${app.port()}`;
});

afterAll(async () => { await app.close(); });

async function api(path: string, init: { method?: string; body?: unknown; token?: string } = {}) {
  const r = await fetch(base + '/api' + path, {
    method: init.method ?? (init.body ? 'POST' : 'GET'),
    headers: { 'content-type': 'application/json', ...(init.token ? { authorization: `Bearer ${init.token}` } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const text = await r.text();
  return { status: r.status, data: text ? JSON.parse(text) : null };
}

const uniq = () => `t${Math.random().toString(36).slice(2, 9)}`;

function client(): Promise<Socket> {
  return new Promise((res, rej) => {
    const s = ioc(base, { transports: ['websocket'], forceNew: true });
    s.once('connect', () => res(s));
    s.once('connect_error', rej);
  });
}

function hello(s: Socket, p: Record<string, unknown> = {}): Promise<{ ok: boolean; name: string; guest: boolean }> {
  return new Promise((res) => s.emit('hello', p, res));
}

function once<T>(s: Socket, ev: string, ms = 20000): Promise<T> {
  return new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error(`timeout esperando ${ev}`)), ms);
    s.once(ev, (v: T) => { clearTimeout(t); res(v); });
  });
}

/** Bot simples: aproxima e golpeia, marcando entradas à frente do frame do servidor. */
function drive(s: Socket, me: 0 | 1, mode: 'attack' | 'idle') {
  let flip = false;
  const onSnap = (snap: Snapshot) => {
    if (mode === 'idle') { s.emit('in', [snap.f + 4, 0]); return; }
    const f = snap.st.fighters[me];
    const o = snap.st.fighters[1 - me];
    const dx = o.x - f.x;
    let bits = 0;
    if (Math.abs(dx) > 0.95) bits |= dx > 0 ? BTN.RIGHT : BTN.LEFT;
    else { flip = !flip; if (flip) bits |= BTN.LIGHT; }
    s.emit('in', [snap.f + 4, bits]);
  };
  s.on('s', onSnap);
  return () => s.off('s', onSnap);
}

describe('API REST', () => {
  it('cadastro, login, perfil e proteção de rotas', async () => {
    const username = uniq();
    const reg = await api('/auth/register', { body: { username, password: 'senhaforte123' } });
    expect(reg.status).toBe(201);
    expect(reg.data.token).toBeTruthy();
    expect((await api('/auth/register', { body: { username, password: 'senhaforte123' } })).status).toBe(409);
    expect((await api('/auth/register', { body: { username: 'a', password: '1' } })).status).toBe(400);
    expect((await api('/auth/login', { body: { username, password: 'errada1234' } })).status).toBe(401);
    const login = await api('/auth/login', { body: { username, password: 'senhaforte123' } });
    expect(login.status).toBe(200);
    expect((await api('/auth/me')).status).toBe(401);
    expect((await api('/auth/me', { token: 'lixo' })).status).toBe(401);
    const me = await api('/auth/me', { token: login.data.token });
    expect(me.data.user.username).toBe(username);
    expect(me.data.user.rating).toBe(1000);
    expect(me.data.user.passwordHash).toBeUndefined();
  });

  it('personagens criados: CRUD com validação no servidor', async () => {
    const { data } = await api('/auth/register', { body: { username: uniq(), password: 'senhaforte123' } });
    const token = data.token;
    const bad = await api('/characters', { token, body: { character: { classId: 'hacker' } } });
    expect(bad.status).toBe(400);
    const ok = await api('/characters', { token, body: { character: { name: 'Kira<b>', classId: 'assassino', style: 'sombras', element: 'shadow', abilities: ['kunai', 'mergulho', 'investida'], ultimate: 'ult_corte', appearance: { hairStyle: 'longo', height: 50 } } } });
    expect(ok.status).toBe(201);
    expect(ok.data.character.name).toBe('Kirab');
    expect(ok.data.character.appearance.height).toBeLessThanOrEqual(1.12);
    const id = ok.data.character.id;
    const upd = await api(`/characters/${id}`, { token, method: 'PUT', body: { character: { ...ok.data.character, name: 'Kira Dois' } } });
    expect(upd.data.character.name).toBe('Kira Dois');
    const list = await api('/characters', { token });
    expect(list.data.characters).toHaveLength(1);
    expect((await api(`/characters/${id}`, { token, method: 'DELETE' })).status).toBe(204);
    expect((await api('/characters', { token })).data.characters).toHaveLength(0);
  });

  it('progresso do Arcade gera recompensa limitada e desbloqueio', async () => {
    const { data } = await api('/auth/register', { body: { username: uniq(), password: 'senhaforte123' } });
    const r = await api('/progress/arcade', { token: data.token, body: { character: 'tora', difficulty: 'normal', cleared: true, score: 99999999, stages: 6 } });
    expect(r.status).toBe(400);
    const r2 = await api('/progress/arcade', { token: data.token, body: { character: 'tora', difficulty: 'normal', cleared: true, score: 150000, stages: 6 } });
    expect(r2.status).toBe(200);
    expect(r2.data.user.unlocked).toContain('nullis');
    const prof = await api('/profile', { token: data.token });
    expect(prof.data.arcade).toHaveLength(1);
  });

  it('health informa os serviços', async () => {
    const h = await api('/health');
    expect(h.data.ok).toBe(true);
    expect(['postgres', 'memory']).toContain(h.data.store);
  });
});

describe('multiplayer autoritativo', () => {
  it('sala privada: código, seleção, início, snapshots e resultado decidido pelo servidor', async () => {
    const a = await client();
    const b = await client();
    expect((await hello(a, { guestName: 'Alfa' })).guest).toBe(true);
    await hello(b, { guestName: 'Beta' });

    const created: { ok: boolean; code: string } = await new Promise((r) => a.emit('room:create', {}, r));
    expect(created.ok).toBe(true);
    expect(created.code).toMatch(/^[A-Z0-9]{6}$/);
    const bad: { ok: boolean } = await new Promise((r) => b.emit('room:join', { code: 'XXXXXX' }, r));
    expect(bad.ok).toBe(false);
    const joined: { ok: boolean } = await new Promise((r) => b.emit('room:join', { code: created.code }, r));
    expect(joined.ok).toBe(true);

    // Nullis é bloqueado para convidados
    a.emit('room:select', { loadout: { kind: 'roster', id: 'nullis' } });
    expect((await once<{ message: string }>(a, 'notice')).message).toMatch(/inválido/);

    a.emit('room:select', { loadout: { kind: 'roster', id: 'tora' } });
    b.emit('room:select', { loadout: { kind: 'roster', id: 'lyra' } });
    a.emit('room:arena', { arenaId: 'templo' });
    await new Promise((r) => setTimeout(r, 100));
    const startA = once<MatchStart>(a, 'match:start');
    const startB = once<MatchStart>(b, 'match:start');
    const upd = once<RoomUpdate>(a, 'room:update');
    a.emit('room:ready', { ready: true });
    expect((await upd).players[0]?.ready).toBe(true);
    b.emit('room:ready', { ready: true });
    const [sa, sb] = await Promise.all([startA, startB]);
    expect(sa.you).toBe(0);
    expect(sb.you).toBe(1);
    expect(sa.matchId).toBe(sb.matchId);
    expect(sa.config.arenaId).toBe('templo');

    // entradas malformadas e fora da janela são ignoradas sem derrubar a partida
    a.emit('in', ['x', 'y']);
    a.emit('in', [999999, BTN.LIGHT]);
    a.emit('in', [1, 0xffffff]);
    b.emit('in', { hp: 0 });

    let snaps = 0;
    let lastSnap: Snapshot | null = null;
    b.on('s', (s: Snapshot) => { snaps++; lastSnap = s; });
    const stopA = drive(a, 0, 'attack');
    const stopB = drive(b, 1, 'idle');
    const endA = once<MatchEnd>(a, 'match:end', 60000);
    const endB = once<MatchEnd>(b, 'match:end', 60000);
    const [ea, eb] = await Promise.all([endA, endB]);
    stopA(); stopB();
    expect(ea.winner).toBe(0);
    expect(eb.winner).toBe(0);
    expect(ea.reason).toBe('normal');
    expect(snaps).toBeGreaterThan(50);
    expect(lastSnap!.st.fighters[0].wins).toBe(2);
    // a sala volta ao lobby para revanche
    const back = await once<RoomUpdate>(a, 'room:update');
    expect(back.status).toBe('lobby');
    a.close(); b.close();
  }, 70000);

  it('desconexão pausa, reconexão retoma e abandono dá vitória por W.O.', async () => {
    const a = await client();
    const b = await client();
    await hello(a, { guestName: 'Gama' });
    await hello(b, { guestName: 'Delta' });
    const created: { code: string } = await new Promise((r) => a.emit('room:create', { loadout: { kind: 'roster', id: 'nox' } }, r));
    await new Promise((r) => b.emit('room:join', { code: created.code, loadout: { kind: 'roster', id: 'bram' } }, r));
    const sb = once<MatchStart>(b, 'match:start');
    a.emit('room:ready', { ready: true });
    b.emit('room:ready', { ready: true });
    const start = await sb;
    await once(b, 's');

    const paused = once<{ who: number }>(a, 'match:paused');
    b.disconnect();
    expect((await paused).who).toBe(1);

    const b2 = await client();
    await hello(b2, { guestName: 'Delta' });
    const resumed = once(a, 'match:resumed');
    const rej: { ok: boolean; start?: MatchStart } = await new Promise((r) => b2.emit('match:rejoin', { matchId: start.matchId, token: 'token-falso' }, r));
    expect(rej.ok).toBe(false);
    const ok: { ok: boolean; start?: MatchStart } = await new Promise((r) => b2.emit('match:rejoin', { matchId: start.matchId, token: start.reconnectToken }, r));
    expect(ok.ok).toBe(true);
    expect(ok.start?.you).toBe(1);
    expect(ok.start?.state).toBeTruthy();
    await resumed;
    await once(b2, 's');

    const end = once<MatchEnd>(a, 'match:end', 10000);
    b2.disconnect();
    const e = await end;
    expect(e.reason).toBe('disconnect');
    expect(e.winner).toBe(0);
    a.close();
  }, 30000);

  it('fila rápida pareia jogadores autenticados', async () => {
    const u1 = await api('/auth/register', { body: { username: uniq(), password: 'senhaforte123' } });
    const u2 = await api('/auth/register', { body: { username: uniq(), password: 'senhaforte123' } });
    const a = await client();
    const b = await client();
    expect((await hello(a, { token: u1.data.token })).guest).toBe(false);
    await hello(b, { token: u2.data.token });
    const sa = once<MatchStart>(a, 'match:start');
    const sb = once<MatchStart>(b, 'match:start');
    const r1: { ok: boolean } = await new Promise((r) => a.emit('queue:join', { loadout: { kind: 'roster', id: 'suzu' } }, r));
    expect(r1.ok).toBe(true);
    await new Promise((r) => b.emit('queue:join', { loadout: { kind: 'custom', character: { name: 'Zed', classId: 'lutador', abilities: ['investida'], ultimate: 'ult_rajada' } } }, r));
    const [ma, mb] = await Promise.all([sa, sb]);
    expect(ma.matchId).toBe(mb.matchId);
    expect(mb.loadouts.some((l) => l.kind === 'custom')).toBe(true);
    // forfeit encerra e registra no histórico
    const end = once<MatchEnd>(b, 'match:end');
    a.emit('match:forfeit');
    const e = await end;
    expect(e.reason).toBe('forfeit');
    expect(e.winner).toBe(ma.you === 0 ? 1 : 0);
    await new Promise((r) => setTimeout(r, 200));
    const prof = await api('/profile', { token: u2.data.token });
    expect(prof.data.matches.length).toBe(1);
    expect(prof.data.user.wins).toBe(1);
    a.close(); b.close();
  }, 20000);
});
