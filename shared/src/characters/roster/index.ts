import { TORA } from './tora';
import { YUZUKI } from './yuzuki';
import { LYRA } from './lyra';
import { NOX } from './nox';
import { BRAM } from './bram';
import { SUZU } from './suzu';
import { NULLIS } from './nullis';
import { GAEL } from './gael';
import { MIKA } from './mika';
import type { RosterCharacter } from './types';

export type { RosterCharacter } from './types';

/** Registro do elenco. Novos personagens: crie o arquivo e adicione-o aqui. */
export const ROSTER: RosterCharacter[] = [TORA, YUZUKI, LYRA, NOX, BRAM, SUZU, GAEL, MIKA, NULLIS];

export const ROSTER_BY_ID: Record<string, RosterCharacter> = Object.fromEntries(ROSTER.map((c) => [c.id, c]));

export function getRosterCharacter(id: string): RosterCharacter | undefined {
  return ROSTER_BY_ID[id];
}
