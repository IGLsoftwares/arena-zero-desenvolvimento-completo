import { BTN, type ButtonName } from '@arena-zero/shared';

/**
 * Entrada unificada: teclado (remapeável, jogadores 1 e 2), gamepad (Gamepad API, padrão "standard")
 * e controles de toque (estado escrito pelo componente TouchControls).
 * Produz o bitmask consumido pela simulação.
 */
export type KeyMap = Record<ButtonName, string[]>;

export const DEFAULT_KEYS_P1: KeyMap = {
  LEFT: ['KeyA'], RIGHT: ['KeyD'], UP: ['KeyW'], DOWN: ['KeyS'],
  JUMP: ['Space'], CROUCH: ['KeyC', 'ControlLeft'], LIGHT: ['KeyJ'], HEAVY: ['KeyK'], BLOCK: ['KeyL'],
  DODGE: ['ShiftLeft', 'KeyH'], S1: ['KeyU'], S2: ['KeyI'], S3: ['KeyO'], ULT: ['KeyP'],
};

export const DEFAULT_KEYS_P2: KeyMap = {
  LEFT: ['ArrowLeft'], RIGHT: ['ArrowRight'], UP: ['ArrowUp'], DOWN: ['ArrowDown'],
  JUMP: ['Numpad0', 'Enter'], CROUCH: ['NumpadDecimal', 'ShiftRight'], LIGHT: ['Numpad1', 'Comma'], HEAVY: ['Numpad2', 'Period'], BLOCK: ['Numpad3', 'Slash'],
  DODGE: ['NumpadEnter', 'Quote'], S1: ['Numpad4', 'KeyM'], S2: ['Numpad5', 'KeyN'], S3: ['Numpad6', 'KeyB'], ULT: ['NumpadAdd', 'Backslash'],
};

export const BUTTON_LABELS: Record<ButtonName, string> = {
  LEFT: 'Esquerda', RIGHT: 'Direita', UP: 'Profundidade (fundo)', DOWN: 'Profundidade (frente)',
  JUMP: 'Pular', CROUCH: 'Agachar', LIGHT: 'Ataque leve (soco)', HEAVY: 'Ataque pesado (chute)', BLOCK: 'Defesa',
  DODGE: 'Esquiva / Dash', S1: 'Especial 1', S2: 'Especial 2', S3: 'Especial 3', ULT: 'Golpe supremo',
};

/** Mapeamento do gamepad padrão: índice do botão -> ação */
export const DEFAULT_PAD: Partial<Record<ButtonName, number[]>> = {
  JUMP: [0], LIGHT: [2], HEAVY: [3], S1: [1], BLOCK: [5], DODGE: [4], S2: [6], S3: [7], ULT: [11, 9],
  UP: [12], DOWN: [13], LEFT: [14], RIGHT: [15], CROUCH: [10],
};

export interface InputSettings {
  keysP1: KeyMap;
  keysP2: KeyMap;
  deadzone: number;
  /** agachar com o analógico/direcional para baixo forte (opcional, além do botão) */
  stickCrouch: boolean;
  /** comandos simplificados: especial automático ao segurar o leve (assistência) */
  simpleMode: boolean;
}

export class InputManager {
  private down = new Set<string>();
  /**
   * Teclas apertadas desde a última leitura. Garante que um toque mais curto que um quadro
   * (ou que chegue durante um quadro lento) ainda conte como pressionado por uma leitura.
   */
  private latched = new Set<string>();
  touchBits = 0;
  settings: InputSettings;
  /** jogador 1 usa o primeiro gamepad; jogador 2, o segundo (versus local) */
  private padIndex: [number, number] = [0, 1];
  private listeners: (() => void)[] = [];
  onPause: (() => void) | null = null;
  enabled = true;
  private lightHold = 0;

