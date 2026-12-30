import * as THREE from 'three';
import {
  ARENA_BY_ID, ELEMENT_COLOR, ROSTER_BY_ID, hurtboxes, activeHitboxes, currentMove,
  type Element, type SimEvent, type SimState, type FighterState,
} from '@arena-zero/shared';
import { audio } from '../audio/AudioEngine';
import type { VoiceLine } from '../audio/samples';
import { FightCamera } from '../camera/FightCamera';
import { CharacterView } from '../characters/CharacterView';
import type { InputManager } from '../controls/InputManager';
import { VFX } from '../effects/VFX';
import type { Engine, GameScene } from '../engine/Engine';
import { defaultGrading, type Grading } from '../engine/PostProcessing';
import { TEX } from '../engine/ProceduralTextures';
import type { QualityPreset } from '../engine/Quality';
import { ARENA_FACTORIES, type ArenaBuild } from '../arenas';
import type { MatchController } from '../match/MatchController';
import type { Settings } from '../../services/settings';
import type { HudBus, HudState } from './hud';

const ELEMENT_SFX: Partial<Record<Element, string>> = {
  fire: 'fireCast', wind: 'wind', lightning: 'lightning', ice: 'arcane', shadow: 'shadow', earth: 'earth',
  arcane: 'arcane', spirit: 'spirit', light: 'arcane', void: 'void',
};

export interface FightCallbacks {
  onMatchOver(state: SimState): void;
}

/**
 * Cena de combate: arena + lutadores + efeitos + câmera + áudio + HUD.
 * Consome eventos da simulação para impacto audiovisual (faíscas, tremor, flashes, slow-motion, locução).
 */
export class FightScene implements GameScene {
  readonly scene = new THREE.Scene();
  readonly cam: FightCamera;
  grading: Grading;
  sun?: GameScene['sun'];
  reflector?: GameScene['reflector'];
  private arena: ArenaBuild;
  private baseGrading: Grading;
  readonly views: [CharacterView, CharacterView];
  private vfx: VFX;
  private time = { value: 0 };
  private lag = [1, 1];
  private debug: THREE.Group | null = null;
  private overNotified = false;
  private fx = { flash: 0, chroma: 0, desat: 0, darken: 0 };
  private ended = false;
  private lastPhase = '';
  showHitboxes = false;
  fps = 60;

  constructor(private engine: Engine, readonly match: MatchController, private hud: HudBus, private settings: Settings, private input: InputManager, private cb: FightCallbacks) {
    const arenaId = match.state.config.arenaId;
    const factory = ARENA_FACTORIES[arenaId] ?? ARENA_FACTORIES['neo-kyoto'];
    this.arena = factory({ renderer: engine.renderer, textures: engine.textures, quality: engine.quality, time: this.time });
    this.scene.add(this.arena.root);
    this.scene.environment = this.arena.env;
    this.scene.background = this.arena.background;
    this.scene.fog = this.arena.fog;
    this.baseGrading = { ...defaultGrading(), ...this.arena.grading };
    this.grading = { ...this.baseGrading };
    this.sun = this.arena.sun;
    this.reflector = this.arena.reflector ?? undefined;
    this.cam = new FightCamera(engine.aspect);
    this.cam.shakeScale = settings.camera.shake;
    this.cam.extraDistance = settings.camera.distance + (engine.device.mobile ? 0.8 : 0);

    const fabric = engine.textures.get(TEX.FABRIC, ['#ffffff', '#ffffff', '#ffffff'], 1, 512).normalMap;
    const q = engine.quality;
    this.views = [0, 1].map((i) => new CharacterView(i as 0 | 1, match.defs[i], match.loadouts[i], { outlines: q.outlines, fabric, shadows: q.shadows })) as [CharacterView, CharacterView];
    for (const v of this.views) {
      this.scene.add(v.model.group, v.trail.mesh);
      v.onStep = () => audio.play('step', { volume: 0.35, pan: v.position.x / 8 });
    }
    this.vfx = new VFX(match.defs);
    this.vfx.reduceFlashes = settings.accessibility.reduceFlashes;
    this.vfx.setDensity(Math.min(1.2, q.particles));
    this.scene.add(this.vfx.root);
    this.showHitboxes = !!(match as { training?: { showHitboxes: boolean } }).training?.showHitboxes;

    const info = ARENA_BY_ID[arenaId];
    const boss = match.loadouts.some((l) => l.kind === 'roster' && ROSTER_BY_ID[l.id]?.boss);
    audio.playMusic(boss ? 'boss' : info?.music ?? 'neon');
    audio.playAmbience(info?.ambience ?? null);
    this.cam.snap(this.views.map((v) => v.position));
  }

