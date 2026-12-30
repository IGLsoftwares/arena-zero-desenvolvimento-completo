import { meteorArc, orbitShield, pillar, ultBeam } from '../abilities';
import type { RosterCharacter } from './types';

export const LYRA: RosterCharacter = {
  id: 'lyra',
  name: 'Lyra Solvane',
  title: 'A Cartógrafa Estelar',
  classId: 'mago',
  style: 'astral',
  element: 'arcane',
  color: '#ffd36b',
  age: '24 anos',
  origin: 'Observatório de Aethra',
  bio: 'Astrônoma da Academia de Aethra, Lyra aprendeu a ler constelações como quem lê equações — e a puxá-las para a terra. Entrou na Arena Zero porque as estrelas mudaram de lugar, e alguém aqui sabe por quê.',
  personality: 'Curiosa, sarcástica, perfeccionista. Analisa os adversários em voz alta.',
  quote: 'Calculei a sua queda. Foram exatamente três segundos.',
  victoryQuotes: ['Os números nunca mentem.', 'Anote isso: gravidade sempre vence.', 'Você brilhou. Por pouco tempo.'],
  attributes: { forca: 5, velocidade: 4, defesa: 4, alcance: 10, tecnica: 9 },
  appearance: {
    body: 'fem', height: 0.96, build: 0.25, headSize: 1.04, skin: '#f6cfb4',
    hairStyle: 'longo', hairColor: '#1d2a6b', hairTip: '#ffd36b',
    eyeStyle: 'gentil', eyeColor: '#ffd36b', eyeGlow: true, brows: 'arqueadas',
    outfit: 'manto', primary: '#17224d', secondary: '#f3e7c8', accent: '#ffd36b',
    accessories: ['aureola', 'orbes', 'colar'], weapon: 'cajado', auraColor: '#ffd36b', auraIntensity: 0.9, marking: 'tatuagem', faceShape: 'oval',
  },
  specials: [
    meteorArc({ id: 'lyra_s1', name: 'Estrela Cadente', element: 'arcane', damage: 96, vfx: 'starfall', description: 'Uma estrela em arco que deve ser defendida em pé.' }),
    pillar({ id: 'lyra_s2', name: 'Pilar Astral', element: 'arcane', damage: 112, vfx: 'astralPillar', description: 'Uma coluna de luz irrompe sob o adversário.' }),
    orbitShield({ id: 'lyra_s3', name: 'Égide Estelar', element: 'light', damage: 38, vfx: 'starOrbs', description: 'Três estrelas orbitam Lyra e absorvem projéteis.' }),
  ],
  ultimate: ultBeam({ id: 'lyra_ult', name: 'Supernova Arcana', element: 'arcane', hits: 13, perHit: 27, vfx: 'ultStarBeam', description: 'Um feixe de luz estelar que atravessa a arena.' }),
  intro: 'introCast', victory: 'victoryCast', defeat: 'defeatFall',
  homeArena: 'ruinas',
  rival: 'nullis',
  ending: 'O mapa estelar de Lyra agora tem uma nova constelação: a Arena. Ela a chama de "Zero", porque é onde todas as contas recomeçam.',
};
