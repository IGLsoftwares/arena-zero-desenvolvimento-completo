import { createServer, type Server as HttpServer } from 'node:http';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { Server } from 'socket.io';
import { apiRouter } from './api/routes';
import { AuthService } from './auth/auth';
import type { ServerConfig } from './config';
import { createStore } from './database';
import { MatchManager } from './game/matchManager';
import { RoomManager } from './rooms/roomManager';
import { createKV } from './services/kv';
import { log, metrics } from './services/logger';
import { attachGateway } from './sockets/gateway';

export interface App {
  http: HttpServer;
  close(): Promise<void>;
  port(): number;
}

export async function createApp(cfg: ServerConfig): Promise<App> {
  const store = await createStore(cfg);
  const kv = await createKV(cfg.redisUrl);
  const auth = new AuthService(cfg);
  const matches = new MatchManager(store, kv, cfg);
  const rooms = new RoomManager(matches);

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        fontSrc: ["'self'", 'data:'],
        connectSrc: ["'self'", 'ws:', 'wss:'],
        mediaSrc: ["'self'", 'data:', 'blob:'],
        workerSrc: ["'self'", 'blob:'],
      },
    },
    crossOriginEmbedderPolicy: false,
  }));
  app.use(cors({ origin: cfg.corsOrigins, credentials: false }));
  app.use(express.json({ limit: '64kb' }));
  app.use('/api', rateLimit({ windowMs: 60_000, limit: 240, standardHeaders: 'draft-8', legacyHeaders: false }));

  let queueSize = () => 0;
  app.use('/api', apiRouter(store, auth, kv, () => ({ queue: queueSize(), rooms: rooms.count })));

  if (cfg.clientDist) {
    const dist = resolve(cfg.clientDist);
    if (existsSync(dist)) {
      app.use(express.static(dist, { maxAge: '1h', index: false }));
      // rotas do app (sem extensão) recebem o index.html; arquivos inexistentes (.glb, .wav...) recebem 404
      app.get(/^(?!\/api|\/socket\.io).*/, (req, res) => {
        if (/\.[a-z0-9]{2,5}$/i.test(req.path)) { res.status(404).json({ error: 'arquivo não encontrado' }); return; }
        res.sendFile(join(dist, 'index.html'));
      });
      log.info('http', 'servindo o cliente', { dist });
    } else log.warn('http', 'CLIENT_DIST não encontrado', { dist });
  }

  app.use((err: Error & { status?: number; type?: string }, _req: Request, res: Response, next: NextFunction) => {
    void next;
    metrics.httpErrors++;
    if (err.type === 'entity.parse.failed') { res.status(400).json({ error: 'JSON inválido' }); return; }
    if (err.type === 'entity.too.large') { res.status(413).json({ error: 'Requisição muito grande' }); return; }
    log.error('http', 'erro não tratado', { error: err.message });
    res.status(err.status ?? 500).json({ error: 'Erro interno' });
  });

  const http = createServer(app);
  const io = new Server(http, {
    cors: { origin: cfg.corsOrigins },
    perMessageDeflate: { threshold: 512 },
    maxHttpBufferSize: 64 * 1024,
    pingInterval: 10000,
    pingTimeout: 8000,
  });
  const gw = attachGateway(io as never, { store, auth, kv, matches, rooms });
  queueSize = () => gw.queue.size;

  await new Promise<void>((res) => http.listen(cfg.port, cfg.host, () => res()));
  const port = () => {
    const a = http.address();
    return typeof a === 'object' && a ? a.port : cfg.port;
  };
  log.info('http', `ARENA ZERO servidor ouvindo em http://${cfg.host}:${port()}`, { store: store.kind, kv: kv.kind });

  return {
    http,
    port,
    async close() {
      matches.shutdown();
      rooms.shutdown();
      gw.queue.close();
      io.close();
      await new Promise<void>((res) => http.close(() => res()));
      await store.close();
      await kv.close();
    },
  };
}
