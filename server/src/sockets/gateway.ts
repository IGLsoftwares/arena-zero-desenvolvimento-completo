import { randomUUID } from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import {
  LoadoutError, sanitizeName, validateLoadout, type ClientToServer, type FighterLoadout, type ServerToClient,
} from '@arena-zero/shared';
import type { AuthService } from '../auth/auth';
import type { Store } from '../database';
import type { MatchManager } from '../game/matchManager';
import type { MatchPlayerInfo } from '../game/matchRunner';
import { MatchQueue } from '../matchmaking/queue';
import type { RoomManager, PlayerIdentity } from '../rooms/roomManager';
import type { KV } from '../services/kv';
import { log, metrics } from '../services/logger';

interface SocketData {
  identity?: PlayerIdentity & { unlocked: string[] };
  matchId?: string;
  bucket: number;
  bucketAt: number;
}

type IO = Server<ClientToServer, ServerToClient, Record<string, never>, SocketData>;
type S = Socket<ClientToServer, ServerToClient, Record<string, never>, SocketData>;

/** Limite de eventos de controle (não-entrada) por socket: 12/s com rajada de 24. */
function allow(socket: S): boolean {
  const now = Date.now();
  const d = socket.data;
  d.bucket = Math.min(24, (d.bucket ?? 24) + ((now - (d.bucketAt ?? now)) / 1000) * 12);
  d.bucketAt = now;
  if (d.bucket < 1) return false;
  d.bucket -= 1;
  return true;
}

