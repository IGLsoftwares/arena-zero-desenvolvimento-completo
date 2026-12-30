/**
 * Configuração visual de um personagem. É puramente cosmética (não altera a jogabilidade),
 * o que permite validar e transmitir livremente no multiplayer.
 */
export const HAIR_STYLES = [
  { id: 'espetado', label: 'Espetado' },
  { id: 'longo', label: 'Longo' },
  { id: 'rabo', label: 'Rabo de cavalo' },
  { id: 'curto', label: 'Curto' },
  { id: 'chanel', label: 'Chanel' },
  { id: 'moicano', label: 'Moicano' },
  { id: 'marias', label: 'Maria-chiquinha' },
  { id: 'franja', label: 'Franja lateral' },
  { id: 'coque', label: 'Coque samurai' },
  { id: 'cacheado', label: 'Cacheado' },
  { id: 'crespo', label: 'Crespo volumoso' },
  { id: 'raspado', label: 'Raspado' },
  { id: 'careca', label: 'Careca' },
] as const;

export const EYE_STYLES = [
  { id: 'determinado', label: 'Determinado' },
  { id: 'gentil', label: 'Gentil' },
  { id: 'felino', label: 'Felino' },
  { id: 'sereno', label: 'Sereno' },
  { id: 'intenso', label: 'Intenso' },
] as const;

export const BROW_STYLES = [
  { id: 'retas', label: 'Retas' },
  { id: 'arqueadas', label: 'Arqueadas' },
  { id: 'grossas', label: 'Grossas' },
  { id: 'finas', label: 'Finas' },
] as const;

export const OUTFITS = [
  { id: 'gi', label: 'Gi de combate' },
  { id: 'casaco', label: 'Casaco longo' },
  { id: 'armadura', label: 'Armadura' },
  { id: 'manto', label: 'Manto arcano' },
  { id: 'traje', label: 'Traje furtivo' },
  { id: 'quimono', label: 'Quimono' },
  { id: 'jaqueta', label: 'Jaqueta urbana' },
  { id: 'regata', label: 'Regata esportiva' },
  { id: 'moletom', label: 'Moletom com capuz' },
  { id: 'rashguard', label: 'Rash guard (MMA)' },
] as const;

export const ACCESSORIES = [
  { id: 'cachecol', label: 'Cachecol' },
  { id: 'mascara', label: 'Máscara' },
  { id: 'faixa', label: 'Faixa na testa' },
  { id: 'ombreiras', label: 'Ombreiras' },
  { id: 'capa', label: 'Capa' },
  { id: 'brincos', label: 'Brincos' },
  { id: 'chifres', label: 'Chifres' },
  { id: 'aureola', label: 'Auréola' },
  { id: 'visor', label: 'Visor' },
  { id: 'orbes', label: 'Orbes flutuantes' },
  { id: 'bone', label: 'Boné' },
  { id: 'oculos', label: 'Óculos escuros' },
  { id: 'colar', label: 'Colar' },
  { id: 'pulseiras', label: 'Pulseiras' },
  { id: 'capacete', label: 'Capacete de treino' },
] as const;

/** Acessórios que ocupam o mesmo lugar (não combinam entre si). */
export const ACCESSORY_CONFLICTS: Record<string, string[]> = {
  capacete: ['bone', 'chifres', 'aureola', 'faixa', 'visor', 'mascara'],
  bone: ['capacete', 'chifres', 'aureola', 'faixa'],
  chifres: ['bone', 'capacete'],
  visor: ['oculos', 'capacete'],
  oculos: ['visor'],
};

export const FACE_SHAPES = [
  { id: 'oval', label: 'Oval' },
  { id: 'redondo', label: 'Redondo' },
  { id: 'quadrado', label: 'Quadrado' },
  { id: 'fino', label: 'Fino' },
] as const;

export const FACIAL_HAIR = [
  { id: 'nenhum', label: 'Nenhum' },
  { id: 'barba', label: 'Barba cheia' },
  { id: 'barba_curta', label: 'Barba curta' },
  { id: 'cavanhaque', label: 'Cavanhaque' },
  { id: 'bigode', label: 'Bigode' },
] as const;

