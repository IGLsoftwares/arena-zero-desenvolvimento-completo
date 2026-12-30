import * as THREE from 'three';
import { ELEMENT_COLOR, type Element, type FighterDef, type ProjectileState, type SimEvent, type SimState, type ProjectileDef } from '@arena-zero/shared';
import { fresnelMaterial, glowMaterial } from '../engine/materials';
import { ParticleSystem } from './Particles';

/** Cor HDR de um elemento. */
export function elementColor(e: Element): THREE.Color {
  return new THREE.Color(ELEMENT_COLOR[e] ?? '#ffffff');
}

interface Ring { mesh: THREE.Mesh; t: number; dur: number; scale: number }
interface Flash { mesh: THREE.Mesh; t: number; dur: number; size: number }
interface ProjVisual { group: THREE.Group; kind: string; color: THREE.Color; age: number; update: (p: ProjectileState, dt: number, time: number) => void }

const ringGeo = new THREE.RingGeometry(0.85, 1, 48);
const flashGeo = new THREE.PlaneGeometry(1, 1);

function flashMaterial(color: THREE.Color): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    uniforms: { uC: { value: color.clone() }, uA: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(0.0,0.0,0.0,1.0); mv.xy += position.xy * vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz)); gl_Position = projectionMatrix * mv; }',
    fragmentShader: `uniform vec3 uC; uniform float uA; varying vec2 vUv;
      void main(){ vec2 d = vUv - 0.5; float r = length(d);
        float core = 1.0 - smoothstep(0.0, 0.12, r);
        float glow = 1.0 - smoothstep(0.0, 0.5, r);
        float ang = atan(d.y, d.x);
        float rays = pow(abs(sin(ang * 4.0)), 18.0) * (1.0 - smoothstep(0.0, 0.5, r)) * 0.9;
        vec3 c = uC * (glow * glow * 1.5 + rays * 2.0) + vec3(core * 4.0);
        gl_FragColor = vec4(c * uA, 1.0); }`,
  });
}

/**
 * Efeitos visuais de combate: faíscas, anéis de choque, flashes de impacto, projéteis por tipo,
 * auras, escudos e efeitos do golpe supremo. Reage aos eventos da simulação.
 */
export class VFX {
  readonly root = new THREE.Group();
  readonly sparks = new ParticleSystem(3500);
  readonly embers = new ParticleSystem(1500);
  private rings: Ring[] = [];
  private flashes: Flash[] = [];
  private projectiles = new Map<number, ProjVisual>();
  private lights: THREE.PointLight[] = [];
  private shields: THREE.Mesh[] = [];
  private time = 0;
  reduceFlashes = false;

