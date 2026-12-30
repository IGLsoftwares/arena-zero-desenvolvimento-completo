/** Logger estruturado (JSON em produção, legível em desenvolvimento). */
type Level = 'debug' | 'info' | 'warn' | 'error';
const ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const min = ORDER[(process.env.LOG_LEVEL as Level) ?? 'info'] ?? 20;
const json = process.env.NODE_ENV === 'production';
const silent = process.env.LOG_SILENT === '1';

function write(level: Level, scope: string, msg: string, data?: Record<string, unknown>): void {
  if (silent || ORDER[level] < min) return;
  if (json) {
    process.stdout.write(JSON.stringify({ t: new Date().toISOString(), level, scope, msg, ...data }) + '\n');
    return;
  }
  const color = { debug: 90, info: 36, warn: 33, error: 31 }[level];
  const extra = data && Object.keys(data).length ? ' ' + JSON.stringify(data) : '';
  process.stdout.write(`\x1b[${color}m${level.toUpperCase().padEnd(5)}\x1b[0m [${scope}] ${msg}${extra}\n`);
}

export const log = {
  debug: (s: string, m: string, d?: Record<string, unknown>) => write('debug', s, m, d),
  info: (s: string, m: string, d?: Record<string, unknown>) => write('info', s, m, d),
  warn: (s: string, m: string, d?: Record<string, unknown>) => write('warn', s, m, d),
  error: (s: string, m: string, d?: Record<string, unknown>) => write('error', s, m, d),
};

/** Métricas simples em memória (expostas em /api/health). */
export const metrics = {
  startedAt: Date.now(),
  matchesStarted: 0,
  matchesFinished: 0,
  activeMatches: 0,
  socketsConnected: 0,
  inputsRejected: 0,
  /** motivo das rejeições: taxa, formato inválido, adiantada demais, atrasada demais */
  inputsRejectedBy: { rate: 0, malformed: 0, ahead: 0, late: 0 },
  httpErrors: 0,
  tickOverruns: 0,
};
