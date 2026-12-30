import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { NextFunction, Request, Response } from 'express';
import type { ServerConfig } from '../config';

export interface TokenClaims { sub: string; name: string }

export class AuthService {
  /** hash fictício para igualar o tempo de resposta quando o usuário não existe */
  readonly dummyHash: string;
  constructor(private cfg: ServerConfig) {
    this.dummyHash = bcrypt.hashSync('arena-zero-dummy', 11);
  }

  hashPassword(pw: string): Promise<string> {
    return bcrypt.hash(pw, 11);
  }

  verifyPassword(pw: string, hash: string): Promise<boolean> {
    return bcrypt.compare(pw, hash);
  }

  sign(c: TokenClaims): string {
    return jwt.sign({ name: c.name }, this.cfg.jwtSecret, {
      subject: c.sub, expiresIn: this.cfg.jwtExpires as jwt.SignOptions['expiresIn'], algorithm: 'HS256', issuer: 'arena-zero',
    });
  }

  verify(token: string): TokenClaims | null {
    try {
      const p = jwt.verify(token, this.cfg.jwtSecret, { algorithms: ['HS256'], issuer: 'arena-zero' }) as jwt.JwtPayload;
      if (typeof p.sub !== 'string' || typeof p.name !== 'string') return null;
      return { sub: p.sub, name: p.name };
    } catch {
      return null;
    }
  }
}

export interface AuthedRequest extends Request { user?: TokenClaims }

export function requireAuth(auth: AuthService) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const h = req.headers.authorization;
    const token = h?.startsWith('Bearer ') ? h.slice(7) : null;
    const claims = token ? auth.verify(token) : null;
    if (!claims) { res.status(401).json({ error: 'Não autenticado' }); return; }
    req.user = claims;
    next();
  };
}
