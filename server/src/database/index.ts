import type { ServerConfig } from '../config';
import { log } from '../services/logger';
import { MemoryStore } from './memoryStore';
import { PgStore } from './pgStore';
import type { Store } from './types';

export * from './types';

export async function createStore(cfg: ServerConfig): Promise<Store> {
  if (cfg.databaseUrl) {
    const s = new PgStore(cfg.databaseUrl);
    await s.init();
    log.info('db', 'PostgreSQL conectado');
    return s;
  }
  if (cfg.production) throw new Error('DATABASE_URL é obrigatório em produção');
  log.warn('db', 'DATABASE_URL ausente: usando armazenamento local de desenvolvimento (não use em produção)');
  const s = new MemoryStore(cfg.devStorePath);
  await s.init();
  return s;
}
