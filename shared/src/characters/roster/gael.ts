import { armoredCharge, commandGrab, dashStrike, ultSlam } from '../abilities';
import type { RosterCharacter } from './types';

export const GAEL: RosterCharacter = {
  id: 'gael',
  name: 'Gael Brasa',
  title: 'O Touro de Aço',
  classId: 'lutador',
  style: 'agarrao',
  element: 'light',
  color: '#ffd84a',
  age: '34 anos',
  origin: 'Porto Ferro, litoral de Vaz',
  bio: 'Campeão invicto de luta livre dos estaleiros de Porto Ferro, Gael enfrenta qualquer um que suba no ringue — de preferência três de uma vez. Entrou na Arena Zero para pagar a reforma do ginásio comunitário onde aprendeu a lutar.',
  personality: 'Exibido, generoso, competitivo. Cumprimenta o público antes de cada golpe.',
  quote: 'Abraço de urso grátis! O chão é que vai doer.',
  victoryQuotes: ['Essa vitória vai pro ginásio!', 'Levanta, campeão. Revanche quando quiser.', 'O Touro não para!'],
  attributes: { forca: 10, velocidade: 4, defesa: 8, alcance: 4, tecnica: 6 },
  appearance: {
    body: 'masc', height: 1.12, build: 1.0, headSize: 0.95, skin: '#c98d66',
    hairStyle: 'moicano', hairColor: '#1a1210', hairTip: '#ffd84a',
    eyeStyle: 'determinado', eyeColor: '#ffb347', eyeGlow: false, brows: 'grossas',
    outfit: 'rashguard', primary: '#2a2f8a', secondary: '#ffd84a', accent: '#ffd84a',
    accessories: ['ombreiras', 'colar'], weapon: 'manoplas', auraColor: '#ffd84a', auraIntensity: 0.7, marking: 'pintura', faceShape: 'quadrado', facialHair: 'cavanhaque', gloves: 'faixas', shoes: 'botas',
  },
  specials: [
    commandGrab({ id: 'gael_s1', name: 'Suplex Solar', element: 'light', damage: 180, vfx: 'grabFlash', description: 'Agarrão especial: não pode ser escapado.' }),
    armoredCharge({ id: 'gael_s2', name: 'Investida do Touro', element: 'light', damage: 104, vfx: 'chargeTrail', description: 'Avanço com armadura que derruba.' }),
    dashStrike({ id: 'gael_s3', name: 'Lariat Giratório', element: 'light', hits: 3, damage: 120, anim: 'dashPunch', vfx: 'dashTrail', description: 'Gira os braços como hélices enquanto avança.' }),
  ],
  ultimate: ultSlam({ id: 'gael_ult', name: 'Queda do Titã', element: 'light', hits: 4, perHit: 34, finalDamage: 182, vfx: 'ultLight', description: 'Leva o adversário aos céus e o crava na arena.' }),
  intro: 'introFist', victory: 'victoryFist', defeat: 'defeatKneel',
  homeArena: 'nucleo',
  rival: 'bram',
  ending: 'Com o prêmio da Arena Zero, o ginásio de Porto Ferro reabre com ringue novo. Na entrada, uma placa: "Aqui ninguém apanha sozinho — a não ser no treino."',
};
