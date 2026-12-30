import { armoredCharge, buffMove, groundWave, ultSlam } from '../abilities';
import type { RosterCharacter } from './types';

export const BRAM: RosterCharacter = {
  id: 'bram',
  name: 'Bram Halvor',
  title: 'O Bastião de Âmbar',
  classId: 'guardiao',
  style: 'bastiao',
  element: 'earth',
  color: '#ffaa33',
  age: '41 anos',
  origin: 'Floresta Lúmen',
  bio: 'Ex-capitão da guarda das florestas, Bram protegeu as raízes de Lúmen por vinte anos. Quando a floresta começou a apodrecer de dentro para fora, ele pegou seu escudo de âmbar fossilizado e seguiu o rastro até a arena.',
  personality: 'Paciente, paternal, teimoso como pedra. Elogia adversários fortes.',
  quote: 'Bata o quanto quiser. A montanha não se move.',
  victoryQuotes: ['Bom esforço, criança.', 'A terra sempre segura quem cai.', 'Raízes fundas não quebram.'],
  attributes: { forca: 9, velocidade: 3, defesa: 10, alcance: 6, tecnica: 5 },
  appearance: {
    body: 'masc', height: 1.1, build: 1.0, headSize: 0.94, skin: '#9c6644',
    hairStyle: 'coque', hairColor: '#3b2a1c', hairTip: '#ffaa33',
    eyeStyle: 'gentil', eyeColor: '#ffaa33', eyeGlow: false, brows: 'grossas',
    outfit: 'armadura', primary: '#4a3b2a', secondary: '#7e6a4e', accent: '#ffaa33',
    accessories: ['ombreiras', 'capa'], weapon: 'escudo', auraColor: '#ffaa33', auraIntensity: 0.6, marking: 'pintura', faceShape: 'quadrado', facialHair: 'barba', shoes: 'botas',
  },
  specials: [
    groundWave({ id: 'bram_s1', name: 'Tremor de Raiz', element: 'earth', low: true, damage: 80, speed: 0.12, vfx: 'quake', anim: 'groundPound', description: 'Onda de choque baixa: defenda agachado.' }),
    buffMove({ id: 'bram_s2', name: 'Muralha Viva', element: 'earth', kind: 'shield', amount: 160, vfx: 'amberShield', description: 'Escudo de âmbar que absorve até 160 de dano.' }),
    armoredCharge({ id: 'bram_s3', name: 'Carga do Aríete', element: 'earth', damage: 108, vfx: 'rockCharge', description: 'Investida com armadura que derruba.' }),
  ],
  ultimate: ultSlam({ id: 'bram_ult', name: 'Bastião Titânico', element: 'earth', hits: 4, perHit: 34, finalDamage: 176, vfx: 'ultEarth', description: 'Salta e esmaga o chão, erguendo pilares de pedra.' }),
  intro: 'introSlam', victory: 'victoryShield', defeat: 'defeatKneel',
  homeArena: 'floresta',
  rival: 'suzu',
  ending: 'O coração podre da floresta estava preso sob a arena. Bram o arranca com as próprias mãos e o planta de volta em Lúmen. Na primavera, as árvores florescem em âmbar.',
};
