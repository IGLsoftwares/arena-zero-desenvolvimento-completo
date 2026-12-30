import type { FighterLoadout, MatchConfig, SimState } from '../types';

/**
 * Protocolo do multiplayer online (Socket.IO).
 * Arquitetura: servidor autoritativo. O cliente envia APENAS entradas (bitmask + frame);
 * o servidor executa a simulação compartilhada e transmite snapshots do estado.
 * O cliente prediz localmente e reconcilia com cada snapshot (rollback).
 */
export const NET = {
  TICK_HZ: 60,
  /** a cada quantos frames o servidor envia um snapshot (60/3 = 20 Hz) */
  SNAPSHOT_EVERY: 3,
  /** antecedência mínima (frames) com que o cliente marca suas entradas */
  MIN_INPUT_LEAD: 2,
  MAX_INPUT_LEAD: 14,
  /** entradas mais antigas que isto (frames) são descartadas pelo servidor */
  MAX_INPUT_AGE: 30,
  /** entradas com mais antecedência que isto são rejeitadas (anti-manipulação) */
  MAX_INPUT_AHEAD: 40,
  /** tempo para reconectar antes de perder por W.O. */
  RECONNECT_GRACE_MS: 20000,
  /** limite de mensagens de entrada por segundo por socket */
  MAX_INPUTS_PER_SEC: 150,
  ROOM_CODE_LENGTH: 6,
} as const;

export interface PlayerPublic {
  name: string;
  rating: number;
  guest: boolean;
}

export interface HelloPayload { token?: string; guestName?: string }
export interface HelloAck { ok: boolean; userId: string; name: string; guest: boolean; rating: number; error?: string }

export interface RoomPlayer extends PlayerPublic {
  ready: boolean;
  connected: boolean;
  loadout: FighterLoadout | null;
}

export interface RoomUpdate {
  code: string;
  hostIdx: number;
  you: number;
  arenaId: string;
  players: (RoomPlayer | null)[];
  status: 'lobby' | 'playing' | 'finished';
}

export interface MatchStart {
  matchId: string;
  you: 0 | 1;
  loadouts: [FighterLoadout, FighterLoadout];
  players: [PlayerPublic, PlayerPublic];
  config: MatchConfig;
  seed: number;
  /** frame atual do servidor no momento do envio (para sincronizar o relógio) */
  serverFrame: number;
  reconnectToken: string;
  ranked: boolean;
  /** estado atual (presente ao reconectar no meio da partida) */
  state?: SimState;
}

/** Snapshot autoritativo. */
export interface Snapshot {
  /** frame do estado */
  f: number;
  st: SimState;
  /** último frame de entrada aplicado de cada jogador */
  ack: [number, number];
  /** entrada atual de cada jogador (usada para predizer o adversário) */
  ib: [number, number];
  /** quantas entradas deste cliente chegaram atrasadas desde o último snapshot */
  late: number;
}

export interface MatchEnd {
  matchId: string;
  winner: number;
  reason: 'normal' | 'forfeit' | 'disconnect' | 'aborted';
  ratingChange?: [number, number];
  xp?: number;
}

export interface QueueStatus { searching: boolean; waitingSec: number; playersInQueue: number }

export interface ClientToServer {
  hello: (p: HelloPayload, ack: (r: HelloAck) => void) => void;
  'queue:join': (p: { loadout: FighterLoadout; ranked?: boolean }, ack: (r: { ok: boolean; error?: string }) => void) => void;
  'queue:leave': () => void;
  'room:create': (p: { loadout?: FighterLoadout }, ack: (r: { ok: boolean; code?: string; error?: string }) => void) => void;
  'room:join': (p: { code: string; loadout?: FighterLoadout }, ack: (r: { ok: boolean; error?: string }) => void) => void;
  'room:leave': () => void;
  'room:select': (p: { loadout: FighterLoadout }) => void;
  'room:ready': (p: { ready: boolean }) => void;
  'room:arena': (p: { arenaId: string }) => void;
  in: (p: [number, number]) => void;
  'match:rejoin': (p: { matchId: string; token: string }, ack: (r: { ok: boolean; start?: MatchStart; error?: string }) => void) => void;
  'match:forfeit': () => void;
  ping: (t: number, ack: (t: number, serverFrame: number) => void) => void;
}

export interface ServerToClient {
  'queue:status': (p: QueueStatus) => void;
  'room:update': (p: RoomUpdate) => void;
  'room:closed': (p: { reason: string }) => void;
  'match:start': (p: MatchStart) => void;
  s: (p: Snapshot) => void;
  'match:paused': (p: { who: number; deadline: number }) => void;
  'match:resumed': () => void;
  'match:end': (p: MatchEnd) => void;
  notice: (p: { message: string }) => void;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function isRoomCode(v: unknown): v is string {
  return typeof v === 'string' && v.length === NET.ROOM_CODE_LENGTH && [...v].every((c) => CODE_ALPHABET.includes(c));
}
export function makeRoomCode(rnd: () => number): string {
  let s = '';
  for (let i = 0; i < NET.ROOM_CODE_LENGTH; i++) s += CODE_ALPHABET[Math.floor(rnd() * CODE_ALPHABET.length)];
  return s;
}
