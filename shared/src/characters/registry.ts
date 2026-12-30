import type { ClassId, CustomCharacter, Element, FighterDef, FighterLoadout, MoveDef } from '../types';
import { ABILITY_LIBRARY, type AbilityBuild } from './abilities';
import { CLASSES } from './classes';
import { buildNormals } from './normals';
import { ROSTER_BY_ID } from './roster';
import { sanitizeAppearance, sanitizeName } from './appearance';

export const ELEMENTS: { id: Element; label: string; color: string }[] = [
  { id: 'fire', label: 'Fogo', color: '#ff5a1f' },
  { id: 'wind', label: 'Vento', color: '#5ef2ff' },
  { id: 'lightning', label: 'Raio', color: '#8fb8ff' },
  { id: 'ice', label: 'Gelo', color: '#b8f0ff' },
  { id: 'shadow', label: 'Sombra', color: '#ff2b5e' },
  { id: 'earth', label: 'Terra', color: '#ffaa33' },
  { id: 'arcane', label: 'Arcano', color: '#ffd36b' },
  { id: 'spirit', label: 'Espírito', color: '#3dffb0' },
  { id: 'light', label: 'Luz', color: '#fff4c2' },
  { id: 'void', label: 'Vazio', color: '#8a5cff' },
];

export const ELEMENT_COLOR: Record<Element, string> = Object.fromEntries(
  [...ELEMENTS.map((e) => [e.id, e.color]), ['none', '#ffffff']],
) as Record<Element, string>;

function assemble(key: string, name: string, classId: ClassId, style: string, element: Element,
  specials: AbilityBuild[], ultimate: AbilityBuild): FighterDef {
  const cls = CLASSES[classId];
  const moves: Record<string, MoveDef> = {};
  const slots: FighterDef['slots'] = {};
  for (const m of buildNormals(classId, style, element, key)) {
    moves[m.id] = m;
    if (m.slot) slots[m.slot] = m.id;
  }
  const slotNames = ['S1', 'S2', 'S3'] as const;
  specials.forEach((b, i) => {
    const mv = { ...b.move, slot: slotNames[i] };
    moves[mv.id] = mv;
    slots[slotNames[i]] = mv.id;
    b.extra?.forEach((x) => { moves[x.id] = x; });
  });
  const ult = { ...ultimate.move, slot: 'ULT' as const };
  moves[ult.id] = ult;
  ultimate.extra?.forEach((x) => { moves[x.id] = x; });
  slots.ULT = ult.id;
  const stats = { ...cls.stats };
  if (style === 'acrobata') stats.airJumps += 1;
  return {
    key, name, classId, style, element,
    stats,
    moves, slots,
    hurtScale: classId === 'guardiao' ? 1.08 : 1,
  };
}

export class LoadoutError extends Error {}

/** Valida e normaliza um personagem criado (cliente e servidor usam a mesma regra). */
export function validateCustomCharacter(input: unknown): CustomCharacter {
  const c = (typeof input === 'object' && input) ? (input as Record<string, unknown>) : {};
  const classId = c.classId as ClassId;
  const cls = CLASSES[classId];
  if (!cls) throw new LoadoutError('Classe inválida');
  const style = typeof c.style === 'string' && cls.styles.some((s) => s.id === c.style) ? c.style : cls.styles[0].id;
  const element = ELEMENTS.some((e) => e.id === c.element) ? (c.element as Element) : 'fire';
  const abilities = Array.isArray(c.abilities) ? c.abilities.filter((a): a is string => typeof a === 'string') : [];
  const unique = [...new Set(abilities)].filter((a) => cls.abilityPool.includes(a));
  const filled = [...unique];
  for (const a of cls.abilityPool) { if (filled.length >= 3) break; if (!filled.includes(a)) filled.push(a); }
  const ultimate = typeof c.ultimate === 'string' && cls.ultimatePool.includes(c.ultimate) ? c.ultimate : cls.ultimatePool[0];
  return {
    id: typeof c.id === 'string' ? c.id.slice(0, 64) : undefined,
    name: sanitizeName(c.name, 'Novato'),
    classId, style, element,
    abilities: [filled[0], filled[1], filled[2]],
    ultimate,
    appearance: sanitizeAppearance(c.appearance),
  };
}

/** Constrói a definição de simulação de um lutador. `slotKey` diferencia jogadores com o mesmo personagem. */
export function buildFighterDef(loadout: FighterLoadout, slotKey = 'p'): FighterDef {
  if (loadout.kind === 'roster') {
    const rc = ROSTER_BY_ID[loadout.id];
    if (!rc) throw new LoadoutError(`Personagem desconhecido: ${loadout.id}`);
    return assemble(`${slotKey}${rc.id}`, rc.name, rc.classId, rc.style, rc.element, rc.specials, rc.ultimate);
  }
  const c = validateCustomCharacter(loadout.character);
  const key = `${slotKey}c`;
  const specials = c.abilities.map((a, i) => ABILITY_LIBRARY[a].build(`${key}_s${i + 1}`, c.element));
  const ult = ABILITY_LIBRARY[c.ultimate].build(`${key}_ult`, c.element);
  return assemble(key, c.name, c.classId, c.style, c.element, specials, ult);
}

export function loadoutName(l: FighterLoadout): string {
  return l.kind === 'roster' ? (ROSTER_BY_ID[l.id]?.name ?? l.id) : sanitizeName(l.character.name);
}

export function validateLoadout(input: unknown, allowLocked = false, unlocked: string[] = []): FighterLoadout {
  const l = (typeof input === 'object' && input) ? (input as Record<string, unknown>) : {};
  if (l.kind === 'roster' && typeof l.id === 'string') {
    const rc = ROSTER_BY_ID[l.id];
    if (!rc) throw new LoadoutError('Personagem inválido');
    if (rc.unlock && !allowLocked && !unlocked.includes(rc.id)) throw new LoadoutError('Personagem bloqueado');
    const skin = typeof l.skin === 'number' && Number.isInteger(l.skin) ? Math.max(0, Math.min(3, l.skin)) : 0;
    return { kind: 'roster', id: rc.id, skin };
  }
  if (l.kind === 'custom') return { kind: 'custom', character: validateCustomCharacter(l.character) };
  throw new LoadoutError('Configuração de lutador inválida');
}