  get camera(): THREE.PerspectiveCamera { return this.cam.camera; }

  onQuality(q: QualityPreset): void {
    this.arena.onQuality(q);
    this.vfx.setDensity(Math.min(1.2, q.particles));
    for (const v of this.views) { v.model.setShadows(q.shadows); v.model.setOutlinesVisible(q.outlines); }
  }

  private pan(x: number): number { return Math.max(-1, Math.min(1, x / 7)); }
  private say(line: VoiceLine | null, text: string): void {
    audio.speak(line, text, { enabled: this.settings.accessibility.announcer, mode: this.settings.accessibility.announcerVoice });
  }

  private handle(e: SimEvent, s: SimState): void {
    this.vfx.onEvent(e, s);
    const local = this.match.localIdx;
    const isLocal = (i: number) => local === -1 || local === i;
    const names = this.match.defs.map((d) => d.name);
    switch (e.t) {
      case 'hit': {
        const def = this.match.defs[e.attacker];
        const armed = this.views[e.attacker].model.weapons.length > 0 && !e.projectile;
        const sfx = e.ultimate && e.heavy ? 'hitHeavy' : armed && def.classId !== 'guardiao' ? 'hitSlash' : e.heavy ? 'hitHeavy' : 'hitLight';
        audio.play(sfx, { pan: this.pan(e.x), volume: e.heavy ? 1 : 0.85 });
        if (e.counter) audio.play('counter', { pan: this.pan(e.x), volume: 0.7 });
        this.views[1 - e.attacker].hit(e.heavy ? 1.2 : 0.8);
        this.cam.shake(e.ultimate ? 0.32 : e.heavy ? 0.28 : 0.12);
        if (e.heavy) this.fx.chroma = Math.max(this.fx.chroma, 0.5);
        if (isLocal(1 - e.attacker)) this.input.vibrate(e.heavy ? 60 : 30, this.settings.controls.vibration);
        if (e.counter) this.hud.announce({ text: 'CONTRA-ATAQUE', kind: 'small', side: e.attacker, color: '#ffd84a' });
        if (e.heavy) this.arena.hype?.(0.25);
        break;
      }
      case 'block':
        audio.play(e.guardBreak ? 'guardBreak' : 'block', { pan: this.pan(e.x) });
        this.cam.shake(e.guardBreak ? 0.35 : 0.05);
        break;
      case 'guardBreak':
        this.hud.announce({ text: 'QUEBRA DE GUARDA', kind: 'small', side: 1 - e.defender, color: '#ff3355' });
        break;
      case 'parry':
        audio.play('parry', { pan: this.pan(e.x) });
        this.fx.flash = Math.max(this.fx.flash, 0.25);
        this.hud.announce({ text: 'PARRY!', kind: 'small', side: e.defender, color: '#ffe066' });
        break;
      case 'perfectDodge':
        audio.play('counter', { pan: this.pan(e.x), rate: 0.8 });
        this.fx.desat = Math.max(this.fx.desat, 0.6);
        this.hud.announce({ text: 'ESQUIVA PERFEITA', kind: 'small', side: e.fighter, color: '#5ef2ff' });
        break;
      case 'armor': audio.play('block', { pan: this.pan(e.x), rate: 0.7 }); break;
      case 'move': {
        const m = this.match.defs[e.fighter].moves[e.moveId];
        if (!m) break;
        if (m.type === 'light') audio.play('whooshLight', { pan: this.pan(s.fighters[e.fighter].x), volume: 0.6 });
        else if (m.type === 'heavy') audio.play('whooshHeavy', { pan: this.pan(s.fighters[e.fighter].x), volume: 0.7 });
        else if (m.type === 'special' && !m.projectile) audio.play(ELEMENT_SFX[m.element] ?? 'arcane', { pan: this.pan(s.fighters[e.fighter].x), volume: 0.75 });
        break;
      }
      case 'projectile': {
        const beam = e.behavior === 'beam';
        audio.play(beam ? 'beam' : ELEMENT_SFX[e.element] ?? 'arcane', { pan: this.pan(s.fighters[e.owner].x), volume: beam ? 0.9 : 0.75 });
        break;
      }
      case 'projectileEnd': audio.play(e.element === 'fire' || e.element === 'void' || e.element === 'arcane' ? 'explosion' : 'hitLight', { pan: this.pan(e.x), volume: 0.5 }); break;
      case 'clash': audio.play('parry', { pan: this.pan(e.x), rate: 1.3, volume: 0.7 }); break;
      case 'jump': case 'airJump': audio.play('jump', { pan: this.pan(s.fighters[e.fighter].x), volume: 0.5 }); break;
      case 'land': audio.play(e.hard ? 'land' : 'step', { pan: this.pan(s.fighters[e.fighter].x), volume: e.hard ? 0.9 : 0.5 }); if (e.hard) this.cam.shake(0.12); break;
      case 'dodge': case 'dash': audio.play('dodge', { pan: this.pan(s.fighters[e.fighter].x), volume: 0.6 }); break;
      case 'teleport': audio.play('void', { pan: this.pan(e.toX), volume: 0.5, rate: 1.5 }); break;
      case 'buff': audio.play('buff', { pan: this.pan(s.fighters[e.fighter].x) }); break;
      case 'charge': audio.play('buff', { pan: this.pan(s.fighters[e.fighter].x), rate: 0.7 + e.level * 0.2, volume: 0.6 }); break;
      case 'throw': audio.play('grab', { pan: this.pan(s.fighters[e.attacker].x) }); break;
      case 'throwTech':
        audio.play('tech', { pan: this.pan(e.x) });
        this.hud.announce({ text: 'ESCAPOU!', kind: 'small', color: '#9fd8ff' });
        break;
      case 'tech': this.hud.announce({ text: 'RECUPERAÇÃO', kind: 'small', side: e.fighter, color: '#9fd8ff' }); break;
      case 'guardCancel':
        audio.play('counter', { pan: this.pan(s.fighters[e.fighter].x) });
        this.hud.announce({ text: 'CONTRA DE GUARDA', kind: 'small', side: e.fighter, color: '#ffaa33' });
        break;
      case 'counterStance':
        audio.play('counter', { pan: this.pan(s.fighters[e.fighter].x) });
        this.hud.announce({ text: 'REVIDE!', kind: 'small', side: e.fighter, color: '#ffffff' });
        break;
      case 'awaken': {
        audio.play('ultimate', { pan: this.pan(s.fighters[e.fighter].x), volume: 0.7 });
        this.cam.startCinematic('ult', e.fighter, 0.6);
        this.hud.announce({ text: 'DESPERTAR!', sub: names[e.fighter], kind: 'ult', side: e.fighter, color: ELEMENT_COLOR[this.match.defs[e.fighter].element] });
        break;
      }
      case 'ultimateStart': {
        const m = this.match.defs[e.fighter].moves[e.moveId];
        audio.play('ultimate', { pan: this.pan(s.fighters[e.fighter].x) });
        this.cam.startCinematic('ult', e.fighter, 0.8);
        this.fx.darken = 1;
        this.hud.announce({ text: m?.name ?? 'SUPREMO', sub: names[e.fighter], kind: 'ult', side: e.fighter, color: ELEMENT_COLOR[this.match.defs[e.fighter].element] });
        if (isLocal(e.fighter)) this.input.vibrate([40, 30, 80], this.settings.controls.vibration);
        break;
      }
      case 'cinematicStart': {
        const m = this.match.defs[e.owner].moves[e.moveId];
        this.cam.startCinematic('cinematic', e.owner, (m?.cinematic?.duration ?? 100) / 60, e.style);
        this.fx.darken = Math.max(this.fx.darken, 0.6);
        break;
      }
      case 'cinematicEnd':
        this.fx.flash = Math.max(this.fx.flash, this.settings.accessibility.reduceFlashes ? 0.2 : 0.6);
        this.cam.shake(0.5);
        break;
      case 'ko': {
        audio.play('ko', { volume: 1 });
        this.cam.startCinematic('ko', e.winner === 2 ? 0 : e.winner, 2.2);
        this.fx.flash = this.settings.accessibility.reduceFlashes ? 0.2 : 0.7;
        this.fx.chroma = 1;
        this.fx.desat = 0.5;
        this.cam.shake(0.6);
        this.hud.announce({ text: e.perfect ? 'PERFEITO!' : 'K.O.', kind: 'ko', color: '#ff2e4d' });
        this.say(e.perfect ? 'perfect' : 'ko', e.perfect ? 'Perfeito!' : 'Nocaute!');
        break;
      }
      case 'timeOver':
        this.hud.announce({ text: 'TEMPO!', kind: 'ko', color: '#ffd36b' });
        audio.play('gong', { volume: 0.7 });
        this.say(null, 'Tempo esgotado!');
        break;
      case 'roundStart': {
        const final = s.fighters[0].wins === s.config.roundsToWin - 1 && s.fighters[1].wins === s.config.roundsToWin - 1;
        this.hud.announce({ text: final ? 'ROUND FINAL' : `ROUND ${e.round}`, kind: 'round' });
        audio.play('gong', { volume: 0.8 });
        this.say(final ? 'final_round' : e.round <= 3 ? (`round_${e.round}` as VoiceLine) : null, final ? 'Round final' : `Round ${e.round}`);
        if (e.round === 1 && this.match.kind !== 'training') this.cam.startCinematic('intro', 0, 2.6);
        break;
      }
      case 'fight':
        this.hud.announce({ text: 'LUTEM!', kind: 'fight', color: '#ff2e4d' });
        audio.play('fight');
        this.say('fight', 'Lutem!');
        break;
      case 'matchEnd': {
        const winner = e.winner;
        const localWon = local === -1 ? true : winner === local;
        const winnerName = winner === 2 ? '' : names[winner];
        this.hud.announce({ text: winner === 2 ? 'EMPATE' : local === -1 ? `${winnerName.toUpperCase()} VENCE` : localWon ? 'VITÓRIA' : 'DERROTA', sub: winner === 2 ? '' : this.quoteFor(winner), kind: localWon ? 'win' : 'lose' });
        audio.play(localWon || winner === 2 ? 'victory' : 'defeat');
        setTimeout(() => this.say('game_set', winner === 2 ? 'Empate' : `${winnerName} vence`), 350);
        break;
      }
    }
  }

