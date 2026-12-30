import { areaBurst, summonCharge, turret, ultRain } from '../abilities';
import type { RosterCharacter } from './types';

export const SUZU: RosterCharacter = {
  id: 'suzu',
  name: 'Suzu Amagiri',
  title: 'A Guardiã dos Mil Espíritos',
  classId: 'invocador',
  style: 'lanterna',
  element: 'spirit',
  color: '#3dffb0',
  age: '17 anos',
  origin: 'Santuário Amagiri, Floresta Lúmen',
  bio: 'Herdeira de uma família de sacerdotisas, Suzu conversa com espíritos desde criança. Seu melhor amigo é Kohaku, um lobo espiritual de âmbar e jade. Ela veio à arena para libertar os espíritos que estão sendo sugados pela Fenda.',
  personality: 'Alegre, distraída, corajosa quando importa. Pede desculpas aos adversários antes de bater.',
  quote: 'Desculpa! O Kohaku fica animado com gente nova.',
  victoryQuotes: ['Kohaku, você foi incrível!', 'Os espíritos mandam lembranças!', 'Machucou? Desculpa, de verdade!'],
  attributes: { forca: 6, velocidade: 5, defesa: 5, alcance: 8, tecnica: 9 },
  appearance: {
    body: 'fem', height: 0.92, build: 0.2, headSize: 1.08, skin: '#ffe3d1',
    hairStyle: 'marias', hairColor: '#f2f7f4', hairTip: '#3dffb0',
    eyeStyle: 'gentil', eyeColor: '#3dffb0', eyeGlow: true, brows: 'arqueadas',
    outfit: 'quimono', primary: '#f4f1ea', secondary: '#c2183a', accent: '#3dffb0',
    accessories: ['orbes', 'brincos'], weapon: 'lanterna', auraColor: '#3dffb0', auraIntensity: 0.85, marking: 'nenhuma', faceShape: 'redondo', shoes: 'descalco',
  },
  specials: [
    summonCharge({ id: 'suzu_s1', name: 'Kohaku, Avante!', element: 'spirit', damage: 33, vfx: 'spiritWolf', description: 'O lobo espiritual Kohaku corre e morde três vezes.' }),
    turret({ id: 'suzu_s2', name: 'Lanterna Vigia', element: 'spirit', damage: 38, vfx: 'lanternSpirit', description: 'Uma lanterna viva flutua e dispara chamas espirituais.' }),
    areaBurst({ id: 'suzu_s3', name: 'Selo de Jade', element: 'spirit', damage: 82, vfx: 'seal', anim: 'sealBurst', description: 'Um selo que repele quem estiver por perto.' }),
  ],
  ultimate: ultRain({ id: 'suzu_ult', name: 'Coro dos Mil Espíritos', element: 'spirit', hits: 9, perHit: 42, vfx: 'ultSpirits', description: 'Uma chuva de espíritos desce sobre o adversário.' }),
  intro: 'introSummon', victory: 'victoryCheer', defeat: 'defeatFall',
  homeArena: 'floresta',
  rival: 'bram',
  ending: 'Suzu abre a Fenda por um segundo, o suficiente para mil espíritos voltarem para casa. Kohaku ganha um irmão: um lobo de luz que ninguém consegue ver além dela.',
};
