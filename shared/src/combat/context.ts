import type { FighterDef, SimEvent, SimState } from '../types';

/** Contexto passado a cada subsistema durante um passo da simulação. */
export interface SimCtx {
  s: SimState;
  defs: [FighterDef, FighterDef];
  events: SimEvent[];
  inputs: [number, number];
}

export function emit(ctx: SimCtx, e: SimEvent): void {
  ctx.events.push(e);
}
