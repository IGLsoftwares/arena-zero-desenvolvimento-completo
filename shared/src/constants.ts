/** Constantes globais da simulação. Todas as unidades estão em metros e frames (60 Hz). */
export const SIM_FPS = 60;
export const FRAME_MS = 1000 / SIM_FPS;

/** Plano de combate 2.5D */
export const STAGE_HALF_WIDTH = 8.5;
export const DEPTH_LIMIT = 1.5;
export const MAX_SEPARATION = 9.2;
export const GRAVITY = -0.0105;
export const PUSH_WIDTH = 0.62;
export const PUSH_DEPTH = 0.55;

/** Regras de partida padrão */
export const DEFAULT_ROUND_SECONDS = 99;
export const DEFAULT_ROUNDS_TO_WIN = 2;
export const FIRST_INTRO_FRAMES = 170;
export const INTRO_FRAMES = 100;
export const ROUND_END_FRAMES = 170;
export const KO_SLOWMO_FRAMES = 70;
export const MATCH_END_FRAMES = 240;

/** Combate */
export const BUFFER_WINDOW = 7;
export const MAX_JUGGLE = 5;
export const ENERGY_MAX = 100;
export const PARRY_WINDOW = 6;
export const THROW_TECH_WINDOW = 8;
export const THROW_RANGE = 1.05;
export const DOUBLE_TAP_WINDOW = 12;
export const GUARD_REGEN = 0.12;
export const SUPER_FREEZE_FRAMES = 48;
export const MIN_COMBO_SCALE = 0.32;