  private quoteFor(i: number): string {
    const l = this.match.loadouts[i];
    if (l.kind !== 'roster') return '';
    const q = ROSTER_BY_ID[l.id].victoryQuotes;
    return q[Math.floor(Math.random() * q.length)];
  }

  update(dt: number, t: number): void {
    this.time.value = t;
    const events = this.match.update(dt * 1000);
    const s = this.match.state;
    const prev = this.match.prev;
    for (const e of events) this.handle(e, s);

    const offsets = (this.match as { offsets?: { x: number; y: number; z: number }[] }).offsets;
    this.views.forEach((v, i) => v.update(s.fighters[i], prev?.fighters[i] ?? null, this.match.alpha, s, dt, t, offsets?.[i]));
    this.vfx.syncProjectiles(s, prev, this.match.alpha, dt);
    this.vfx.syncFighterFx(s, this.views.map((v) => v.position), dt);
    this.vfx.update(dt);
    this.arena.update(dt, t);
    this.cam.update(s, this.views.map((v) => v.position), dt, this.engine.isPortrait);

    // color grading reativo
    const g = this.grading;
    Object.assign(g, this.baseGrading);
    this.fx.flash = Math.max(0, this.fx.flash - dt * 2.5);
    this.fx.chroma = Math.max(0, this.fx.chroma - dt * 2);
    this.fx.desat = Math.max(0, this.fx.desat - dt * 0.8);
    const inUlt = s.superFreeze > 0 || s.cinematic !== null;
    this.fx.darken = inUlt ? Math.min(1, this.fx.darken + dt * 4) : Math.max(0, this.fx.darken - dt * 3);
    g.flash = this.fx.flash;
    g.chromatic = this.fx.chroma;
    g.desaturate = this.fx.desat + (s.phase === 'roundEnd' && s.phaseFrame < 70 ? 0.35 : 0);
    g.darken = this.fx.darken * 0.8;
    g.vignette = this.baseGrading.vignette + this.fx.darken * 0.3;
    g.bloomStrength = this.baseGrading.bloomStrength * (1 + this.fx.darken * 0.4);

    // música mais intensa conforme a luta esquenta
    const minHp = Math.min(...s.fighters.map((f) => f.hp / f.maxHp));
    audio.setMusicIntensity(s.phase === 'fight' ? 0.5 + (1 - minHp) * 0.5 : 0.35);

    if (this.showHitboxes) this.drawHitboxes(s); else if (this.debug) this.debug.visible = false;
    this.publishHud(s, t);

    if (s.over && !this.overNotified) {
      this.overNotified = true;
      this.cb.onMatchOver(s);
    }
    if (s.phase !== this.lastPhase) this.lastPhase = s.phase;
    void this.ended;
  }

