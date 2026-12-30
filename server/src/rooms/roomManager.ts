import type { Socket } from 'socket.io';
import { ARENA_BY_ID, ARENAS, isRoomCode, makeRoomCode, type FighterLoadout, type RoomUpdate } from '@arena-zero/shared';
import type { MatchManager } from '../game/matchManager';
import type { MatchPlayerInfo } from '../game/matchRunner';

interface Slot extends Omit<MatchPlayerInfo, 'loadout'> {
  socket: Socket;
  ready: boolean;
  connected: boolean;
  loadout: FighterLoadout | null;
}

interface Room {
  code: string;
  slots: [Slot | null, Slot | null];
  hostIdx: number;
  arenaId: string;
  status: RoomUpdate['status'];
  touchedAt: number;
  matchId: string | null;
}

export type PlayerIdentity = Omit<MatchPlayerInfo, 'loadout'>;

/** Salas privadas com código de convite, seleção de personagem, arena e revanche. */
export class RoomManager {
  private rooms = new Map<string, Room>();
  private bySocket = new Map<string, string>();
  private sweep: NodeJS.Timeout;

  constructor(private matches: MatchManager) {
    this.sweep = setInterval(() => {
      const now = Date.now();
      for (const r of this.rooms.values()) {
        if (now - r.touchedAt > 30 * 60_000 && r.status !== 'playing') this.close(r, 'Sala expirada por inatividade');
      }
    }, 60_000);
    matches.onEnded = (m) => {
      for (const r of this.rooms.values()) {
        if (r.matchId !== m.id) continue;
        r.status = 'lobby';
        r.matchId = null;
        r.slots.forEach((s) => { if (s) s.ready = false; });
        // remove quem desconectou durante a partida
        r.slots = r.slots.map((s) => (s && s.socket.connected ? s : null)) as Room['slots'];
        if (!r.slots[0] && !r.slots[1]) { this.close(r, 'Sala vazia'); continue; }
        if (!r.slots[r.hostIdx]) r.hostIdx = r.slots[0] ? 0 : 1;
        this.broadcast(r);
      }
    };
  }

  create(socket: Socket, who: PlayerIdentity, loadout: FighterLoadout | null): string {
    this.leave(socket);
    let code = makeRoomCode(Math.random);
    while (this.rooms.has(code)) code = makeRoomCode(Math.random);
    const room: Room = {
      code, slots: [{ ...who, socket, ready: false, connected: true, loadout }, null], hostIdx: 0,
      arenaId: ARENAS[0].id, status: 'lobby', touchedAt: Date.now(), matchId: null,
    };
    this.rooms.set(code, room);
    this.bySocket.set(socket.id, code);
    void socket.join(`room:${code}`);
    this.broadcast(room);
    return code;
  }

  join(socket: Socket, who: PlayerIdentity, code: string, loadout: FighterLoadout | null): string | null {
    if (!isRoomCode(code)) return 'Código inválido';
    const room = this.rooms.get(code);
    if (!room) return 'Sala não encontrada';
    if (room.status === 'playing') return 'A partida já começou';
    if (room.slots.some((s) => s?.key === who.key)) return 'Você já está nesta sala';
    const freeIdx: number = room.slots[0] ? (room.slots[1] ? -1 : 1) : 0;
    if (freeIdx < 0) return 'Sala cheia';
    const free = freeIdx as 0 | 1;
    this.leave(socket);
    room.slots[free] = { ...who, socket, ready: false, connected: true, loadout };
    room.touchedAt = Date.now();
    this.bySocket.set(socket.id, code);
    void socket.join(`room:${code}`);
    this.broadcast(room);
    return null;
  }

  private roomOf(socket: Socket): { room: Room; idx: number } | null {
    const code = this.bySocket.get(socket.id);
    const room = code ? this.rooms.get(code) : undefined;
    if (!room) return null;
    const idx = room.slots.findIndex((s) => s?.socket.id === socket.id);
    return idx >= 0 ? { room, idx } : null;
  }

  leave(socket: Socket): void {
    const r = this.roomOf(socket);
    this.bySocket.delete(socket.id);
    if (!r) return;
    void socket.leave(`room:${r.room.code}`);
    if (r.room.status === 'playing') return; // a partida trata a saída
    r.room.slots[r.idx] = null;
    if (!r.room.slots[0] && !r.room.slots[1]) { this.close(r.room, 'Sala vazia'); return; }
    if (r.room.hostIdx === r.idx) r.room.hostIdx = 1 - r.idx;
    r.room.slots.forEach((s) => { if (s) s.ready = false; });
    this.broadcast(r.room);
  }

  select(socket: Socket, loadout: FighterLoadout): void {
    const r = this.roomOf(socket);
    if (!r || r.room.status !== 'lobby') return;
    const s = r.room.slots[r.idx]!;
    s.loadout = loadout;
    s.ready = false;
    r.room.touchedAt = Date.now();
    this.broadcast(r.room);
  }

  arena(socket: Socket, arenaId: string): void {
    const r = this.roomOf(socket);
    if (!r || r.idx !== r.room.hostIdx || !ARENA_BY_ID[arenaId] || r.room.status !== 'lobby') return;
    r.room.arenaId = arenaId;
    r.room.slots.forEach((s) => { if (s) s.ready = false; });
    this.broadcast(r.room);
  }

  ready(socket: Socket, ready: boolean): void {
    const r = this.roomOf(socket);
    if (!r || r.room.status !== 'lobby') return;
    const s = r.room.slots[r.idx]!;
    if (ready && !s.loadout) return;
    s.ready = ready;
    r.room.touchedAt = Date.now();
    this.broadcast(r.room);
    this.maybeStart(r.room);
  }

  private maybeStart(room: Room): void {
    const [a, b] = room.slots;
    if (!a || !b || !a.ready || !b.ready || !a.loadout || !b.loadout) return;
    if (!a.socket.connected || !b.socket.connected) return;
    room.status = 'playing';
    this.broadcast(room);
    const info = (s: Slot): MatchPlayerInfo => ({ key: s.key, userId: s.userId, name: s.name, rating: s.rating, guest: s.guest, loadout: s.loadout! });
    const m = this.matches.create([info(a), info(b)], [a.socket, b.socket], { arenaId: room.arenaId, ranked: false, mode: 'room' });
    room.matchId = m.id;
  }

  private broadcast(room: Room): void {
    for (const [i, s] of room.slots.entries()) {
      if (!s) continue;
      const upd: RoomUpdate = {
        code: room.code, hostIdx: room.hostIdx, you: i, arenaId: room.arenaId, status: room.status,
        players: room.slots.map((p) => (p ? { name: p.name, rating: p.rating, guest: p.guest, ready: p.ready, connected: p.socket.connected, loadout: p.loadout } : null)),
      };
      s.socket.emit('room:update', upd);
    }
  }

  private close(room: Room, reason: string): void {
    for (const s of room.slots) {
      if (!s) continue;
      s.socket.emit('room:closed', { reason });
      this.bySocket.delete(s.socket.id);
    }
    this.rooms.delete(room.code);
  }

  get count(): number { return this.rooms.size; }

  shutdown(): void { clearInterval(this.sweep); }
}
