import { existsSync } from 'node:fs';
import { createApp } from './app';
import { loadConfig } from './config';
import { log } from './services/logger';

/** Lê server/.env quando existir (Node 20.12+). Variáveis já definidas no ambiente têm prioridade. */
function loadDotEnv(): void {
  const loader = (process as { loadEnvFile?: (path?: string) => void }).loadEnvFile;
  if (typeof loader !== 'function' || !existsSync('.env')) return;
  try { loader('.env'); } catch (e) { log.warn('config', 'não foi possível ler .env', { error: (e as Error).message }); }
}

async function main() {
  loadDotEnv();
  const cfg = loadConfig();
  const app = await createApp(cfg);
  const shutdown = async (sig: string) => {
    log.info('server', `encerrando (${sig})`);
    await app.close().catch(() => undefined);
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('unhandledRejection', (e) => log.error('server', 'promessa rejeitada sem tratamento', { error: String(e) }));
}

main().catch((e) => {
  log.error('server', 'falha ao iniciar', { error: (e as Error).message });
  process.exit(1);
});
