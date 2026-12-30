import type { AppearanceConfig } from './characters/appearance';

export type Element =
  | 'fire' | 'wind' | 'lightning' | 'ice' | 'shadow' | 'earth'
  | 'arcane' | 'spirit' | 'light' | 'void' | 'none';

export type ClassId = 'lutador' | 'espadachim' | 'mago' | 'assassino' | 'guardiao' | 'invocador';

export type AttackLevel = 'high' | 'mid' | 'low' | 'overhead' | 'unblockable';
export type MoveType = 'light' | 'heavy' | 'special' | 'ultimate' | 'throw';
export type CancelKind = 'chain' | 'heavy' | 'special' | 'ultimate' | 'jump';

/** Caixa no espaço local do lutador. x é para frente (multiplicado pela direção), y para cima. */
export interface Box {
  x: number; y: number; z?: number;
  w: number; h: number; d: number;
}

export interface HitboxDef extends Box {
  /** frame inicial e final (inclusive, 1-based a partir do início do golpe) */
  start: number;
  end: number;
  /** Grupo de acerto: cada grupo acerta no máximo uma vez por golpe. */
  group?: number;
}

export interface WorldBox { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }

export type ProjectileBehavior = 'linear' | 'arc' | 'pillar' | 'turret' | 'beam' | 'orbit' | 'ground' | 'rain';

export interface ProjectileDef {
  behavior: ProjectileBehavior;
  /** velocidade horizontal em m/frame */
  speed: number;
  vy?: number;
  gravity?: number;
  life: number;
  w: number; h: number; d: number;
  /** deslocamento de spawn em relação ao lutador */
  ox: number; oy: number; oz?: number;
  damage: number;
  chip?: number;
  hitstun: number;
  blockstun: number;
  hitstop?: number;
  knockback: number;
  launch?: number;
  knockdown?: boolean;
  hits?: number;
  hitInterval?: number;
  level?: AttackLevel;
  /** atraso antes da hitbox ficar ativa (pilares: aviso visual) */
  delay?: number;
  /** quantidade de projéteis (leque em profundidade ou chuva) */
  count?: number;
  spreadZ?: number;
  /** turret: intervalo de disparo e projétil filho */
  fireInterval?: number;
  child?: ProjectileDef;
  /** absorve projéteis inimigos */
  absorbs?: boolean;
  /** escala visual */
  scale?: number;
  vfx?: string;
}

export interface MotionKey { frame: number; vx?: number; vy?: number; vz?: number; /** mantém velocidade até este frame */ until?: number }

export interface CinematicDef {
  /** número de golpes da sequência cinematográfica */
  hits: number;
  interval: number;
  damagePerHit: number;
  finalDamage: number;
  finalLaunch: number;
  /** duração total da sequência após conectar */
  duration: number;
  style: 'rush' | 'slash' | 'slam' | 'barrage';
}

export interface MoveDef {
  id: string;
  name: string;
  type: MoveType;
  description?: string;
  startup: number;
  active: number;
  recovery: number;
  damage: number;
  chip?: number;
  hitstun: number;
  blockstun: number;
  hitstop?: number;
  knockback: number;
  launch?: number;
  knockdown?: boolean;
  level: AttackLevel;
  hitboxes: HitboxDef[];
  cancel?: CancelKind[];
  /** Próximo golpe da corrente (ex.: L1 -> L2 -> L3) */
  chainNext?: string;
  motion?: MotionKey[];
  teleport?: { frame: number; behind: boolean; distance: number };
  projectile?: ProjectileDef & { frame: number };
  energyCost?: number;
  energyGain?: number;
  cooldown?: number;
  invuln?: [number, number];
  armor?: [number, number];
  airOnly?: boolean;
  airOk?: boolean;
  /** o golpe acompanha a profundidade do adversário (anti-esquiva) */
  tracking?: boolean;
  counterStance?: { start: number; end: number; followUp: string };
  buff?: { frame: number; kind: 'shield' | 'haste' | 'power'; duration: number; amount: number };
  cinematic?: CinematicDef;
  /** custo de juggle (padrão 1) */
  juggle?: number;
  /** atraso no pouso se o golpe aéreo terminar no chão */
  landingLag?: number;
  element: Element;
  /** chave de animação usada pelo cliente */
  anim: string;
  vfx?: string;
  sfx?: string;
  /** pode ser interrompido ao ser atingido (falso apenas com armadura/invulnerabilidade) */
  interruptible: boolean;
  /** usado pelo interpretador de entradas */
  slot?: 'L1' | 'L2' | 'L3' | 'H' | 'CL' | 'CH' | 'AL' | 'AH' | 'S1' | 'S2' | 'S3' | 'ULT' | 'THROW' | 'FOLLOWUP'
    | 'FL' | 'BH' | 'FH' | 'CHG' | 'AT' | 'GC' | 'AWK';
  /** alcance do agarrão (golpes do tipo throw) */
  throwRange?: number;
  /** agarrão que não pode ser escapado (agarrões especiais) */
  noTech?: boolean;
  /** pode ser carregado segurando o botão (vira o golpe CHG ao soltar) */
  chargeable?: boolean;
  /** multiplicador de dano na barra de guarda (quebra de defesa) */
  guardDamage?: number;
}