  constructor(settings: InputSettings) {
    this.settings = settings;
    const kd = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.code === 'Escape') { this.onPause?.(); return; }
      this.down.add(e.code);
      if (!e.repeat) this.latched.add(e.code);
      if (this.isGameKey(e.code)) e.preventDefault();
    };
    const ku = (e: KeyboardEvent) => { this.down.delete(e.code); };
    const blur = () => { this.down.clear(); this.latched.clear(); };
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    window.addEventListener('blur', blur);
    this.listeners.push(() => { window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); window.removeEventListener('blur', blur); });
  }

  private isGameKey(code: string): boolean {
    for (const m of [this.settings.keysP1, this.settings.keysP2]) for (const k of Object.values(m)) if (k.includes(code)) return true;
    return false;
  }

  private fromKeys(map: KeyMap): number {
    let bits = 0;
    for (const name of Object.keys(map) as ButtonName[]) {
      for (const k of map[name]) {
        if (this.down.has(k) || this.latched.has(k)) bits |= BTN[name];
        this.latched.delete(k);
      }
    }
    return bits;
  }

  private fromPad(index: number): number {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const list = [...pads].filter((p): p is Gamepad => !!p && p.connected);
    const pad = list[index];
    if (!pad) return 0;
    let bits = 0;
    for (const [name, idx] of Object.entries(DEFAULT_PAD) as [ButtonName, number[]][]) {
      if (idx.some((i) => pad.buttons[i]?.pressed)) bits |= BTN[name];
    }
    const dz = this.settings.deadzone;
    const ax = pad.axes[0] ?? 0;
    const ay = pad.axes[1] ?? 0;
    if (ax < -dz) bits |= BTN.LEFT;
    if (ax > dz) bits |= BTN.RIGHT;
    if (ay < -dz) bits |= BTN.UP;
    if (ay > dz) bits |= this.settings.stickCrouch && ay > 0.85 ? BTN.CROUCH : BTN.DOWN;
    // gatilhos analógicos
    if ((pad.buttons[6]?.value ?? 0) > 0.5 && (pad.buttons[7]?.value ?? 0) > 0.5) bits |= BTN.ULT;
    if (pad.buttons[9]?.pressed && !this.pauseLatch) { this.pauseLatch = true; this.onPause?.(); }
    if (!pad.buttons[9]?.pressed) this.pauseLatch = false;
    return bits;
  }
  private pauseLatch = false;

  /** Entrada do jogador 1 (teclado + gamepad 1 + toque). */
  p1(): number {
    if (!this.enabled) return 0;
    let bits = this.fromKeys(this.settings.keysP1) | this.fromPad(this.padIndex[0]) | this.touchBits;
    if (this.settings.simpleMode) bits = this.assist(bits);
    return this.clean(bits);
  }

  /** Entrada do jogador 2 local (setas/numpad + gamepad 2). */
  p2(): number {
    if (!this.enabled) return 0;
    return this.clean(this.fromKeys(this.settings.keysP2) | this.fromPad(this.padIndex[1]));
  }

  /** Assistência para iniciantes: segurar o leve por um instante dispara o especial 1. */
  private assist(bits: number): number {
    if (bits & BTN.LIGHT) this.lightHold++; else this.lightHold = 0;
    if (this.lightHold === 18) bits |= BTN.S1;
    return bits;
  }

  private clean(bits: number): number {
    if ((bits & BTN.LEFT) && (bits & BTN.RIGHT)) bits &= ~(BTN.LEFT | BTN.RIGHT);
    if ((bits & BTN.UP) && (bits & BTN.DOWN)) bits &= ~(BTN.UP | BTN.DOWN);
    return bits;
  }

  anyGamepad(): boolean {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    return [...pads].some((p) => p && p.connected);
  }

  vibrate(ms: number | number[], enabled: boolean): void {
    if (!enabled) return;
    try { navigator.vibrate?.(ms); } catch { /* sem suporte */ }
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = [...pads].find((p) => p && p.connected) as (Gamepad & { vibrationActuator?: { playEffect: (t: string, o: unknown) => Promise<void> } }) | undefined;
    const d = typeof ms === 'number' ? ms : ms[0];
    void pad?.vibrationActuator?.playEffect?.('dual-rumble', { duration: d, strongMagnitude: 0.6, weakMagnitude: 0.4 }).catch(() => undefined);
  }

  dispose(): void { this.listeners.forEach((l) => l()); }
}
