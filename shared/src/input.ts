/**
 * Entrada de um frame codificada como bitmask (14 bits). É o único dado que um cliente
 * envia ao servidor durante uma partida online: o cliente nunca informa dano, posição ou vitória.
 */
export const BTN = {
  LEFT: 1 << 0,
  RIGHT: 1 << 1,
  /** Profundidade: afastar da câmera (-z) */
  UP: 1 << 2,
  /** Profundidade: aproximar da câmera (+z) */
  DOWN: 1 << 3,
  JUMP: 1 << 4,
  CROUCH: 1 << 5,
  LIGHT: 1 << 6,
  HEAVY: 1 << 7,
  BLOCK: 1 << 8,
  DODGE: 1 << 9,
  S1: 1 << 10,
  S2: 1 << 11,
  S3: 1 << 12,
  ULT: 1 << 13,
} as const;

export type ButtonName = keyof typeof BTN;
export const BUTTON_NAMES = Object.keys(BTN) as ButtonName[];
export const BTN_MASK = (1 << 14) - 1;
export type InputBits = number;

export function hasBtn(bits: InputBits, b: number): boolean {
  return (bits & b) !== 0;
}

/** Valida uma entrada recebida pela rede. */
export function sanitizeInput(v: unknown): InputBits {
  if (typeof v !== 'number' || !Number.isInteger(v)) return 0;
  let bits = v & BTN_MASK;
  // direções opostas simultâneas são anuladas (proteção contra entradas impossíveis)
  if ((bits & BTN.LEFT) && (bits & BTN.RIGHT)) bits &= ~(BTN.LEFT | BTN.RIGHT);
  if ((bits & BTN.UP) && (bits & BTN.DOWN)) bits &= ~(BTN.UP | BTN.DOWN);
  return bits;
}

/** Espelha as entradas horizontais (útil para IA e testes). */
export function mirrorInput(bits: InputBits): InputBits {
  const l = bits & BTN.LEFT;
  const r = bits & BTN.RIGHT;
  bits &= ~(BTN.LEFT | BTN.RIGHT);
  if (l) bits |= BTN.RIGHT;
  if (r) bits |= BTN.LEFT;
  return bits;
}
