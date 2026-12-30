import { io, type Socket } from 'socket.io-client';
import type {
  ClientToServer, FighterLoadout, HelloAck, MatchEnd, MatchStart, QueueStatus, RoomUpdate, ServerToClient, Snapshot,
} from '@arena-zero/shared';

type Events = {
  status: (s: 'desconectado' | 'conectando' | 'conectado') => void;
  room: (r: RoomUpdate) => void;
  roomClosed: (reason: string) => void;
  queue: (q: QueueStatus) => void;
  matchStart: (m: MatchStart) => void;
  snapshot: (s: Snapshot) => void;
  paused: (p: { who: number; deadline: number }) => void;
  resumed: () => void;
  matchEnd: (m: MatchEnd) => void;
  notice: (msg: string) => void;
  ping: (ms: number) => void;
};

/**
 * Cliente Socket.IO do multiplayer: identidade, fila, salas, partida, ping e reconexão automática
 * (o token de reconexão da partida fica no sessionStorage).
 */
export class NetClient {
  private socket: Socket<ServerToClient, ClientToServer> | null = null;
  private handlers: Partial<Record<keyof Events, Set<(...a: never[]) => void>>> = {};
  identity: HelloAck | null = null;
  rtt = 80;
  serverFrameAtPing = 0;
  pingAt = 0;
  private pingTimer: number | null = null;
  status: 'desconectado' | 'conectando' | 'conectado' = 'desconectado';

  constructor(private url: string = '') {}

  on<K extends keyof Events>(ev: K, fn: Events[K]): () => void {
    const set = (this.handlers[ev] ??= new Set());
    set.add(fn as (...a: never[]) => void);
    return () => { set.delete(fn as (...a: never[]) => void); };
  }

  private emitLocal<K extends keyof Events>(ev: K, ...args: Parameters<Events[K]>): void {
    this.handlers[ev]?.forEach((fn) => (fn as unknown as (...a: unknown[]) => void)(...args));
  }

  private setStatus(s: NetClient['status']): void { this.status = s; this.emitLocal('status', s); }

  connect(auth: { token?: string; guestName?: string }): Promise<HelloAck> {
    this.disconnect();
    this.setStatus('conectando');
    const socket: Socket<ServerToClient, ClientToServer> = io(this.url || undefined, { transports: ['websocket', 'polling'], reconnection: true, reconnectionDelay: 800, timeout: 8000 });
    this.socket = socket;
    socket.on('room:update', (r) => this.emitLocal('room', r));
    socket.on('room:closed', (r) => this.emitLocal('roomClosed', r.reason));
    socket.on('queue:status', (q) => this.emitLocal('queue', q));
    socket.on('match:start', (m) => {
      sessionStorage.setItem('az-rejoin', JSON.stringify({ matchId: m.matchId, token: m.reconnectToken }));
      this.emitLocal('matchStart', m);
    });
    socket.on('s', (s) => this.emitLocal('snapshot', s));
    socket.on('match:paused', (p) => this.emitLocal('paused', p));
    socket.on('match:resumed', () => this.emitLocal('resumed'));
    socket.on('match:end', (m) => { sessionStorage.removeItem('az-rejoin'); this.emitLocal('matchEnd', m); });
    socket.on('notice', (n) => this.emitLocal('notice', n.message));
    return new Promise((resolve, reject) => {
      const hello = () => {
        socket.emit('hello', auth, (ack) => {
          if (!ack.ok) { reject(new Error(ack.error ?? 'Falha ao entrar')); return; }
          this.identity = ack;
          this.setStatus('conectado');
          this.startPing();
          // reconexão automática a uma partida em andamento
          const rj = sessionStorage.getItem('az-rejoin');
          if (rj) {
            const { matchId, token } = JSON.parse(rj) as { matchId: string; token: string };
            socket.emit('match:rejoin', { matchId, token }, (r) => {
              if (r.ok && r.start) this.emitLocal('matchStart', r.start);
              else sessionStorage.removeItem('az-rejoin');
            });
          }
          resolve(ack);
        });
      };
      socket.on('connect', hello);
      socket.on('disconnect', () => this.setStatus('conectando'));
      socket.on('connect_error', (e) => { if (!this.identity) { this.setStatus('desconectado'); reject(new Error(`Servidor indisponível (${e.message})`)); } });
    });
  }

  private startPing(): void {
    if (this.pingTimer !== null) clearInterval(this.pingTimer);
    const ping = () => {
      const t = performance.now();
      this.socket?.emit('ping', t, (back, frame) => {
        const now = performance.now();
        const sample = now - back;
        this.rtt = this.rtt * 0.7 + sample * 0.3;
        this.serverFrameAtPing = frame;
        this.pingAt = now;
        this.emitLocal('ping', Math.round(this.rtt));
      });
    };
    ping();
    this.pingTimer = window.setInterval(ping, 1000);
  }

  queueJoin(loadout: FighterLoadout, ranked: boolean): Promise<{ ok: boolean; error?: string }> {
    return new Promise((r) => this.socket?.emit('queue:join', { loadout, ranked }, r));
  }
  queueLeave(): void { this.socket?.emit('queue:leave'); }
  roomCreate(loadout?: FighterLoadout): Promise<{ ok: boolean; code?: string; error?: string }> {
    return new Promise((r) => this.socket?.emit('room:create', { loadout }, r));
  }
  roomJoin(code: string, loadout?: FighterLoadout): Promise<{ ok: boolean; error?: string }> {
    return new Promise((r) => this.socket?.emit('room:join', { code, loadout }, r));
  }
  roomLeave(): void { this.socket?.emit('room:leave'); }
  roomSelect(loadout: FighterLoadout): void { this.socket?.emit('room:select', { loadout }); }
  roomReady(ready: boolean): void { this.socket?.emit('room:ready', { ready }); }
  roomArena(arenaId: string): void { this.socket?.emit('room:arena', { arenaId }); }
  sendInput(frame: number, bits: number): void { this.socket?.emit('in', [frame, bits]); }
  forfeit(): void { this.socket?.emit('match:forfeit'); }

  disconnect(): void {
    if (this.pingTimer !== null) { clearInterval(this.pingTimer); this.pingTimer = null; }
    this.socket?.removeAllListeners();
    this.socket?.disconnect();
    this.socket = null;
    this.identity = null;
    this.setStatus('desconectado');
  }
}

export const net = new NetClient();
