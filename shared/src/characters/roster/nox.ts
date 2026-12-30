import { diveKick, kunaiSpread, teleportStrike, ultRush } from '../abilities';
import type { RosterCharacter } from './types';

export const NOX: RosterCharacter = {
  id: 'nox',
  name: 'Nox Varek',
  title: 'O Eco da Lua Nova',
  classId: 'assassino',
  style: 'laminas',
  element: 'shadow',
  color: '#ff2b5e',
  age: 'Desconhecida',
  origin: 'Fenda do Vazio',
  bio: 'Ninguém sabe o rosto por trás da máscara. Nox trabalha para quem paga, mas aceitou o convite da Arena Zero de graça — porque o contrato dele é com a própria arena.',
  personality: 'Frio, elegante, provocador. Fala pouco e sempre de forma enigmática.',
  quote: 'Você não me viu chegar. Também não vai me ver sair.',
  victoryQuotes: ['Rápido demais para você.', 'A sombra sempre chega primeiro.', 'Contrato cumprido.'],
  attributes: { forca: 5, velocidade: 10, defesa: 4, alcance: 5, tecnica: 9 },
  appearance: {
    body: 'masc', height: 1.02, build: 0.4, headSize: 0.98, skin: '#d9c2b0',
    hairStyle: 'franja', hairColor: '#0c0c12', hairTip: '#ff2b5e',
    eyeStyle: 'felino', eyeColor: '#ff2b5e', eyeGlow: true, brows: 'finas',
    outfit: 'traje', primary: '#101015', secondary: '#2b0f1c', accent: '#ff2b5e',
    accessories: ['mascara', 'cachecol', 'capa'], weapon: 'adagas', auraColor: '#ff2b5e', auraIntensity: 0.75, marking: 'nenhuma', faceShape: 'fino', gloves: 'mma', shoes: 'botas', bottoms: 'calca',
  },
  specials: [
    kunaiSpread({ id: 'nox_s1', name: 'Kunai Umbral', element: 'shadow', damage: 36, vfx: 'shadowKunai', description: 'Três lâminas de sombra em leque.' }),
    teleportStrike({ id: 'nox_s2', name: 'Passo Fantasma', element: 'shadow', damage: 90, vfx: 'shadowStep', description: 'Dissolve-se e reaparece atrás do alvo.' }),
    diveKick({ id: 'nox_s3', name: 'Mergulho Sombrio', element: 'shadow', damage: 92, vfx: 'shadowDive', description: 'Salto e mergulho que deve ser defendido em pé.' }),
  ],
  ultimate: ultRush({ id: 'nox_ult', name: 'Lua Nova Sangrenta', element: 'shadow', hits: 12, perHit: 17, finalDamage: 150, vfx: 'ultShadow', anim: 'ultRushBlades', description: 'Doze cortes vindos de todas as direções ao mesmo tempo.' }),
  intro: 'introShadow', victory: 'victoryBlades', defeat: 'defeatFall',
  homeArena: 'vazio',
  rival: 'tora',
  ending: 'O contrato de Nox era destruir a arena por dentro. Na última página, porém, havia outro nome: o dele. Pela primeira vez, Nox rasga um contrato.',
};
