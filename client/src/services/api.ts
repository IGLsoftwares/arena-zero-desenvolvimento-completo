/** Cliente REST do servidor do ARENA ZERO. */
export interface PublicUser {
  id: string; username: string; rating: number; rank: string; xp: number; level: number;
  levelProgress: number; levelNext: number; credits: number; wins: number; losses: number; draws: number;
  unlocked: string[]; createdAt: string;
}

const TOKEN_KEY = 'az-token';

export function getToken(): string | null { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } }
export function setToken(t: string | null): void { try { if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ } }

export class ApiError extends Error { constructor(msg: string, readonly status: number) { super(msg); } }

export async function api<T>(path: string, init: { method?: string; body?: unknown; auth?: boolean } = {}): Promise<T> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  const token = getToken();
  if (init.auth !== false && token) headers.authorization = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { method: init.method ?? (init.body ? 'POST' : 'GET'), headers, body: init.body ? JSON.stringify(init.body) : undefined });
  } catch {
    throw new ApiError('Servidor indisponível. O modo offline continua funcionando.', 0);
  }
  const text = await res.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* resposta não-JSON */ }
  if (!res.ok) {
    if (res.status === 401) setToken(null);
    throw new ApiError((data as { error?: string } | null)?.error ?? `Erro ${res.status}`, res.status);
  }
  return data as T;
}