export const GLOVES = [
  { id: 'nenhuma', label: 'Mãos livres' },
  { id: 'faixas', label: 'Faixas de mão' },
  { id: 'mma', label: 'Luvas de MMA' },
  { id: 'boxe', label: 'Luvas de boxe' },
] as const;

export const SHOES = [
  { id: 'padrao', label: 'Da roupa' },
  { id: 'tenis', label: 'Tênis' },
  { id: 'botas', label: 'Botas' },
  { id: 'descalco', label: 'Descalço' },
] as const;

export const BOTTOMS = [
  { id: 'padrao', label: 'Da roupa' },
  { id: 'shorts', label: 'Shorts de luta' },
  { id: 'calca', label: 'Calça esportiva' },
] as const;

export const WEAPONS = [
  { id: 'auto', label: 'Padrão da classe' },
  { id: 'manoplas', label: 'Manoplas' },
  { id: 'katana', label: 'Katana' },
  { id: 'montante', label: 'Montante' },
  { id: 'cajado', label: 'Cajado' },
  { id: 'tomo', label: 'Tomo' },
  { id: 'adagas', label: 'Adagas gêmeas' },
  { id: 'escudo', label: 'Escudo e maça' },
  { id: 'lanterna', label: 'Lanterna espiritual' },
  { id: 'nenhuma', label: 'Nenhuma' },
] as const;

export const MARKINGS = [
  { id: 'nenhuma', label: 'Nenhuma' },
  { id: 'cicatriz', label: 'Cicatriz' },
  { id: 'tatuagem', label: 'Tatuagem rúnica' },
  { id: 'pintura', label: 'Pintura de guerra' },
] as const;

export const BODY_TYPES = [
  { id: 'masc', label: 'Masculino' },
  { id: 'fem', label: 'Feminino' },
  { id: 'neutro', label: 'Andrógino' },
] as const;

export type HairStyle = (typeof HAIR_STYLES)[number]['id'];
export type EyeStyle = (typeof EYE_STYLES)[number]['id'];
export type BrowStyle = (typeof BROW_STYLES)[number]['id'];
export type Outfit = (typeof OUTFITS)[number]['id'];
export type Accessory = (typeof ACCESSORIES)[number]['id'];
export type WeaponId = (typeof WEAPONS)[number]['id'];
export type Marking = (typeof MARKINGS)[number]['id'];
export type BodyType = (typeof BODY_TYPES)[number]['id'];
export type FaceShape = (typeof FACE_SHAPES)[number]['id'];
export type FacialHair = (typeof FACIAL_HAIR)[number]['id'];
export type GloveId = (typeof GLOVES)[number]['id'];
export type ShoeId = (typeof SHOES)[number]['id'];
export type BottomId = (typeof BOTTOMS)[number]['id'];

export interface AppearanceConfig {
  body: BodyType;
  height: number;
  build: number;
  headSize: number;
  skin: string;
  hairStyle: HairStyle;
  hairColor: string;
  hairTip: string;
  eyeStyle: EyeStyle;
  eyeColor: string;
  eyeGlow: boolean;
  brows: BrowStyle;
  outfit: Outfit;
  primary: string;
  secondary: string;
  accent: string;
  accessories: Accessory[];
  weapon: WeaponId;
  auraColor: string;
  auraIntensity: number;
  marking: Marking;
  /** Campos da reformulação visual (opcionais: personagens salvos antes continuam válidos). */
  faceShape?: FaceShape;
  facialHair?: FacialHair;
  gloves?: GloveId;
  shoes?: ShoeId;
  bottoms?: BottomId;
  /** Cor independente da calça/shorts (padrão: a secundária). */
  bottomColor?: string;
}

export const SKIN_TONES = ['#ffe3d1', '#f6cfb4', '#e8b48f', '#c98d66', '#9c6644', '#6e4630', '#4a2f22', '#d9e4f0'];

