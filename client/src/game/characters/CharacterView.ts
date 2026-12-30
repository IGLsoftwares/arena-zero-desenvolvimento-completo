import * as THREE from 'three';
import { ROSTER_BY_ID, ELEMENT_COLOR, applySkin, type FighterDef, type FighterLoadout, type FighterState, type SimState, type AppearanceConfig, type ClassId } from '@arena-zero/shared';
import { Animator, type SceneInfo } from '../animations/Animator';
import { Trail } from '../effects/Particles';
import type { ModelOptions } from './CharacterModel';
import { createFighterModel, type FighterModel } from './ModelLibrary';

const DEFAULT_SCENES: Record<ClassId, SceneInfo> = {
  lutador: { intro: 'introFist', victory: 'victoryFist', defeat: 'defeatKneel' },
  espadachim: { intro: 'introSword', victory: 'victorySheathe', defeat: 'defeatKneel' },
  mago: { intro: 'introCast', victory: 'victoryCast', defeat: 'defeatFall' },
  assassino: { intro: 'introShadow', victory: 'victoryBlades', defeat: 'defeatFall' },
  guardiao: { intro: 'introSlam', victory: 'victoryShield', defeat: 'defeatKneel' },
  invocador: { intro: 'introSummon', victory: 'victoryCheer', defeat: 'defeatFall' },
};

export function appearanceOf(l: FighterLoadout): AppearanceConfig {
  return l.kind === 'roster' ? applySkin(ROSTER_BY_ID[l.id].appearance, l.skin ?? 0) : l.character.appearance;
}

export function scenesOf(l: FighterLoadout, cls: ClassId): SceneInfo {
  if (l.kind === 'roster') { const r = ROSTER_BY_ID[l.id]; return { intro: r.intro, victory: r.victory, defeat: r.defeat }; }
  return DEFAULT_SCENES[cls];
}

/**
 * Liga um lutador da simulação ao seu modelo 3D: posição interpolada, direção, pose,
 * expressão facial, brilho de impacto, aura e rastros de golpe.
 */
export class CharacterView {
  readonly model: FighterModel;
  readonly animator: Animator;
  readonly trail: Trail;
  readonly position = new THREE.Vector3();
  private flash = 0;
  private trailTip = new THREE.Vector3();
  private trailBase = new THREE.Vector3();
  private stepTimer = 0;
  onStep: (() => void) | null = null;

  constructor(readonly idx: 0 | 1, readonly def: FighterDef, loadout: FighterLoadout, opts: ModelOptions) {
    const app = appearanceOf(loadout);
    const modelUrl = loadout.kind === 'roster' ? ROSTER_BY_ID[loadout.id]?.modelUrl : undefined;
    this.model = createFighterModel(app, def.classId, opts, modelUrl);
    this.animator = new Animator(def.classId, scenesOf(loadout, def.classId), this.model.weapons.length > 0 && this.model.weapons[0].hand !== 'forearmL', def.style);
    this.trail = new Trail(new THREE.Color(ELEMENT_COLOR[def.element] ?? '#ffffff'));
  }

  hit(strength = 1): void { this.flash = Math.max(this.flash, 0.55 * strength); }

  update(f: FighterState, prev: FighterState | null, alpha: number, s: SimState, dt: number, time: number, offset?: { x: number; y: number; z: number }): void {
    const ix = prev ? prev.x + (f.x - prev.x) * alpha : f.x;
    const iy = prev ? prev.y + (f.y - prev.y) * alpha : f.y;
    const iz = prev ? prev.z + (f.z - prev.z) * alpha : f.z;
    this.position.set(ix + (offset?.x ?? 0), iy + (offset?.y ?? 0), iz + (offset?.z ?? 0));
    this.model.group.position.copy(this.position);
    this.model.setFacing(f.facing);
    const pose = this.animator.update(f, s, this.def, dt, time);
    this.model.applyPose(pose);
    this.model.setExpression(this.animator.expression);
    // brilho de impacto e aura (despertar / supremo)
    this.flash = Math.max(0, this.flash - dt * 4);
    this.model.setHitFlash(this.flash);
    const aura = f.awakened > 0 ? 1.6 : this.animator.glow > 0.5 ? 1.1 : f.energy >= 100 ? 0.7 : 0.35;
    this.model.rim.uRimStrength.value += ((0.18 + aura * 0.45) - this.model.rim.uRimStrength.value) * Math.min(1, dt * 6);
    this.model.update(dt, time, this.animator.glow + (f.awakened > 0 ? 0.6 : 0));

    // rastros nos frames ativos do golpe
    const m = f.moveId ? this.def.moves[f.moveId] : null;
    const activeTrail = m && this.animator.trailBone && f.moveFrame >= m.startup - 1 && f.moveFrame <= m.startup + m.active + 3;
    if (activeTrail) {
      const tb = this.animator.trailBone!;
      if (tb === 'weapon' && this.model.weapons[0]) {
        this.model.weapons[0].tip.getWorldPosition(this.trailTip);
        this.model.weapons[0].base.getWorldPosition(this.trailBase);
      } else {
        const bone = tb === 'weapon' ? 'handR' : tb;
        const parent = bone.startsWith('hand') ? bone.replace('hand', 'forearm') : bone.replace('foot', 'shin');
        this.model.boneWorld(bone as 'handR', this.trailTip);
        this.model.boneWorld(parent as 'forearmR', this.trailBase);
        this.trailBase.lerp(this.trailTip, 0.55);
      }
      this.trail.push(this.trailTip, this.trailBase);
    }
    this.trail.update(dt);

    // passos
    if ((f.state === 'walk' || f.state === 'run') && f.grounded) {
      this.stepTimer += dt * (f.state === 'run' ? 2.4 : 1.6);
      if (this.stepTimer > 0.5) { this.stepTimer = 0; this.onStep?.(); }
    }
  }

  dispose(): void {
    this.model.dispose();
    this.trail.dispose();
  }
}
