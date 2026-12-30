import { Redis } from 'ioredis';
import { log } from './logger';

/**
 * Armazenamento chave-valor temporário: sessões de partida (reconexão),
 * contadores de limitação de tentativas de login e presença.
 * Usa Redis quando REDIS_URL está configurado; caso contrário, memória do processo.
 */
export interface KV {
  readonly kind: 'redis' | 'memory';
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSec: number): Promise<void>;
  del(key: string): Promise<void>;
  /** incrementa e define expiração na primeira escrita; retorna o valor */
  incr(key: string, ttlSec: number): Promise<number>;
  close(): Promise<void>;
}

class MemoryKV implements KV {
  readonly kind = 'memory' as const;
  private m = new Map<string, { v: string; exp: number }>();
  private sweep = setInterval(() => {
    const now = Date.now();
    for (const [k, e] of this.m) if (e.exp <= now) this.m.delete(k);
  }, 30000).unref();

  async get(key: string) {
    const e = this.m.get(key);
    if (!e || e.exp <= Date.now()) { this.m.delete(key); return null; }
    return e.v;
  }
  async set(key: string, value: string, ttlSec: number) { this.m.set(key, { v: value, exp: Date.now() + ttlSec * 1000 }); }
  async del(key: string) { this.m.delete(key); }
  async incr(key: string, ttlSec: number) {
    const cur = await this.get(key);
    const n = (cur ? Number(cur) : 0) + 1;
    const e = this.m.get(key);
    this.m.set(key, { v: String(n), exp: e && cur ? e.exp : Date.now() + ttlSec * 1000 });
    return n;
  }
  async close() { clearInterval(this.sweep); }
}

class RedisKV implements KV {
  readonly kind = 'redis' as const;
  constructor(private r: Redis) {}
  async get(key: string) { return this.r.get(`az:${key}`); }
  async set(key: string, value: string, ttlSec: number) { await this.r.set(`az:${key}`, value, 'EX', Math.max(1, Math.round(ttlSec))); }
  async del(key: string) { await this.r.del(`az:${key}`); }
  async incr(key: string, ttlSec: number) {
    const k = `az:${key}`;
    const res = await this.r.multi().incr(k).expire(k, Math.max(1, Math.round(ttlSec)), 'NX').exec();
    return Number(res?.[0]?.[1] ?? 1);
  }
  async close() { await this.r.quit(); }
}

export async function createKV(url: string | null): Promise<KV> {
  if (!url) {
    log.warn('kv', 'REDIS_URL ausente: sessões e filas temporárias em memória do processo');
    return new MemoryKV();
  }
  const r = new Redis(url, { maxRetriesPerRequest: 2, lazyConnect: true, enableOfflineQueue: false });
  r.on('error', (e) => log.error('kv', 'erro no Redis', { error: e.message }));
  await r.connect();
  await r.ping();
  log.info('kv', 'Redis conectado');
  return new RedisKV(r);
}
