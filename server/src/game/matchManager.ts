import type { Socket } from 'socket.io';
import { ARENAS, eloUpdate, xpForFight, type MatchEnd } from '@arena-zero/shared';
import type { ServerConfig } from '../config';
import type { Store } from '../database';
import type { KV } from '../services/kv';
import { log } from '../services/logger';
import { MatchRunner, type MatchPlayerInfo } from './matchRunner';

/** Registro de partidas ativas, reconexão e persistência de resultados. */
export class MatchManager {
  readonly matches = new Map<string, MatchRunner>();
  /** chave do jogador -> id da partida ativa */
  private byPlayer = new Map<string, string>();
  /** callback opcional quando uma partida termina (ex.: salas voltam ao lobby) */
  onEnded: ((m: MatchRunner, end: MatchEnd) => void) | null = null;

  constructor(private store: Store, private kv: KV, private cfg: ServerConfig) {}

  activeFor(key: string): MatchRunner | null {
    const id = this.byPlayer.get(key);
    const m = id ? this.matches.get(id) : undefined;
    return m && !m.finished ? m : null;
  }

  create(players: [MatchPlayerInfo, MatchPlayerInfo], sockets: [Socket, Socket], opts: { arenaId?: string; ranked: boolean; mode: 'quick' | 'room' }): MatchRunner {
    const arenaId = opts.arenaId ?? ARENAS[Math.floor(Math.random() * ARENAS.length)].id;
    const m = new MatchRunner({
      players, arenaId, ranked: opts.ranked, mode: opts.mode, tickScale: this.cfg.tickScale, graceMs: this.cfg.reconnectGraceMs,
      onFinish: (r, w, reason) => { void this.finalize(r, w, reason); },
    });
    this.matches.set(m.id, m);
    players.forEach((p, i) => {
      this.byPlayer.set(p.key, m.id);
      m.attach(i as 0 | 1, sockets[i]);
      sockets[i].data.matchId = m.id;
      void this.kv.set(`match:${m.id}:${i}`, m.seats[i].token, 3600);
    });
    m.start();
    return m;
  }

  /** Reconexão: valida o token do assento (guardado no KV/Redis) e reanexa o socket. */
  async rejoin(socket: Socket, matchId: string, token: string): Promise<MatchRunner | null> {
    const m = this.matches.get(matchId);
    if (!m || m.finished) return null;
    for (const i of [0, 1] as const) {
      const stored = await this.kv.get(`match:${matchId}:${i}`);
      if (stored && stored === token && m.seats[i].token === token) {
        const old = m.seats[i].socket;
        if (old && old.id !== socket.id) old.disconnect(true);
        m.attach(i, socket);
        socket.data.matchId = m.id;
        return m;
      }
    }
    return null;
  }

  private async finalize(m: MatchRunner, winner: number, reason: MatchEnd['reason']): Promise<void> {
    const [a, b] = m.seats;
    const end: MatchEnd = { matchId: m.id, winner, reason };
    try {
      if (reason !== 'aborted') {
        const st = m.sim.state;
        const ranked = m.opts.ranked && !a.guest && !b.guest;
        let delta: [number, number] = [0, 0];
        if (ranked) {
          const score = winner === 2 ? 0.5 : winner === 0 ? 1 : 0;
          const [na, nb] = eloUpdate(a.rating, b.rating, score as 0 | 0.5 | 1);
          delta = [na - a.rating, nb - b.rating];
          end.ratingChange = delta;
        }
        await this.store.addMatch({
          mode: m.opts.mode, ranked, p1User: a.userId, p2User: b.userId, p1Name: a.name, p2Name: b.name,
          p1Loadout: a.loadout, p2Loadout: b.loadout, winner, reason, frames: st.frame,
          stats: { fighters: st.fighters.map((f) => ({ hp: f.hp, wins: f.wins, ...f.stats })), rounds: st.roundWinners },
        });
        for (const [i, s] of [a, b].entries()) {
          if (!s.userId) continue;
          const won = winner === i;
          await this.store.updateUserStats(s.userId, {
            ratingDelta: delta[i], xpDelta: xpForFight(won, 'normal', true),
            win: won, loss: winner !== i && winner !== 2, draw: winner === 2, creditsDelta: won ? 60 : 20,
          });
        }
        end.xp = xpForFight(true, 'normal', true);
      }
    } catch (e) {
      log.error('match', 'falha ao salvar resultado', { id: m.id, error: (e as Error).message });
    }
    for (const [i, s] of [a, b].entries()) {
      s.socket?.emit('match:end', { ...end, xp: s.userId ? xpForFight(winner === i, 'normal', true) : 0 });
      if (s.socket) s.socket.data.matchId = undefined;
      this.byPlayer.delete(s.key);
      void this.kv.del(`match:${m.id}:${i}`);
    }
    this.onEnded?.(m, end);
    // mantém por alguns segundos para mensagens tardias e libera a memória
    setTimeout(() => this.matches.delete(m.id), 5000).unref();
  }

  shutdown(): void {
    for (const m of this.matches.values()) { if (!m.finished) m.finish(2, 'aborted'); m.stop(); }
  }
}
