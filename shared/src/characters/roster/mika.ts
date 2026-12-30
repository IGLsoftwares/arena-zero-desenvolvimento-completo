import { dashStrike, diveKick, groundWave, ultRush } from '../abilities';
import type { RosterCharacter } from './types';

export const MIKA: RosterCharacter = {
  id: 'mika',
  name: 'Mika Tempest',
  title: 'A Faísca Giratória',
  classId: 'lutador',
  style: 'chutes',
  element: 'lightning',
  color: '#8fb8ff',
  age: '20 anos',
  origin: 'Cúpula Volt, Neo-Kyoto',
  bio: 'Kickboxer prodígio das ligas subterrâneas de Neo-Kyoto, Mika canaliza eletricidade estática pelas pernas desde um acidente na usina onde a mãe trabalhava. É rápida, barulhenta e transmite as próprias lutas ao vivo.',
  personality: 'Hiperativa, competitiva, adora plateia. Narra os próprios golpes.',
  quote: 'Curte, compartilha e cai — nessa ordem!',
  victoryQuotes: ['Isso vai bombar no stream!', 'Rápida demais? Eu sei!', 'Recarregada e pronta pra próxima!'],
  attributes: { forca: 7, velocidade: 9, defesa: 5, alcance: 6, tecnica: 8 },
  appearance: {
    body: 'fem', height: 0.97, build: 0.45, headSize: 1.02, skin: '#f6cfb4',
    hairStyle: 'chanel', hairColor: '#1b2a5a', hairTip: '#8fb8ff',
    eyeStyle: 'intenso', eyeColor: '#8fb8ff', eyeGlow: true, brows: 'finas',
    outfit: 'regata', primary: '#141a2e', secondary: '#2c3f7a', accent: '#8fb8ff',
    accessories: ['faixa', 'pulseiras', 'brincos'], weapon: 'manoplas', auraColor: '#8fb8ff', auraIntensity: 0.8, marking: 'nenhuma', faceShape: 'fino', gloves: 'mma', shoes: 'descalco',
  },
  specials: [
    groundWave({ id: 'mika_s1', name: 'Chute Trovão', element: 'lightning', damage: 78, speed: 0.19, anim: 'roundhouse', vfx: 'lightningWave', description: 'Um chute que dispara uma onda elétrica pelo chão.' }),
    dashStrike({ id: 'mika_s2', name: 'Rajada Relâmpago', element: 'lightning', hits: 4, damage: 128, anim: 'kickMid', vfx: 'dashTrail', description: 'Quatro chutes em sequência enquanto avança.' }),
    diveKick({ id: 'mika_s3', name: 'Queda de Raio', element: 'lightning', damage: 94, vfx: 'diveTrail', description: 'Salto e chute descendente eletrificado.' }),
  ],
  ultimate: ultRush({ id: 'mika_ult', name: 'Tempestade de Mil Chutes', element: 'lightning', hits: 11, perHit: 18, finalDamage: 150, anim: 'ultRush', vfx: 'ultLightning', description: 'Uma tempestade de chutes que termina num relâmpago.' }),
  intro: 'introFist', victory: 'victoryCheer', defeat: 'defeatFall',
  homeArena: 'neo-kyoto',
  rival: 'nox',
  ending: 'O stream da final quebra recordes em Neo-Kyoto. Mika usa o dinheiro para iluminar a Cúpula Volt — de graça, para sempre.',
};
