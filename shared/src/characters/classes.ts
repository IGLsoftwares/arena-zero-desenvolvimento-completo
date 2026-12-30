import type { ClassId, ClassStats, DisplayAttributes } from '../types';
import type { WeaponId } from './appearance';

export interface StyleDef {
  id: string;
  label: string;
  description: string;
}

export interface ClassDef {
  id: ClassId;
  name: string;
  tagline: string;
  description: string;
  strengths: string[];
  weaknesses: string[];
  stats: ClassStats;
  attributes: DisplayAttributes;
  styles: StyleDef[];
  defaultWeapon: WeaponId;
  /** habilidades disponíveis no criador de personagens */
  abilityPool: string[];
  ultimatePool: string[];
  /** cor-tema da classe na interface */
  color: string;
}

const base: ClassStats = {
  hp: 1000, walk: 0.056, run: 0.12, jumpV: 0.19, jumpVX: 0.062,
  dmgMul: 1, defMul: 1, energyGain: 1, guardMax: 100, startupMod: 0,
  dodgeInvuln: 9, passiveEnergy: 0.012, airJumps: 0, airDashes: 1,
};

export const CLASSES: Record<ClassId, ClassDef> = {
  lutador: {
    id: 'lutador', name: 'Lutador', tagline: 'Combate corpo a corpo', color: '#ff4d2e',
    description: 'Mestre do combate desarmado. Golpes rápidos, combos longos e pressão constante a curta distância.',
    strengths: ['Combos longos', 'Golpes rápidos', 'Pressão a curta distância'],
    weaknesses: ['Alcance curto', 'Depende de aproximação'],
    stats: { ...base },
    attributes: { forca: 7, velocidade: 7, defesa: 6, alcance: 4, tecnica: 8 },
    styles: [
      { id: 'boxe', label: 'Punhos Rápidos', description: 'Socos velozes: inicialização mais curta, dano levemente menor.' },
      { id: 'chutes', label: 'Chutes Giratórios', description: 'Mais alcance e dano, golpes um pouco mais lentos.' },
      { id: 'agarrao', label: 'Luta Agarrada', description: 'Arremessos devastadores e golpe pesado com armadura.' },
    ],
    defaultWeapon: 'manoplas',
    abilityPool: ['onda_energia', 'golpe_ascendente', 'investida', 'explosao_area', 'contra_ataque', 'aceleracao', 'agarrao_especial', 'mergulho'],
    ultimatePool: ['ult_rajada', 'ult_impacto'],
  },
  espadachim: {
    id: 'espadachim', name: 'Espadachim', tagline: 'Ataques com armas', color: '#38e1ff',
    description: 'Lâminas de longo alcance e cortes precisos. Controla o espaço e pune erros com golpes letais.',
    strengths: ['Alcance superior', 'Dano alto por golpe', 'Contra-ataques'],
    weaknesses: ['Recuperação mais longa', 'Vulnerável de perto'],
    stats: { ...base, hp: 960, walk: 0.054, dmgMul: 1.05, startupMod: 1 },
    attributes: { forca: 8, velocidade: 6, defesa: 5, alcance: 8, tecnica: 7 },
    styles: [
      { id: 'iaido', label: 'Iaido', description: 'Saque relâmpago: golpes precisos e rápidos.' },
      { id: 'montante', label: 'Montante', description: 'Espada enorme: alcance e dano altos, golpes lentos.' },
      { id: 'duplo', label: 'Lâminas Duplas', description: 'Dois cortes por golpe, ótimo para combos.' },
    ],
    defaultWeapon: 'katana',
    abilityPool: ['corte_onda', 'passo_relampago', 'contra_ataque', 'rajada_cortes', 'corte_ascendente', 'fortalecer'],
    ultimatePool: ['ult_corte', 'ult_rajada'],
  },
  mago: {
    id: 'mago', name: 'Mago', tagline: 'Magia à distância', color: '#ffd36b',
    description: 'Domina o campo com projéteis e magias de área. Frágil de perto, devastador à distância.',
    strengths: ['Projéteis poderosos', 'Controle de área', 'Ganho de energia'],
    weaknesses: ['Pouca vida', 'Corpo a corpo fraco', 'Lento'],
    stats: { ...base, hp: 900, walk: 0.05, run: 0.105, dmgMul: 1.0, energyGain: 1.3, passiveEnergy: 0.026 },
    attributes: { forca: 5, velocidade: 4, defesa: 4, alcance: 10, tecnica: 8 },
    styles: [
      { id: 'astral', label: 'Astral', description: 'Magia estelar equilibrada.' },
      { id: 'elemental', label: 'Elemental', description: 'Golpes de cajado com explosões elementais.' },
      { id: 'runico', label: 'Rúnico', description: 'Golpe pesado dispara uma runa de curto alcance.' },
    ],
    defaultWeapon: 'cajado',
    abilityPool: ['esfera_arcana', 'meteoro', 'pilar', 'orbes_protetores', 'teleporte', 'raio_arcano', 'explosao_area'],
    ultimatePool: ['ult_feixe', 'ult_chuva'],
  },
  assassino: {
    id: 'assassino', name: 'Assassino', tagline: 'Velocidade e golpes rápidos', color: '#ff2b6a',
    description: 'O mais veloz da arena. Teleportes, esquivas longas e ataques que confundem a defesa.',
    strengths: ['Velocidade máxima', 'Mobilidade', 'Esquivas longas'],
    weaknesses: ['Pouca vida', 'Dano por golpe baixo'],
    stats: { ...base, hp: 880, walk: 0.07, run: 0.15, jumpV: 0.2, jumpVX: 0.075, dmgMul: 0.92, startupMod: -1, dodgeInvuln: 13, airJumps: 1 },
    attributes: { forca: 5, velocidade: 10, defesa: 4, alcance: 5, tecnica: 9 },
    styles: [
      { id: 'laminas', label: 'Lâminas Gêmeas', description: 'Cortes rápidos em sequência.' },
      { id: 'sombras', label: 'Sombras', description: 'Golpes com alcance ampliado pelas sombras.' },
      { id: 'acrobata', label: 'Acrobata', description: 'Ataques aéreos superiores.' },
    ],
    defaultWeapon: 'adagas',
    abilityPool: ['kunai', 'passo_fantasma', 'mergulho', 'investida', 'aceleracao', 'contra_ataque'],
    ultimatePool: ['ult_rajada', 'ult_corte'],
  },
  guardiao: {
    id: 'guardiao', name: 'Guardião', tagline: 'Resistência e defesa', color: '#ffaa33',
    description: 'Uma fortaleza viva. Armadura nos golpes, muita vida e uma guarda difícil de quebrar.',
    strengths: ['Muita vida', 'Armadura', 'Guarda resistente'],
    weaknesses: ['Lento', 'Pulo baixo', 'Previsível'],
    stats: { ...base, hp: 1020, walk: 0.042, run: 0.095, jumpV: 0.175, jumpVX: 0.05, defMul: 0.97, guardMax: 130, startupMod: 1, dodgeInvuln: 7, airDashes: 0 },
    attributes: { forca: 9, velocidade: 3, defesa: 10, alcance: 6, tecnica: 5 },
    styles: [
      { id: 'bastiao', label: 'Bastião', description: 'Escudo e maça equilibrados.' },
      { id: 'martelo', label: 'Martelo', description: 'Golpes esmagadores e lentos.' },
      { id: 'muralha', label: 'Muralha', description: 'Armadura em mais golpes, menos dano.' },
    ],
    defaultWeapon: 'escudo',
    abilityPool: ['tremor', 'muralha', 'carga_blindada', 'explosao_area', 'contra_ataque', 'pilar', 'agarrao_especial'],
    ultimatePool: ['ult_impacto', 'ult_chuva'],
  },
  invocador: {
    id: 'invocador', name: 'Invocador', tagline: 'Habilidades de invocação', color: '#3dffb0',
    description: 'Luta ao lado de espíritos aliados. Cria pressão de dois lados e controla o ritmo da luta.',
    strengths: ['Pressão com invocações', 'Controle de espaço', 'Versatilidade'],
    weaknesses: ['Golpes normais lentos', 'Depende de energia'],
    stats: { ...base, hp: 950, walk: 0.052, energyGain: 1.2, passiveEnergy: 0.022, startupMod: 1 },
    attributes: { forca: 6, velocidade: 5, defesa: 5, alcance: 8, tecnica: 9 },
    styles: [
      { id: 'espiritos', label: 'Espíritos', description: 'Espíritos ágeis e equilibrados.' },
      { id: 'lanterna', label: 'Lanterna', description: 'Golpes de lanterna com chamas espirituais.' },
      { id: 'pacto', label: 'Pacto', description: 'Golpes mais fortes, porém mais lentos.' },
    ],
    defaultWeapon: 'lanterna',
    abilityPool: ['espirito_lobo', 'lanterna_vigia', 'selo_espiritual', 'orbes_protetores', 'pilar', 'meteoro'],
    ultimatePool: ['ult_chuva', 'ult_feixe'],
  },
};

export const CLASS_LIST = Object.values(CLASSES);
