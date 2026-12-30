import { dashStrike, projectile, risingStrike, ultRush } from '../abilities';
import type { RosterCharacter } from './types';

export const TORA: RosterCharacter = {
  id: 'tora',
  name: 'Tora Hayami',
  title: 'O Punho Rubro',
  classId: 'lutador',
  style: 'boxe',
  element: 'fire',
  color: '#ff5a1f',
  age: '19 anos',
  origin: 'Distrito Kōen, Neo-Kyoto',
  bio: 'Criado nas arenas clandestinas sob os viadutos de Neo-Kyoto, Tora descobriu que sua raiva podia virar chama. Luta para encontrar o homem que apagou o dojo de sua família do mapa — e para provar que um punho honesto vale mais que mil truques.',
  personality: 'Impulsivo, leal, barulhento. Ri no meio da luta e nunca recusa um desafio.',
  quote: 'Se você cair, eu te ajudo a levantar. Depois eu te derrubo de novo.',
  victoryQuotes: ['Isso foi só o aquecimento!', 'Levanta! Ainda tô com fogo sobrando!', 'Bom golpe. O meu foi melhor.'],
  attributes: { forca: 8, velocidade: 7, defesa: 6, alcance: 4, tecnica: 7 },
  appearance: {
    body: 'masc', height: 1.0, build: 0.72, headSize: 1.0, skin: '#e8b48f',
    hairStyle: 'espetado', hairColor: '#2a1210', hairTip: '#ff6a1f',
    eyeStyle: 'determinado', eyeColor: '#ff7a1a', eyeGlow: false, brows: 'grossas',
    outfit: 'regata', primary: '#b3201a', secondary: '#1c1a1f', accent: '#ffb347',
    accessories: ['faixa'], weapon: 'manoplas', auraColor: '#ff5a1f', auraIntensity: 0.8, marking: 'cicatriz', faceShape: 'quadrado', gloves: 'boxe', shoes: 'tenis', bottomColor: '#1c1a1f',
  },
  specials: [
    projectile({ id: 'tora_s1', name: 'Punho Meteoro', element: 'fire', damage: 84, speed: 0.17, vfx: 'fireball', anim: 'punchProjectile', description: 'Uma bola de fogo lançada com um soco.' }),
    risingStrike({ id: 'tora_s2', name: 'Ascensão Carmesim', element: 'fire', damage: 116, vfx: 'flameUppercut', description: 'Gancho ascendente invulnerável envolto em chamas.' }),
    dashStrike({ id: 'tora_s3', name: 'Investida Fênix', element: 'fire', hits: 3, damage: 126, vfx: 'phoenixDash', description: 'Avança com três socos flamejantes.' }),
  ],
  ultimate: ultRush({ id: 'tora_ult', name: 'Mil Sóis Ascendentes', element: 'fire', hits: 9, perHit: 21, finalDamage: 158, vfx: 'ultFire', description: 'Uma tempestade de socos que termina num pilar de fogo.' }),
  intro: 'introFist', victory: 'victoryFist', defeat: 'defeatKneel',
  homeArena: 'neo-kyoto',
  rival: 'yuzuki',
  ending: 'Com a Arena Zero conquistada, Tora reabre o velho dojo da família sob os viadutos. A primeira regra escrita na parede: "Ninguém luta sozinho aqui."',
};