  private publishHud(s: SimState, t: number): void {
    const mk = (f: FighterState, i: number) => {
      const def = this.match.defs[i];
      const l = this.match.loadouts[i];
      const sp = (['S1', 'S2', 'S3'] as const).map((k) => def.moves[def.slots[k]!]);
      const target = f.hp / f.maxHp;
      if (f.comboTaken === 0 || target > this.lag[i]) this.lag[i] += (target - this.lag[i]) * 0.08;
      return {
        name: def.name,
        title: l.kind === 'roster' ? ROSTER_BY_ID[l.id].title : 'Lutador Criado',
        color: l.kind === 'roster' ? ROSTER_BY_ID[l.id].color : l.character.appearance.accent,
        hp: f.hp, maxHp: f.maxHp, lag: this.lag[i], energy: f.energy, guard: f.guard, guardMax: def.stats.guardMax,
        wins: f.wins, combo: s.fighters[1 - i].comboTaken, comboDamage: s.fighters[1 - i].comboDamageTaken,
        cooldowns: [...f.cooldowns] as [number, number, number],
        specialCosts: sp.map((m) => m?.energyCost ?? 0) as [number, number, number],
        specialNames: sp.map((m) => m?.name ?? '') as [string, string, string],
        ultName: def.moves[def.slots.ULT!]?.name ?? '',
        awakened: f.awakened > 0, canAwaken: !f.awakenUsed && f.hp <= f.maxHp * 0.5 && f.energy >= 50,
        shield: f.shieldHp,
        portrait: l.kind === 'roster' ? l.id : 'custom',
        classId: def.classId,
      };
    };
    const hs: HudState = {
      fighters: [mk(s.fighters[0], 0), mk(s.fighters[1], 1)],
      timer: Math.ceil(s.timer / 60),
      infinite: !!s.config.infiniteTime,
      round: s.round,
      roundsToWin: s.config.roundsToWin,
      phase: s.phase,
      localIdx: this.match.localIdx,
      online: this.match.kind === 'online',
      fps: this.fps,
    };
    const tr = (this.match as { training?: unknown; recording?: boolean; tapeLength?: number }).training;
    if (tr) {
      const f = s.fighters[0];
      const m = currentMove(f, this.match.defs[0]);
      hs.training = {
        frameData: m ? [`${m.name}`, `Início ${m.startup}f · Ativo ${m.active}f · Recuperação ${m.recovery}f`, `Dano ${m.damage} · Nível ${m.level}`, `Vantagem no bloqueio ${m.blockstun - (m.active - 1) - m.recovery}f`] : [],
        recording: !!(this.match as { recording?: boolean }).recording,
        tape: (this.match as { tapeLength?: number }).tapeLength ?? 0,
      };
    }
    this.hud.publish(hs, t * 1000);
  }

  private drawHitboxes(s: SimState): void {
    if (!this.debug) { this.debug = new THREE.Group(); this.scene.add(this.debug); }
    this.debug.visible = true;
    for (const c of [...this.debug.children]) { this.debug.remove(c); (c as THREE.LineSegments).geometry.dispose(); }
    const box = (b: { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }, color: number) => {
      const g = new THREE.BoxGeometry(b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0);
      const l = new THREE.LineSegments(new THREE.EdgesGeometry(g), new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.9 }));
      g.dispose();
      l.position.set((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2);
      l.renderOrder = 50;
      this.debug!.add(l);
    };
    s.fighters.forEach((f, i) => {
      const def = this.match.defs[i];
      for (const h of hurtboxes(f, def)) box(h, 0x38e1ff);
      const m = currentMove(f, def);
      if (m) for (const h of activeHitboxes(f, m, s.fighters[1 - i].z)) box(h.box, 0xff2e4d);
    });
  }

  dispose(): void {
    this.arena.dispose();
    for (const v of this.views) v.dispose();
    this.vfx.dispose();
    this.match.dispose();
  }
}
