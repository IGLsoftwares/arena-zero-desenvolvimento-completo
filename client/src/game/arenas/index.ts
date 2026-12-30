import type { ArenaFactory } from './Arena';
import { neoKyoto } from './neoKyoto';
import { templo } from './templo';
import { floresta } from './floresta';
import { ruinas } from './ruinas';
import { nucleo } from './nucleo';
import { vazio } from './vazio';

export type { ArenaBuild, ArenaContext, ArenaFactory } from './Arena';

/** Registro de arenas. Para adicionar uma nova: crie o arquivo, registre aqui e em shared/src/arenas.ts. */
export const ARENA_FACTORIES: Record<string, ArenaFactory> = {
  'neo-kyoto': neoKyoto,
  templo,
  floresta,
  ruinas,
  nucleo,
  vazio,
};
