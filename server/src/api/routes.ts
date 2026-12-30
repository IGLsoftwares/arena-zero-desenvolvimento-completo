import { Router, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import {
  arcadeRewards, levelFromXp, rankName, ROSTER_BY_ID, validateCustomCharacter, LoadoutError, type Difficulty,
} from '@arena-zero/shared';
import { requireAuth, type AuthService, type AuthedRequest } from '../auth/auth';
import { ConflictError, type Store, type UserRecord } from '../database';
import type { KV } from '../services/kv';
import { log, metrics } from '../services/logger';
import { arcadeRunSchema, characterSchema, credentialsSchema, uuidSchema, zodMessage } from '../validation/schemas';

const MAX_CHARACTERS = 12;

export function publicUser(u: UserRecord) {
  const lv = levelFromXp(u.xp);
  return {
    id: u.id, username: u.username, rating: u.rating, rank: rankName(u.rating), xp: u.xp, level: lv.level,
    levelProgress: lv.current, levelNext: lv.next, credits: u.credits, wins: u.wins, losses: u.losses, draws: u.draws,
    unlocked: u.unlocked, createdAt: u.createdAt,
  };
}

const wrap = (fn: (req: AuthedRequest, res: Response) => Promise<void>) =>
  (req: AuthedRequest, res: Response) => {
    fn(req, res).catch((e: unknown) => {
      metrics.httpErrors++;
      log.error('api', 'erro na rota', { path: req.path, error: (e as Error).message });
      if (!res.headersSent) res.status(500).json({ error: 'Erro interno' });
    });
  };

export function apiRouter(store: Store, auth: AuthService, kv: KV, info: () => Record<string, unknown>): Router {
  const r = Router();
  const authed = requireAuth(auth);
  const authLimiter = rateLimit({ windowMs: 60_000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Muitas tentativas. Aguarde um minuto.' } });

  r.get('/health', (_req, res) => {
    res.json({ ok: true, store: store.kind, kv: kv.kind, uptimeSec: Math.round((Date.now() - metrics.startedAt) / 1000), ...metrics, ...info() });
  });

  r.post('/auth/register', authLimiter, wrap(async (req, res) => {
    const p = credentialsSchema.safeParse(req.body);
    if (!p.success) { res.status(400).json({ error: zodMessage(p.error) }); return; }
    try {
      const u = await store.createUser(p.data.username, await auth.hashPassword(p.data.password));
      log.info('auth', 'novo usuário', { user: u.username });
      res.status(201).json({ token: auth.sign({ sub: u.id, name: u.username }), user: publicUser(u) });
    } catch (e) {
      if (e instanceof ConflictError) { res.status(409).json({ error: e.message }); return; }
      throw e;
    }
  }));

  r.post('/auth/login', authLimiter, wrap(async (req, res) => {
    const p = credentialsSchema.safeParse(req.body);
    if (!p.success) { res.status(400).json({ error: 'Usuário ou senha inválidos' }); return; }
    // proteção contra força bruta por usuário (além do limite por IP)
    const key = `login:${p.data.username.toLowerCase()}`;
    const attempts = await kv.incr(key, 900);
    if (attempts > 10) { res.status(429).json({ error: 'Conta bloqueada temporariamente por excesso de tentativas.' }); return; }
    const u = await store.getUserByName(p.data.username);
    const ok = u ? await auth.verifyPassword(p.data.password, u.passwordHash) : await auth.verifyPassword(p.data.password, auth.dummyHash).then(() => false);
    if (!u || !ok) { res.status(401).json({ error: 'Usuário ou senha inválidos' }); return; }
    await kv.del(key);
    await store.touchLogin(u.id);
    res.json({ token: auth.sign({ sub: u.id, name: u.username }), user: publicUser(u) });
  }));

  r.get('/auth/me', authed, wrap(async (req, res) => {
    const u = await store.getUserById(req.user!.sub);
    if (!u) { res.status(404).json({ error: 'Usuário não encontrado' }); return; }
    res.json({ user: publicUser(u) });
  }));

  r.get('/profile', authed, wrap(async (req, res) => {
    const u = await store.getUserById(req.user!.sub);
    if (!u) { res.status(404).json({ error: 'Usuário não encontrado' }); return; }
    const [matches, arcade, chars] = await Promise.all([
      store.listMatches(u.id, 20), store.listArcadeRuns(u.id, 20), store.countCharacters(u.id),
    ]);
    res.json({
      user: publicUser(u),
      characters: chars,
      matches: matches.map((m) => {
        const me = m.p1User === u.id ? 0 : 1;
        return {
          id: m.id, mode: m.mode, ranked: m.ranked, createdAt: m.createdAt, reason: m.reason,
          opponent: me === 0 ? m.p2Name : m.p1Name,
          myLoadout: me === 0 ? m.p1Loadout : m.p2Loadout,
          result: m.winner === 2 ? 'empate' : m.winner === me ? 'vitória' : 'derrota',
        };
      }),
      arcade,
    });
  }));

  r.get('/leaderboard', wrap(async (_req, res) => {
    const rows = await store.leaderboard(50);
    res.json({ rows: rows.map((x) => ({ ...x, rank: rankName(x.rating) })) });
  }));

  // ---- personagens criados
  r.get('/characters', authed, wrap(async (req, res) => {
    const list = await store.listCharacters(req.user!.sub);
    res.json({ characters: list.map((c) => c.character) });
  }));

  r.post('/characters', authed, wrap(async (req, res) => {
    const p = characterSchema.safeParse(req.body);
    if (!p.success) { res.status(400).json({ error: zodMessage(p.error) }); return; }
    if (await store.countCharacters(req.user!.sub) >= MAX_CHARACTERS) { res.status(400).json({ error: `Limite de ${MAX_CHARACTERS} personagens` }); return; }
    try {
      const ch = validateCustomCharacter(p.data.character);
      const saved = await store.saveCharacter(req.user!.sub, ch);
      res.status(201).json({ character: saved!.character });
    } catch (e) {
      if (e instanceof LoadoutError) { res.status(400).json({ error: e.message }); return; }
      throw e;
    }
  }));

  r.put('/characters/:id', authed, wrap(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    const p = characterSchema.safeParse(req.body);
    if (!id.success || !p.success) { res.status(400).json({ error: 'Requisição inválida' }); return; }
    try {
      const ch = validateCustomCharacter(p.data.character);
      const saved = await store.saveCharacter(req.user!.sub, ch, id.data);
      if (!saved) { res.status(404).json({ error: 'Personagem não encontrado' }); return; }
      res.json({ character: saved.character });
    } catch (e) {
      if (e instanceof LoadoutError) { res.status(400).json({ error: e.message }); return; }
      throw e;
    }
  }));

  r.delete('/characters/:id', authed, wrap(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) { res.status(400).json({ error: 'Requisição inválida' }); return; }
    const ok = await store.deleteCharacter(req.user!.sub, id.data);
    res.status(ok ? 204 : 404).end();
  }));

  // ---- progresso do Arcade (executado no cliente; recompensas limitadas e marcadas como não verificadas)
  r.post('/progress/arcade', authed, wrap(async (req, res) => {
    const p = arcadeRunSchema.safeParse(req.body);
    if (!p.success) { res.status(400).json({ error: zodMessage(p.error) }); return; }
    const uid = req.user!.sub;
    const recent = await kv.incr(`arcade:${uid}`, 60);
    if (recent > 3) { res.status(429).json({ error: 'Muitos envios. Aguarde.' }); return; }
    const charOk = ROSTER_BY_ID[p.data.character] || p.data.character === 'custom';
    if (!charOk) { res.status(400).json({ error: 'Personagem inválido' }); return; }
    const cleared = p.data.cleared && p.data.stages === 6;
    const reward = arcadeRewards(cleared, p.data.difficulty as Difficulty, Math.min(p.data.score, 400_000));
    await store.addArcadeRun({ userId: uid, ...p.data, cleared });
    const u = await store.updateUserStats(uid, { xpDelta: reward.xp, creditsDelta: reward.credits, unlock: reward.unlock });
    res.json({ reward, user: u ? publicUser(u) : null });
  }));

  r.use((_req, res) => { res.status(404).json({ error: 'Rota não encontrada' }); });
  return r;
}