export function attachGateway(io: IO, deps: { store: Store; auth: AuthService; kv: KV; matches: MatchManager; rooms: RoomManager }) {
  const { store, auth, matches, rooms, kv } = deps;

  const queue = new MatchQueue(kv, (a, b) => {
    const info = (e: typeof a): MatchPlayerInfo => ({ key: e.key, userId: e.userId, name: e.name, rating: e.rating, guest: e.guest, loadout: e.loadout });
    matches.create([info(a), info(b)], [a.socket, b.socket], { ranked: a.ranked && b.ranked && !a.guest && !b.guest, mode: 'quick' });
  });

  const loadoutFor = (socket: S, raw: unknown): FighterLoadout => validateLoadout(raw, false, socket.data.identity?.unlocked ?? []);

  io.on('connection', (raw) => {
    const socket = raw as S;
    metrics.socketsConnected++;
    socket.data.bucket = 24;
    socket.data.bucketAt = Date.now();

    const requireId = () => socket.data.identity ?? null;

    socket.on('hello', async (p, ack) => {
      if (typeof ack !== 'function') return;
      try {
        const token = typeof p?.token === 'string' ? p.token : null;
        const claims = token ? auth.verify(token) : null;
        if (claims) {
          const u = await store.getUserById(claims.sub);
          if (u) {
            socket.data.identity = { key: `u:${u.id}`, userId: u.id, name: u.username, rating: u.rating, guest: false, unlocked: u.unlocked };
            ack({ ok: true, userId: u.id, name: u.username, guest: false, rating: u.rating });
            return;
          }
        }
        const name = sanitizeName(p?.guestName, `Convidado${Math.floor(Math.random() * 9000 + 1000)}`);
        const gid = randomUUID();
        socket.data.identity = { key: `g:${gid}`, userId: null, name, rating: 1000, guest: true, unlocked: [] };
        ack({ ok: true, userId: gid, name, guest: true, rating: 1000 });
      } catch (e) {
        log.error('socket', 'falha no hello', { error: (e as Error).message });
        ack({ ok: false, userId: '', name: '', guest: true, rating: 0, error: 'Falha na autenticação' });
      }
    });

    socket.on('queue:join', (p, ack) => {
      if (typeof ack !== 'function' || !allow(socket)) return;
      const id = requireId();
      if (!id) { ack({ ok: false, error: 'Envie hello primeiro' }); return; }
      if (matches.activeFor(id.key)) { ack({ ok: false, error: 'Você já está em uma partida' }); return; }
      try {
        const loadout = loadoutFor(socket, p?.loadout);
        rooms.leave(socket);
        queue.join({ socket, key: id.key, userId: id.userId, name: id.name, rating: id.rating, guest: id.guest, loadout, ranked: !!p?.ranked && !id.guest, joinedAt: Date.now() });
        ack({ ok: true });
      } catch (e) {
        ack({ ok: false, error: e instanceof LoadoutError ? e.message : 'Configuração inválida' });
      }
    });

    socket.on('queue:leave', () => { queue.leave(socket.id); });

    socket.on('room:create', (p, ack) => {
      if (typeof ack !== 'function' || !allow(socket)) return;
      const id = requireId();
      if (!id) { ack({ ok: false, error: 'Envie hello primeiro' }); return; }
      try {
        const loadout = p?.loadout ? loadoutFor(socket, p.loadout) : null;
        queue.leave(socket.id);
        ack({ ok: true, code: rooms.create(socket, id, loadout) });
      } catch (e) {
        ack({ ok: false, error: e instanceof LoadoutError ? e.message : 'Configuração inválida' });
      }
    });

    socket.on('room:join', (p, ack) => {
      if (typeof ack !== 'function' || !allow(socket)) return;
      const id = requireId();
      if (!id) { ack({ ok: false, error: 'Envie hello primeiro' }); return; }
      try {
        const loadout = p?.loadout ? loadoutFor(socket, p.loadout) : null;
        const code = typeof p?.code === 'string' ? p.code.trim().toUpperCase() : '';
        queue.leave(socket.id);
        const err = rooms.join(socket, id, code, loadout);
        ack(err ? { ok: false, error: err } : { ok: true });
      } catch (e) {
        ack({ ok: false, error: e instanceof LoadoutError ? e.message : 'Configuração inválida' });
      }
    });

    socket.on('room:leave', () => { if (allow(socket)) rooms.leave(socket); });
    socket.on('room:select', (p) => {
      if (!allow(socket)) return;
      try { rooms.select(socket, loadoutFor(socket, p?.loadout)); } catch { socket.emit('notice', { message: 'Personagem inválido' }); }
    });
    socket.on('room:ready', (p) => { if (allow(socket)) rooms.ready(socket, !!p?.ready); });
    socket.on('room:arena', (p) => { if (allow(socket) && typeof p?.arenaId === 'string') rooms.arena(socket, p.arenaId); });

    socket.on('in', (p) => {
      const mid = socket.data.matchId;
      if (!mid) return;
      const m = matches.matches.get(mid);
      if (!m || m.finished) return;
      const idx = m.seatOf(socket);
      if (idx < 0) return;
      m.onInput(idx as 0 | 1, p);
    });

    socket.on('match:rejoin', async (p, ack) => {
      if (typeof ack !== 'function' || !allow(socket)) return;
      const id = requireId();
      if (!id || typeof p?.matchId !== 'string' || typeof p?.token !== 'string') { ack({ ok: false, error: 'Requisição inválida' }); return; }
      const m = await matches.rejoin(socket, p.matchId, p.token);
      if (!m) { ack({ ok: false, error: 'Partida não disponível' }); return; }
      const idx = m.seatOf(socket);
      ack({ ok: true, start: m.startPayload(idx as 0 | 1, true) });
    });

    socket.on('match:forfeit', () => {
      const m = socket.data.matchId ? matches.matches.get(socket.data.matchId) : undefined;
      const idx = m?.seatOf(socket) ?? -1;
      if (m && idx >= 0) m.forfeit(idx as 0 | 1);
    });

    socket.on('ping', (t, ack) => {
      if (typeof ack !== 'function') return;
      const m = socket.data.matchId ? matches.matches.get(socket.data.matchId) : undefined;
      ack(typeof t === 'number' ? t : 0, m ? m.frame : 0);
    });

    socket.on('disconnect', () => {
      metrics.socketsConnected--;
      queue.leave(socket.id);
      rooms.leave(socket);
      const m = socket.data.matchId ? matches.matches.get(socket.data.matchId) : undefined;
      const idx = m?.seatOf(socket) ?? -1;
      if (m && idx >= 0) m.detach(idx as 0 | 1);
    });
  });

  return { queue };
}