export interface ClassStats {
  hp: number;
  walk: number;
  run: number;
  jumpV: number;
  jumpVX: number;
  dmgMul: number;
  defMul: number;
  energyGain: number;
  guardMax: number;
  startupMod: number;
  dodgeInvuln: number;
  /** saltos extras no ar (salto duplo) */
  airJumps: number;
  /** dashes aéreos por salto */
  airDashes: number;
  passiveEnergy: number;
}

/** Atributos exibidos ao jogador (1–10) */
export interface DisplayAttributes {
  forca: number;
  velocidade: number;
  defesa: number;
  alcance: number;
  tecnica: number;
}

/** Definição completa usada pela simulação. Construída a partir de um personagem do elenco ou criado. */
export interface FighterDef {
  key: string;
  name: string;
  classId: ClassId;
  style: string;
  element: Element;
  stats: ClassStats;
  moves: Record<string, MoveDef>;
  /** mapeamento de slot -> id do golpe */
  slots: Partial<Record<NonNullable<MoveDef['slot']>, string>>;
  hurtScale: number;
}

export type FighterStateName =
  | 'intro' | 'idle' | 'walk' | 'run' | 'jump' | 'crouch'
  | 'attack' | 'special' | 'ultimate' | 'throw' | 'thrown'
  | 'block' | 'dodge' | 'hitstun' | 'stunned' | 'knockback'
  | 'knockdown' | 'getup' | 'victory' | 'defeat';

export interface FighterStats {
  damageDealt: number;
  hitsLanded: number;
  maxCombo: number;
  blocks: number;
  parries: number;
  specials: number;
  ultimates: number;
  counterHits: number;
}

export interface FighterState {
  idx: 0 | 1;
  key: string;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  facing: 1 | -1;
  hp: number;
  maxHp: number;
  energy: number;
  guard: number;
  state: FighterStateName;
  stateFrame: number;
  moveId: string | null;
  moveFrame: number;
  moveHit: boolean;
  moveBlocked: boolean;
  hitGroups: number;
  /** frames restantes de hitstun/blockstun/knockdown/etc. */
  stun: number;
  crouching: boolean;
  grounded: boolean;
  juggle: number;
  invuln: number;
  armorHits: number;
  comboTaken: number;
  comboDamageTaken: number;
  comboDealt: number;
  cooldowns: [number, number, number];
  prevInput: number;
  buffer: number[];
  lastForwardTap: number;
  lastBackTap: number;
  lastBlockPress: number;
  dodgeCooldown: number;
  landLag: number;
  shieldHp: number;
  shieldTime: number;
  hasteTime: number;
  powerTime: number;
  counterHitFlash: number;
  ko: boolean;
  wins: number;
  stats: FighterStats;
  /** id do lutador que segura este (arremesso/cinemática) */
  heldBy: number;
  /** direção da esquiva para animação: -1 dentro, 1 fora, 0 para trás */
  dodgeDir: number;
  /** sem ações aéreas até tocar o chão (após especiais aéreos) */
  helpless: boolean;
  /** saltos e dashes aéreos usados no salto atual */
  airJumpsUsed: number;
  airDashUsed: number;
  /** frames em que o botão pesado está sendo segurado (carregamento) */
  chargeFrames: number;
  /** frames restantes de despertar (transformação temporária) */
  awakened: number;
  awakenUsed: boolean;
  /** frame em que o jogador apertou esquiva/defesa por último (rolamento de recuperação) */
  lastTechPress: number;
  /** câmera lenta aplicada a este lutador (esquiva perfeita do oponente) */
  slowTime: number;
  /** direção do arremesso: 1 para frente, -1 para trás */
  throwDir: number;
  /** já recompensou a esquiva perfeita do golpe atual */
  perfectDodgeKey: number;
  /** guarda aérea ativa */
  airGuard: boolean;
  /** derrubada pendente ao tocar o chão */
  knockdownPending: boolean;
}

