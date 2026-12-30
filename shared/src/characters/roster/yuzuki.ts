import { counterStance, groundWave, teleportStrike, ultSlash } from '../abilities';
import type { RosterCharacter } from './types';

export const YUZUKI: RosterCharacter = {
  id: 'yuzuki',
  name: 'Yuzuki Senna',
  title: 'A Lâmina da Garoa',
  classId: 'espadachim',
  style: 'iaido',
  element: 'wind',
  color: '#5ef2ff',
  age: '22 anos',
  origin: 'Templo do Sol Partido',
  bio: 'Última discípula de uma escola de espada que corta o próprio vento. Yuzuki carrega a lâmina Shiogiri, forjada com o aço de um meteoro, e procura o adversário capaz de fazê-la desembainhar duas vezes.',
  personality: 'Calma, precisa e de poucas palavras. Esconde um senso de humor seco.',
  quote: 'Um corte. É tudo o que preciso — se for o corte certo.',
  victoryQuotes: ['Sua guarda tinha um vão do tamanho de um suspiro.', 'O vento escolheu o meu lado.', 'Treine. Depois volte.'],
  attributes: { forca: 8, velocidade: 7, defesa: 5, alcance: 8, tecnica: 9 },
  appearance: {
    body: 'fem', height: 0.98, build: 0.35, headSize: 1.0, skin: '#ffe3d1',
    hairStyle: 'rabo', hairColor: '#e8f4ff', hairTip: '#5ef2ff',
    eyeStyle: 'sereno', eyeColor: '#5ef2ff', eyeGlow: true, brows: 'finas',
    outfit: 'quimono', primary: '#1a2740', secondary: '#e9f2ff', accent: '#5ef2ff',
    accessories: ['brincos', 'ombreiras'], weapon: 'katana', auraColor: '#5ef2ff', auraIntensity: 0.7, marking: 'nenhuma', faceShape: 'oval',
  },
  specials: [
    groundWave({ id: 'yuzuki_s1', name: 'Corte Vendaval', element: 'wind', damage: 82, speed: 0.17, vfx: 'windSlash', anim: 'slashWave', description: 'Um corte de vento que avança pelo chão.' }),
    teleportStrike({ id: 'yuzuki_s2', name: 'Passo Relâmpago', element: 'lightning', damage: 96, vfx: 'lightningStep', anim: 'teleportSlash', description: 'Some num clarão e corta pelas costas.' }),
    counterStance({ id: 'yuzuki_s3', name: 'Lua Crescente', element: 'wind', damage: 132, vfx: 'crescentCounter', anim: 'iaiStance', description: 'Postura de saque: revida qualquer golpe corpo a corpo.' }),
  ],
  ultimate: ultSlash({ id: 'yuzuki_ult', name: 'Horizonte Zero', element: 'wind', hits: 7, perHit: 24, finalDamage: 182, vfx: 'ultWind', description: 'Um único saque que corta a arena de ponta a ponta.' }),
  intro: 'introSword', victory: 'victorySheathe', defeat: 'defeatKneel',
  homeArena: 'templo',
  rival: 'nox',
  ending: 'Yuzuki desembainhou duas vezes na final. Pela primeira vez em anos, ela sorri — e devolve Shiogiri ao altar do templo. O próximo corte será de outra pessoa.',
};
