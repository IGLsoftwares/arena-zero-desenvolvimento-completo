/** Metadados das arenas (a parte visual fica em client/src/game/arenas). */
export interface ArenaInfo {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  /** tema musical procedural */
  music: string;
  ambience: 'rain' | 'wind' | 'forest' | 'sand' | 'hum' | 'void';
  color: string;
}

export const ARENAS: ArenaInfo[] = [
  { id: 'neo-kyoto', name: 'Neo-Kyoto', subtitle: 'Cidade futurista', description: 'Um heliponto molhado entre arranha-céus de neon, sob chuva constante.', music: 'neon', ambience: 'rain', color: '#ff2e7a' },
  { id: 'templo', name: 'Templo do Sol Partido', subtitle: 'Templo antigo', description: 'Pátio de pedra ao pôr do sol, com raios de luz entre colunas milenares.', music: 'temple', ambience: 'wind', color: '#ffb347' },
  { id: 'floresta', name: 'Floresta Lúmen', subtitle: 'Floresta mística', description: 'Clareira de árvores colossais, cogumelos luminosos e vaga-lumes.', music: 'forest', ambience: 'forest', color: '#3dffb0' },
  { id: 'ruinas', name: 'Ruínas de Aethra', subtitle: 'Civilização perdida', description: 'Restos de uma civilização astral, com cristais e rochas flutuantes.', music: 'ruins', ambience: 'sand', color: '#ffd36b' },
  { id: 'nucleo', name: 'Núcleo Hexa', subtitle: 'Arena tecnológica', description: 'Arena de exibição com piso hexagonal, holofotes e plateia holográfica.', music: 'tech', ambience: 'hum', color: '#38e1ff' },
  { id: 'vazio', name: 'Fenda do Vazio', subtitle: 'Dimensão sobrenatural', description: 'Ilhas flutuantes à beira de um buraco negro que devora as estrelas.', music: 'void', ambience: 'void', color: '#8a5cff' },
];

export const ARENA_BY_ID: Record<string, ArenaInfo> = Object.fromEntries(ARENAS.map((a) => [a.id, a]));
