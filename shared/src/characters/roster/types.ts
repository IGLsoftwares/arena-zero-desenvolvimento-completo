import type { AppearanceConfig } from '../appearance';
import type { AbilityBuild } from '../abilities';
import type { ClassId, DisplayAttributes, Element } from '../../types';

/**
 * Formato de arquivo de um personagem do elenco. Para adicionar um novo personagem,
 * crie um arquivo nesta pasta exportando um RosterCharacter e registre-o em roster/index.ts.
 * Personagens licenciados futuros seguem o mesmo contrato (campo `license`).
 */
export interface RosterCharacter {
  id: string;
  name: string;
  title: string;
  classId: ClassId;
  style: string;
  element: Element;
  /** cor principal usada na interface e nos efeitos */
  color: string;
  age: string;
  origin: string;
  bio: string;
  personality: string;
  quote: string;
  victoryQuotes: string[];
  attributes: DisplayAttributes;
  appearance: AppearanceConfig;
  specials: [AbilityBuild, AbilityBuild, AbilityBuild];
  ultimate: AbilityBuild;
  /** animações de cena (chaves do sistema de animação do cliente) */
  intro: string;
  victory: string;
  defeat: string;
  /** arena-tema do personagem */
  homeArena: string;
  /** final do modo Arcade */
  ending: string;
  rival?: string;
  /** Personagens bloqueados aparecem após condição de desbloqueio */
  unlock?: { kind: 'arcadeClear' };
  boss?: boolean;
  /** Metadados de conteúdo licenciado (nenhum no momento). */
  license?: { franchise: string; holder: string; contract: string };
  /** Arquivo GLB opcional; quando presente, substitui o modelo procedural. */
  modelUrl?: string;
}