  constructor(private defs: [FighterDef, FighterDef]) {
    this.root.add(this.sparks.mesh, this.embers.mesh);
    // pool fixo de luzes (evita recompilar shaders ao adicionar/remover luzes)
    for (let i = 0; i < 3; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 7, 2);
      this.lights.push(l);
      this.root.add(l);
    }
    for (let i = 0; i < 2; i++) {
      const sh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.95, 3), fresnelMaterial('#ffaa33', 2.2, 2.5));
      sh.visible = false;
      this.shields.push(sh);
      this.root.add(sh);
    }
  }

  setDensity(d: number): void { this.sparks.density = d; this.embers.density = d; }

  ring(pos: THREE.Vector3, color: THREE.Color, scale: number, dur = 0.35, flat = true): void {
    const m = new THREE.Mesh(ringGeo, glowMaterial(color, 3.5, 1));
    m.position.copy(pos);
    if (flat) m.rotation.x = -Math.PI / 2;
    m.scale.setScalar(0.1);
    this.root.add(m);
    this.rings.push({ mesh: m, t: 0, dur, scale });
  }

  flash(pos: THREE.Vector3, color: THREE.Color, size: number, dur = 0.14): void {
    if (this.reduceFlashes) size *= 0.6;
    const m = new THREE.Mesh(flashGeo, flashMaterial(color));
    m.position.copy(pos);
    m.scale.setScalar(size);
    m.renderOrder = 20;
    this.root.add(m);
    this.flashes.push({ mesh: m, t: 0, dur, size });
  }

  private light(pos: THREE.Vector3, color: THREE.Color, intensity: number): void {
    const l = this.lights.reduce((a, b) => (a.intensity < b.intensity ? a : b));
    l.position.copy(pos);
    l.color.copy(color);
    l.intensity = intensity;
  }

  /** Reage aos eventos da simulação. */
  onEvent(e: SimEvent, s: SimState): void {
    const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    switch (e.t) {
      case 'hit': {
        const c = elementColor(e.element === 'none' ? 'light' : e.element);
        const p = v(e.x, e.y, e.z);
        const atk = s.fighters[e.attacker];
        const dir = v(Math.sign(e.x - atk.x) || atk.facing, 0.3, 0);
        const heavy = e.heavy || e.ultimate;
        this.sparks.emit({ pos: p, count: heavy ? 46 : 22, color: c, speed: [3, heavy ? 11 : 7], dir, spread: 0.75, size: [0.025, 0.06], life: [0.15, 0.45], gravity: 9, drag: 0.9, stretch: 0.045, intensity: 3 });
        this.sparks.emit({ pos: p, count: heavy ? 14 : 6, color: new THREE.Color(1, 1, 1), speed: [1, 4], spread: 1, size: [0.05, 0.12], life: [0.06, 0.16], intensity: 4 });
        this.flash(p, c, heavy ? 1.6 : 0.9);
        if (heavy) this.ring(p, c, e.ultimate ? 2.6 : 1.5, 0.3, false);
        if (e.counter) this.ring(p, new THREE.Color('#ffd84a'), 2.0, 0.4, false);
        if (e.launch) this.ring(v(e.x, 0.02, e.z), c, 1.6, 0.45);
        this.light(p, c, heavy ? 60 : 25);
        break;
      }
      case 'block': {
        const c = e.guardBreak ? new THREE.Color('#ff3355') : new THREE.Color('#9fd8ff');
        const p = v(e.x, e.y, e.z);
        this.sparks.emit({ pos: p, count: e.guardBreak ? 50 : 16, color: c, speed: [2, 6], spread: 0.9, size: [0.02, 0.05], life: [0.1, 0.3], gravity: 5, stretch: 0.04, intensity: 2.5 });
        this.flash(p, c, e.guardBreak ? 1.8 : 0.7);
        const d = s.fighters[e.defender];
        this.ring(v(d.x + d.facing * 0.4, d.y + 1.0, d.z), c, 0.9, 0.2, false);
        break;
      }
      case 'parry': {
        const p = v(e.x, e.y, e.z);
        const c = new THREE.Color('#ffe066');
        this.flash(p, c, 2.2, 0.22);
        this.ring(p, c, 2.2, 0.35, false);
        this.sparks.emit({ pos: p, count: 40, color: c, speed: [4, 9], spread: 1, size: [0.02, 0.05], life: [0.2, 0.5], stretch: 0.05, intensity: 3.5 });
        this.light(p, c, 70);
        break;
      }
      case 'armor': {
        const p = v(e.x, e.y, e.z);
        this.flash(p, new THREE.Color('#ffaa33'), 1.0);
        this.sparks.emit({ pos: p, count: 12, color: new THREE.Color('#ffcc66'), speed: [2, 5], size: [0.03, 0.05], life: [0.1, 0.25], intensity: 2.5 });
        break;
      }
      case 'clash': {
        const p = v(e.x, e.y, e.z);
        this.flash(p, new THREE.Color('#ffffff'), 1.8);
        this.ring(p, new THREE.Color('#ffffff'), 1.6, 0.3, false);
        this.sparks.emit({ pos: p, count: 30, color: new THREE.Color('#ffffff'), speed: [3, 8], spread: 1, size: [0.02, 0.05], life: [0.15, 0.4], stretch: 0.04, intensity: 3 });
        break;
      }
      case 'projectileEnd': {
        const c = elementColor(e.element);
        const p = v(e.x, Math.max(0.2, e.y), e.z);
        this.sparks.emit({ pos: p, count: 24, color: c, speed: [1.5, 5], spread: 1, size: [0.03, 0.08], life: [0.2, 0.5], gravity: 2, intensity: 3 });
        this.flash(p, c, 1.1);
        break;
      }
      case 'land': {
        const f = s.fighters[e.fighter];
        if (e.hard) {
          this.ring(v(f.x, 0.02, f.z), new THREE.Color('#bba890'), 1.4, 0.4);
          this.embers.emit({ pos: v(f.x, 0.1, f.z), count: 26, color: new THREE.Color(0.5, 0.45, 0.4), speed: [0.6, 2.2], dir: v(0, 0.4, 0), spread: 1, size: [0.08, 0.2], life: [0.4, 0.9], drag: 0.92, grow: 0.4, intensity: 0.5 });
        } else {
          this.embers.emit({ pos: v(f.x, 0.05, f.z), count: 8, color: new THREE.Color(0.5, 0.45, 0.4), speed: [0.3, 1], dir: v(0, 0.2, 0), spread: 1, size: [0.05, 0.12], life: [0.2, 0.5], grow: 0.3, intensity: 0.4 });
        }
        break;
      }
      case 'dodge': case 'jump': {
        const f = s.fighters[e.fighter];
        this.embers.emit({ pos: v(f.x, 0.05, f.z), count: 10, color: new THREE.Color(0.55, 0.5, 0.45), speed: [0.5, 1.6], dir: v(0, 0.3, 0), spread: 1, size: [0.06, 0.14], life: [0.25, 0.5], grow: 0.35, intensity: 0.45 });
        break;
      }
      case 'teleport': {
        const f = s.fighters[e.fighter];
        const c = elementColor(this.defs[e.fighter].element);
        for (const x of [e.fromX, e.toX]) {
          this.sparks.emit({ pos: v(x, 1.0, f.z), count: 30, color: c, speed: [1, 4], spread: 1, size: [0.03, 0.07], life: [0.2, 0.5], jitter: 0.6, intensity: 3 });
          this.flash(v(x, 1.0, f.z), c, 1.4);
        }
        break;
      }
      case 'buff': {
        const f = s.fighters[e.fighter];
        const c = e.kind === 'shield' ? new THREE.Color('#ffaa33') : e.kind === 'haste' ? new THREE.Color('#5ef2ff') : new THREE.Color('#ff4d2e');
        this.ring(v(f.x, 0.05, f.z), c, 2.0, 0.5);
        this.sparks.emit({ pos: v(f.x, 0.4, f.z), count: 40, color: c, speed: [1, 3], dir: v(0, 1, 0), spread: 0.4, size: [0.03, 0.06], life: [0.4, 0.8], jitter: 0.6, intensity: 2.5 });
        break;
      }
      case 'ultimateStart': {
        const f = s.fighters[e.fighter];
        const c = elementColor(this.defs[e.fighter].element);
        this.ring(v(f.x, 0.05, f.z), c, 4.0, 0.8);
        this.ring(v(f.x, 1.1, f.z), c, 3.0, 0.6, false);
        this.flash(v(f.x, 1.2, f.z), c, 4.5, 0.4);
        this.sparks.emit({ pos: v(f.x, 0.2, f.z), count: 120, color: c, speed: [2, 7], dir: v(0, 1, 0), spread: 0.5, size: [0.03, 0.08], life: [0.5, 1.1], jitter: 0.8, gravity: -2, intensity: 3.5 });
        this.light(v(f.x, 1.5, f.z), c, 120);
        break;
      }
      case 'counterStance': {
        const f = s.fighters[e.fighter];
        this.flash(v(f.x, 1.2, f.z), new THREE.Color('#ffffff'), 2.4, 0.2);
        break;
      }
      case 'guardBreak': {
        const f = s.fighters[e.defender];
        this.ring(v(f.x, 1.1, f.z), new THREE.Color('#ff3355'), 2.4, 0.45, false);
        break;
      }
      case 'ko': {
        if (e.winner === 2) break;
        const f = s.fighters[e.loser];
        const c = elementColor(this.defs[e.winner].element);
        this.flash(v(f.x, 1.1, f.z), c, 5, 0.5);
        this.ring(v(f.x, 1.1, f.z), c, 5, 0.7, false);
        this.ring(v(f.x, 0.05, f.z), c, 5, 0.9);
        this.sparks.emit({ pos: v(f.x, 1.1, f.z), count: 160, color: c, speed: [3, 12], spread: 1, size: [0.03, 0.08], life: [0.4, 1.2], gravity: 6, stretch: 0.05, intensity: 4 });
        break;
      }
    }
  }

  // ---------------------------------------------------------------- projéteis

  private projDef(p: ProjectileState): ProjectileDef | undefined {
    const m = this.defs[p.owner].moves[p.moveId];
    return p.kind === 'c' ? m?.projectile?.child : m?.projectile;
  }

  private createProjectile(p: ProjectileState, d: ProjectileDef): ProjVisual {
    const c = elementColor(p.element);
    const g = new THREE.Group();
    const vfx = d.vfx ?? p.behavior;
    const scale = d.scale ?? 1;
    let update: ProjVisual['update'] = () => {};
    const sparks = this.sparks;
    const shellMats: THREE.ShaderMaterial[] = [];
    const orb = (r: number, intensity = 4) => {
      const core = new THREE.Mesh(new THREE.IcosahedronGeometry(r * 0.55, 2), glowMaterial(c.clone().lerp(new THREE.Color(1, 1, 1), 0.5), intensity));
      const shellM = fresnelMaterial(c, 3, 1.8);
      shellMats.push(shellM);
      const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 3), shellM);
      g.add(core, shell);
    };
    switch (p.behavior) {
      case 'linear':
      case 'arc':
      case 'rain': {
        if (vfx.includes('kunai')) {
          const blade = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.4, 4), glowMaterial(c, 3));
          blade.rotation.z = -Math.PI / 2;
          g.add(blade);
        } else orb(0.24 * scale);
        update = (pp, dt) => {
          g.rotation.x += dt * 6;
          if (Math.random() < 0.9) sparks.emit({ pos: g.position, count: 2, color: c, speed: [0.2, 1], spread: 1, size: [0.04 * scale, 0.1 * scale], life: [0.15, 0.35], jitter: 0.15 * scale, intensity: 2.5 });
          if (pp.behavior === 'rain') g.scale.setScalar(1 + Math.sin(this.time * 20) * 0.08);
        };
        break;
      }
      case 'ground': {
        const beast = vfx.includes('Wolf') || vfx.includes('Beast');
        if (beast) {
          const m = glowMaterial(c, 2.4, 0.9);
          const body = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), m); body.scale.set(1.6, 0.8, 0.8);
          const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), m); head.position.set(0.5, 0.18, 0); head.scale.set(1.4, 0.9, 0.9);
          const earL = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 6), m); earL.position.set(0.48, 0.38, 0.08);
          const earR = earL.clone(); earR.position.z = -0.08;
          const tail = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.5, 8), m); tail.position.set(-0.55, 0.12, 0); tail.rotation.z = Math.PI / 2 + 0.6;
          g.add(body, head, earL, earR, tail);
          const shellM = fresnelMaterial(c, 2, 1.5); shellMats.push(shellM);
          const aura = new THREE.Mesh(new THREE.SphereGeometry(0.62, 16, 12), shellM); aura.scale.set(1.5, 0.9, 0.9);
          g.add(aura);
          update = (pp, dt) => {
            void dt;
            g.position.y = 0.45 + Math.abs(Math.sin(this.time * 14)) * 0.18;
            g.scale.x = pp.facing;
            sparks.emit({ pos: g.position, count: 2, color: c, speed: [0.3, 1.2], spread: 1, size: [0.05, 0.12], life: [0.2, 0.5], jitter: 0.5, intensity: 2 });
          };
        } else {
          const crescent = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.06, 8, 32, Math.PI), glowMaterial(c, 3.5));
          crescent.rotation.y = Math.PI / 2;
          g.add(crescent);
          const inner = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.03, 6, 32, Math.PI), glowMaterial(new THREE.Color(1, 1, 1), 2.5));
          inner.rotation.y = Math.PI / 2;
          g.add(inner);
          update = (pp) => {
            g.scale.set(pp.facing, 1, 1);
            sparks.emit({ pos: new THREE.Vector3(g.position.x, 0.08, g.position.z), count: 3, color: d.level === 'low' ? new THREE.Color(0.7, 0.55, 0.35) : c, speed: [0.5, 2.5], dir: new THREE.Vector3(0, 1, 0), spread: 0.6, size: [0.04, 0.1], life: [0.2, 0.45], jitter: 0.6, gravity: 6, intensity: d.level === 'low' ? 1 : 2.5 });
          };
        }
        break;
      }
      case 'pillar': {
        const warn = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.55, 40), glowMaterial(c, 2.5, 0.9));
        warn.rotation.x = -Math.PI / 2;
        warn.position.y = 0.02 - d.h / 2;
        const colM = fresnelMaterial(c, 3.5, 1.2); shellMats.push(colM);
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.65, d.h, 24, 1, true), colM);
        const core = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, d.h, 12, 1, true), glowMaterial(c.clone().lerp(new THREE.Color(1, 1, 1), 0.5), 3.5));
        col.visible = core.visible = false;
        g.add(warn, col, core);
        update = (pp) => {
          const delay = d.delay ?? 0;
          const active = pp.age > delay;
          warn.scale.setScalar(active ? 1.4 : 0.6 + (pp.age / Math.max(1, delay)) * 0.8);
          (warn.material as THREE.MeshBasicMaterial).opacity = active ? Math.max(0, 1 - (pp.age - delay) / 20) : 0.5 + Math.sin(this.time * 30) * 0.3;
          col.visible = core.visible = active;
          if (active) {
            const k = Math.min(1, (pp.age - delay) / 4);
            col.scale.set(1, k, 1); core.scale.set(1, k, 1);
            col.position.y = core.position.y = -d.h / 2 + (d.h * k) / 2;
            sparks.emit({ pos: new THREE.Vector3(g.position.x, 0.2, g.position.z), count: 4, color: c, speed: [2, 6], dir: new THREE.Vector3(0, 1, 0), spread: 0.3, size: [0.04, 0.09], life: [0.3, 0.6], jitter: 0.8, intensity: 3 });
          }
        };
        break;
      }
      case 'turret': {
        const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), glowMaterial(c, 3));
        lantern.scale.set(1, 1.3, 1);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.12, 8), new THREE.MeshStandardMaterial({ color: '#3a2418', roughness: 0.6 }));
        cap.position.y = 0.3;
        const shellM = fresnelMaterial(c, 2, 2); shellMats.push(shellM);
        const halo = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), shellM);
        g.add(lantern, cap, halo);
        update = () => {
          g.position.y += Math.sin(this.time * 3) * 0.06;
          if (Math.random() < 0.4) sparks.emit({ pos: g.position, count: 1, color: c, speed: [0.1, 0.6], dir: new THREE.Vector3(0, 1, 0), size: [0.04, 0.08], life: [0.3, 0.6], jitter: 0.3, intensity: 2 });
        };
        break;
      }
      case 'orbit': {
        const orbs: THREE.Mesh[] = [];
        for (let i = 0; i < 3; i++) {
          const o = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 1), glowMaterial(c, 4));
          orbs.push(o);
          g.add(o);
        }
        update = (pp) => {
          orbs.forEach((o, i) => {
            o.visible = i < pp.hitsLeft;
            const a = this.time * 3 + (i / 3) * Math.PI * 2;
            o.position.set(Math.cos(a) * 0.85, Math.sin(a * 2) * 0.3, Math.sin(a) * 0.85);
            o.rotation.y += 0.1;
          });
        };
        break;
      }
      case 'beam': {
        const len = d.w;
        const beamM = new THREE.ShaderMaterial({
          transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
          uniforms: { uC: { value: c.clone() }, uT: { value: 0 }, uA: { value: 0 } },
          vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
          fragmentShader: `uniform vec3 uC; uniform float uT; uniform float uA; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
            void main(){ float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.5);
              float flow = 0.7 + 0.3 * sin(vUv.y * 60.0 - uT * 40.0) * sin(vUv.x * 12.0 + uT * 10.0);
              vec3 col = mix(uC * 2.5, vec3(4.0), edge * edge) * edge * flow;
              gl_FragColor = vec4(col * uA, uA); }`,
        });
        const r = d.h * 0.5;
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.8, len, 24, 1, true), beamM);
        beam.rotation.z = Math.PI / 2;
        const coreB = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.35, r * 0.3, len, 12, 1, true), glowMaterial(new THREE.Color(1, 1, 1), 3.5));
        coreB.rotation.z = Math.PI / 2;
        const muzzle = new THREE.Mesh(new THREE.SphereGeometry(r * 1.3, 16, 12), glowMaterial(c, 3.5));
        muzzle.position.x = -len / 2;
        g.add(beam, coreB, muzzle);
        update = (pp, dt) => {
          beamM.uniforms.uT.value += dt;
          const life = pp.life;
          const k = Math.min(1, pp.age / 4) * Math.min(1, (life - pp.age) / 8);
          beamM.uniforms.uA.value = k;
          beam.scale.set(1 + Math.sin(this.time * 50) * 0.06 * k, 1, 1 + Math.sin(this.time * 50) * 0.06 * k);
          coreB.visible = muzzle.visible = k > 0.05;
          muzzle.position.x = -len / 2 * pp.facing;
          sparks.emit({ pos: new THREE.Vector3(g.position.x + (Math.random() - 0.5) * len, g.position.y, g.position.z), count: 3, color: c, speed: [1, 4], spread: 1, size: [0.04, 0.1], life: [0.15, 0.35], jitter: r, intensity: 3 });
        };
        break;
      }
    }
    const vis: ProjVisual = {
      group: g, kind: vfx, color: c, age: 0,
      update: (pp, dt, t) => { for (const m of shellMats) m.uniforms.uTime.value = t; update(pp, dt, t); },
    };
    this.root.add(g);
    return vis;
  }

  /** Sincroniza os visuais dos projéteis com o estado (interpolando posições). */
  syncProjectiles(s: SimState, prev: SimState | null, alpha: number, dt: number): void {
    const seen = new Set<number>();
    for (const p of s.projectiles) {
      const d = this.projDef(p);
      if (!d) continue;
      seen.add(p.id);
      let vis = this.projectiles.get(p.id);
      if (!vis) { vis = this.createProjectile(p, d); this.projectiles.set(p.id, vis); }
      const pp = prev?.projectiles.find((x) => x.id === p.id);
      const x = pp ? pp.x + (p.x - pp.x) * alpha : p.x;
      const y = pp ? pp.y + (p.y - pp.y) * alpha : p.y;
      const z = pp ? pp.z + (p.z - pp.z) * alpha : p.z;
      vis.group.position.set(x, y, z);
      vis.update(p, dt, this.time);
      if (p.behavior !== 'turret') this.light(vis.group.position, vis.color, 10);
    }
    for (const [id, vis] of this.projectiles) {
      if (seen.has(id)) continue;
      this.root.remove(vis.group);
      vis.group.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose(); });
      this.projectiles.delete(id);
    }
  }

  /** Escudos e auras de energia ligados aos lutadores. */
  syncFighterFx(s: SimState, positions: THREE.Vector3[], dt: number): void {
    s.fighters.forEach((f, i) => {
      const sh = this.shields[i];
      sh.visible = f.shieldHp > 0;
      if (sh.visible) {
        sh.position.copy(positions[i]).setY(positions[i].y + 1.0);
        (sh.material as THREE.ShaderMaterial).uniforms.uTime.value = this.time;
        (sh.material as THREE.ShaderMaterial).uniforms.uOpacity.value = 0.5 + f.shieldHp / 400;
      }
      const c = elementColor(this.defs[i].element);
      const p = positions[i];
      // aura de supremo disponível
      if (f.energy >= 100 && Math.random() < dt * 30) {
        this.embers.emit({ pos: new THREE.Vector3(p.x, p.y + 0.2, p.z), count: 1, color: c, speed: [0.6, 1.6], dir: new THREE.Vector3(0, 1, 0), spread: 0.25, size: [0.03, 0.06], life: [0.4, 0.9], jitter: 0.6, gravity: -1, intensity: 2.5 });
      }
      if ((f.state === 'special' || f.state === 'ultimate') && Math.random() < dt * 60) {
        this.sparks.emit({ pos: new THREE.Vector3(p.x, p.y + 0.9, p.z), count: 2, color: c, speed: [0.5, 2], spread: 1, size: [0.03, 0.07], life: [0.2, 0.5], jitter: 0.8, intensity: 3 });
      }
      if (f.hasteTime > 0 && Math.random() < dt * 20) {
        this.sparks.emit({ pos: new THREE.Vector3(p.x, p.y + 1, p.z), count: 1, color: new THREE.Color('#5ef2ff'), speed: [2, 3], dir: new THREE.Vector3(-f.facing, 0, 0), spread: 0.1, size: [0.02, 0.03], life: [0.2, 0.3], jitter: 1, stretch: 0.08, intensity: 2 });
      }
      if (f.powerTime > 0 && Math.random() < dt * 25) {
        this.embers.emit({ pos: new THREE.Vector3(p.x, p.y + 0.2, p.z), count: 1, color: new THREE.Color('#ff4d2e'), speed: [1, 2], dir: new THREE.Vector3(0, 1, 0), spread: 0.2, size: [0.04, 0.07], life: [0.3, 0.6], jitter: 0.7, intensity: 2.5 });
      }
    });
  }

  update(dt: number): void {
    this.time += dt;
    this.sparks.update(dt);
    this.embers.update(dt);
    this.rings = this.rings.filter((r) => {
      r.t += dt;
      const k = r.t / r.dur;
      if (k >= 1) { this.root.remove(r.mesh); (r.mesh.material as THREE.Material).dispose(); return false; }
      r.mesh.scale.setScalar(0.2 + r.scale * (1 - Math.pow(1 - k, 3)));
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - k;
      return true;
    });
    this.flashes = this.flashes.filter((f) => {
      f.t += dt;
      const k = f.t / f.dur;
      if (k >= 1) { this.root.remove(f.mesh); (f.mesh.material as THREE.Material).dispose(); return false; }
      f.mesh.scale.setScalar(f.size * (0.6 + k * 0.6));
      (f.mesh.material as THREE.ShaderMaterial).uniforms.uA.value = 1 - k;
      return true;
    });
    for (const l of this.lights) l.intensity *= Math.pow(0.0005, dt);
  }

  dispose(): void {
    this.sparks.dispose();
    this.embers.dispose();
    this.root.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose?.(); });
  }
}
