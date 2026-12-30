import { randomBytes } from 'node:crypto';
import { log } from './services/logger';

export interface ServerConfig {
  port: number;
  host: string;
  production: boolean;
  databaseUrl: string | null;
  redisUrl: string | null;
  jwtSecret: string;
  jwtExpires: string;
  corsOrigins: string[];
  /** caminho do build do cliente (servido em produção) */
  clientDist: string | null;
  /** armazenamento em arquivo quando não há PostgreSQL (apenas desenvolvimento) */
  devStorePath: string | null;
  /** multiplicador da velocidade do relógio da partida (apenas testes) */
  tickScale: number;
  reconnectGraceMs: number;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const production = env.NODE_ENV === 'production';
  let jwtSecret = env.JWT_SECRET ?? '';
  if (!jwtSecret || jwtSecret.length < 32) {
    if (production) throw new Error('JWT_SECRET (32+ caracteres) é obrigatório em produção');
    jwtSecret = randomBytes(48).toString('hex');
    log.warn('config', 'JWT_SECRET ausente: usando segredo aleatório (tokens expiram ao reiniciar). Defina JWT_SECRET no .env');
  }
  return {
    port: Number(env.PORT ?? 3001),
    host: env.HOST ?? '0.0.0.0',
    production,
    databaseUrl: env.DATABASE_URL || null,
    redisUrl: env.REDIS_URL || null,
    jwtSecret,
    jwtExpires: env.JWT_EXPIRES ?? '7d',
    corsOrigins: (env.CORS_ORIGIN ?? 'http://localhost:5173,http://127.0.0.1:5173').split(',').map((s) => s.trim()).filter(Boolean),
    clientDist: env.CLIENT_DIST ?? null,
    devStorePath: env.DEV_STORE === 'memory' ? null : (env.DEV_STORE ?? '.data/dev-store.json'),
    tickScale: production ? 1 : Math.max(0.1, Math.min(20, Number(env.ARENA_TICK_SCALE ?? 1))),
    reconnectGraceMs: Number(env.RECONNECT_GRACE_MS ?? 20000),
  };
}