export interface ProjectileState {
  id: number;
  owner: 0 | 1;
  moveId: string;
  /** caminho para o def: 'p' = projectile do golpe, 'c' = filho do turret */
  kind: 'p' | 'c';
  behavior: ProjectileDef['behavior'];
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  facing: 1 | -1;
  age: number;
  life: number;
  hitsLeft: number;
  hitCooldown: number;
  element: Element;
  dead: boolean;
}

export type MatchPhase = 'intro' | 'fight' | 'roundEnd' | 'matchEnd';

export interface MatchConfig {
  roundSeconds: number;
  roundsToWin: number;
  arenaId: string;
  /** desativa o timer (treino) */
  infiniteTime?: boolean;
}

export interface CinematicState {
  owner: 0 | 1;
  target: 0 | 1;
  moveId: string;
  frame: number;
  duration: number;
  hitsDone: number;
}

export interface SimState {
  frame: number;
  phase: MatchPhase;
  phaseFrame: number;
  round: number;
  timer: number;
  hitstop: number;
  superFreeze: number;
  superOwner: number;
  cinematic: CinematicState | null;
  fighters: [FighterState, FighterState];
  projectiles: ProjectileState[];
  nextProjectileId: number;
  rng: number;
  /** -1 = em andamento, 0/1 = vencedor, 2 = empate */
  winner: number;
  roundWinners: number[];
  roundWinReason: 'ko' | 'time' | 'perfect' | 'draw' | null;
  config: MatchConfig;
  over: boolean;
}

export type SimEvent =
  | { t: 'hit'; f: number; attacker: number; x: number; y: number; z: number; damage: number; heavy: boolean; counter: boolean; element: Element; combo: number; ultimate?: boolean; projectile?: boolean; launch?: boolean }
  | { t: 'block'; f: number; defender: number; x: number; y: number; z: number; guardBreak: boolean; element: Element }
  | { t: 'parry'; f: number; defender: number; x: number; y: number; z: number }
  | { t: 'armor'; f: number; defender: number; x: number; y: number; z: number }
  | { t: 'whiff'; f: number; fighter: number; moveId: string }
  | { t: 'move'; f: number; fighter: number; moveId: string; moveType: MoveType; element: Element }
  | { t: 'projectile'; f: number; owner: number; id: number; element: Element; behavior: string }
  | { t: 'projectileEnd'; f: number; id: number; x: number; y: number; z: number; element: Element }
  | { t: 'clash'; f: number; x: number; y: number; z: number }
  | { t: 'jump'; f: number; fighter: number }
  | { t: 'land'; f: number; fighter: number; hard: boolean }
  | { t: 'dodge'; f: number; fighter: number; dir: number }
  | { t: 'teleport'; f: number; fighter: number; fromX: number; toX: number }
  | { t: 'buff'; f: number; fighter: number; kind: string }
  | { t: 'counterStance'; f: number; fighter: number }
  | { t: 'throw'; f: number; attacker: number }
  | { t: 'throwTech'; f: number; x: number; y: number }
  | { t: 'ultimateStart'; f: number; fighter: number; moveId: string }
  | { t: 'cinematicStart'; f: number; owner: number; target: number; moveId: string; style: string }
  | { t: 'cinematicEnd'; f: number; owner: number }
  | { t: 'ko'; f: number; loser: number; winner: number; perfect: boolean }
  | { t: 'timeOver'; f: number }
  | { t: 'roundStart'; f: number; round: number }
  | { t: 'fight'; f: number; round: number }
  | { t: 'roundEnd'; f: number; winner: number; reason: string }
  | { t: 'matchEnd'; f: number; winner: number }
  | { t: 'guardBreak'; f: number; defender: number }
  | { t: 'perfectDodge'; f: number; fighter: number; x: number; y: number; z: number }
  | { t: 'tech'; f: number; fighter: number }
  | { t: 'guardCancel'; f: number; fighter: number }
  | { t: 'awaken'; f: number; fighter: number }
  | { t: 'airJump'; f: number; fighter: number }
  | { t: 'dash'; f: number; fighter: number; dir: number }
  | { t: 'charge'; f: number; fighter: number; level: number };

/** Configuração de luta para um lutador (elenco ou personagem criado). */
export type FighterLoadout =
  | { kind: 'roster'; id: string; skin?: number }
  | { kind: 'custom'; character: CustomCharacter };

export interface CustomCharacter {
  id?: string;
  name: string;
  classId: ClassId;
  style: string;
  element: Element;
  abilities: [string, string, string];
  ultimate: string;
  appearance: AppearanceConfig;
}

export type Difficulty = 'muito_facil' | 'facil' | 'normal' | 'dificil' | 'extremo' | 'especialista';