export const DEFAULT_APPEARANCE: AppearanceConfig = {
  body: 'masc',
  height: 1,
  build: 0.5,
  headSize: 1,
  skin: '#f6cfb4',
  hairStyle: 'espetado',
  hairColor: '#1b1b2a',
  hairTip: '#ff3355',
  eyeStyle: 'determinado',
  eyeColor: '#ff3355',
  eyeGlow: false,
  brows: 'retas',
  outfit: 'gi',
  primary: '#1d1f2b',
  secondary: '#e9e4da',
  accent: '#ff2e4d',
  accessories: ['faixa'],
  weapon: 'auto',
  auraColor: '#ff2e4d',
  auraIntensity: 0.6,
  marking: 'nenhuma',
  faceShape: 'oval',
  facialHair: 'nenhum',
  gloves: 'nenhuma',
  shoes: 'padrao',
  bottoms: 'padrao',
};

const HEX = /^#[0-9a-fA-F]{6}$/;
const pick = <T extends string>(v: unknown, list: readonly { id: T }[], fb: T): T =>
  typeof v === 'string' && list.some((o) => o.id === v) ? (v as T) : fb;
const hex = (v: unknown, fb: string) => (typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : fb);
const num = (v: unknown, lo: number, hi: number, fb: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fb;

/** Normaliza qualquer entrada externa em uma aparência válida (usado no cliente e no servidor). */
export function sanitizeAppearance(input: unknown): AppearanceConfig {
  const a = (typeof input === 'object' && input) ? (input as Record<string, unknown>) : {};
  const d = DEFAULT_APPEARANCE;
  const acc = Array.isArray(a.accessories) ? a.accessories : [];
  const accessories = [...new Set(acc.filter((x): x is Accessory =>
    typeof x === 'string' && ACCESSORIES.some((o) => o.id === x)))].slice(0, 4);
  return {
    body: pick(a.body, BODY_TYPES, d.body),
    height: num(a.height, 0.88, 1.12, d.height),
    build: num(a.build, 0, 1, d.build),
    headSize: num(a.headSize, 0.9, 1.15, d.headSize),
    skin: hex(a.skin, d.skin),
    hairStyle: pick(a.hairStyle, HAIR_STYLES, d.hairStyle),
    hairColor: hex(a.hairColor, d.hairColor),
    hairTip: hex(a.hairTip, d.hairTip),
    eyeStyle: pick(a.eyeStyle, EYE_STYLES, d.eyeStyle),
    eyeColor: hex(a.eyeColor, d.eyeColor),
    eyeGlow: a.eyeGlow === true,
    brows: pick(a.brows, BROW_STYLES, d.brows),
    outfit: pick(a.outfit, OUTFITS, d.outfit),
    primary: hex(a.primary, d.primary),
    secondary: hex(a.secondary, d.secondary),
    accent: hex(a.accent, d.accent),
    accessories,
    weapon: pick(a.weapon, WEAPONS, d.weapon),
    auraColor: hex(a.auraColor, d.auraColor),
    auraIntensity: num(a.auraIntensity, 0, 1, d.auraIntensity),
    marking: pick(a.marking, MARKINGS, d.marking),
    faceShape: pick(a.faceShape, FACE_SHAPES, 'oval'),
    facialHair: pick(a.facialHair, FACIAL_HAIR, 'nenhum'),
    gloves: pick(a.gloves, GLOVES, 'nenhuma'),
    shoes: pick(a.shoes, SHOES, 'padrao'),
    bottoms: pick(a.bottoms, BOTTOMS, 'padrao'),
    ...(typeof a.bottomColor === 'string' && HEX.test(a.bottomColor) ? { bottomColor: a.bottomColor.toLowerCase() } : {}),
  };
}

/** Nome exibível: 2–16 caracteres, letras (com acento), números, espaço, hífen. */
export function sanitizeName(v: unknown, fb = 'Lutador'): string {
  if (typeof v !== 'string') return fb;
  const s = v.normalize('NFC').replace(/[^\p{L}\p{N} \-_.]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16);
  return s.length >= 2 ? s : fb;
}
