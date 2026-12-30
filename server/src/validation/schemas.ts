import { z } from 'zod';

export const credentialsSchema = z.object({
  username: z.string().trim().min(3, 'Mínimo de 3 caracteres').max(20, 'Máximo de 20 caracteres')
    .regex(/^[A-Za-z0-9_\-.]+$/, 'Use apenas letras, números, _ - .'),
  password: z.string().min(8, 'A senha precisa de 8+ caracteres').max(128),
});

/** O conteúdo detalhado é validado por validateCustomCharacter (shared). Aqui só o envelope. */
export const characterSchema = z.object({
  character: z.record(z.string(), z.unknown()),
}).strict();

export const arcadeRunSchema = z.object({
  character: z.string().min(1).max(64),
  difficulty: z.enum(['muito_facil', 'facil', 'normal', 'dificil', 'extremo', 'especialista']),
  cleared: z.boolean(),
  score: z.number().int().min(0).max(2_000_000),
  stages: z.number().int().min(0).max(6),
}).strict();

export const uuidSchema = z.string().uuid();

export function zodMessage(e: z.ZodError): string {
  return e.issues.map((i) => i.message).join('; ');
}
