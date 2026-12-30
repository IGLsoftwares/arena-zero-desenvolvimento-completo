import { pillar, projectile, teleportEscape, ultBeam } from '../abilities';
import type { RosterCharacter } from './types';

export const NULLIS: RosterCharacter = {
  id: 'nullis',
  name: 'Nullis',
  title: 'O Primeiro Vazio',
  classId: 'mago',
  style: 'runico',
  element: 'void',
  color: '#8a5cff',
  age: 'Anterior ao tempo',
  origin: 'O centro da Arena Zero',
  bio: 'A arena não foi construída — ela foi convocada. Nullis é a consciência que existe no ponto zero, alimentando-se de cada luta. Assume a forma do campeão que mais teme.',
  personality: 'Solene, curioso, cruel sem malícia. Fala como se já soubesse o final.',
  quote: 'Toda luta termina aqui. Toda história começa aqui.',
  victoryQuotes: ['Retorne ao zero.', 'Sua chama foi deliciosa.', 'Mais uma. Sempre mais uma.'],
  attributes: { forca: 8, velocidade: 6, defesa: 7, alcance: 9, tecnica: 10 },
  appearance: {
    body: 'neutro', height: 1.08, build: 0.5, headSize: 0.96, skin: '#d9e4f0',
    hairStyle: 'longo', hairColor: '#f4f4ff', hairTip: '#8a5cff',
    eyeStyle: 'intenso', eyeColor: '#c4a8ff', eyeGlow: true, brows: 'retas',
    outfit: 'casaco', primary: '#0b0a14', secondary: '#e9e6ff', accent: '#8a5cff',
    accessories: ['chifres', 'orbes', 'capa'], weapon: 'tomo', auraColor: '#8a5cff', auraIntensity: 1, marking: 'tatuagem', faceShape: 'fino', shoes: 'botas',
  },
  specials: [
    projectile({ id: 'nullis_s1', name: 'Esfera Nula', element: 'void', damage: 92, speed: 0.11, size: 1.5, vfx: 'voidOrb', description: 'Uma esfera de nada que engole a luz.' }),
    pillar({ id: 'nullis_s2', name: 'Colapso', element: 'void', damage: 118, vfx: 'voidPillar', description: 'O chão desaba em um poço do vazio.' }),
    teleportEscape({ id: 'nullis_s3', name: 'Desvio', element: 'void', vfx: 'voidStep', description: 'Atravessa o espaço e reaparece atrás do alvo.' }),
  ],
  ultimate: ultBeam({ id: 'nullis_ult', name: 'Ponto Zero', element: 'void', hits: 14, perHit: 26, vfx: 'ultVoidBeam', description: 'O vazio primordial é liberado em um feixe.' }),
  intro: 'introVoid', victory: 'victoryVoid', defeat: 'defeatDissolve',
  homeArena: 'vazio',
  boss: true,
  unlock: { kind: 'arcadeClear' },
  ending: 'Nullis aprende a perder. E, ao perder, aprende a querer. Na próxima Arena Zero, há um novo inscrito: um lutador sem nome, de olhos violeta.',
};
