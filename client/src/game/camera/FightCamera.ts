import * as THREE from 'three';
import type { SimState } from '@arena-zero/shared';

/**
 * Câmera lateral de luta: segue o ponto médio, ajusta a distância pela separação dos lutadores,
 * suaviza com mola crítica, treme de forma controlada e executa enquadramentos cinematográficos
 * (introdução, ativação e sequência do golpe supremo, nocaute).
 */
export class FightCamera {
  readonly camera: THREE.PerspectiveCamera;
  private pos = new THREE.Vector3(0, 1.6, 8);
  private vel = new THREE.Vector3();
  private look = new THREE.Vector3(0, 1.1, 0);
  private lookVel = new THREE.Vector3();
  private trauma = 0;
  private time = 0;
  private cine: { kind: 'ult' | 'cinematic' | 'ko' | 'intro'; owner: number; t: number; dur: number; style?: string } | null = null;
  shakeScale = 1;
  /** distância extra (telas estreitas/celular deixam espaço para a interface) */
  extraDistance = 0;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(38, aspect, 0.1, 600);
    this.camera.position.copy(this.pos);
  }

  shake(amount: number): void { this.trauma = Math.min(1, this.trauma + amount); }

  startCinematic(kind: 'ult' | 'cinematic' | 'ko' | 'intro', owner: number, dur: number, style?: string): void {
    this.cine = { kind, owner, t: 0, dur, style };
  }

  get inCinematic(): boolean { return this.cine !== null; }

  /** suavização exponencial independente de FPS (estável mesmo com quedas de frame) */
  private spring(cur: THREE.Vector3, vel: THREE.Vector3, target: THREE.Vector3, omega: number, dt: number): void {
    void vel;
    cur.lerp(target, 1 - Math.exp(-omega * dt));
  }

  update(s: SimState, positions: THREE.Vector3[], dt: number, portrait: boolean): void {
    this.time += dt;
    const [a, b] = positions;
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const sep = Math.abs(a.x - b.x);
    const airborne = Math.max(a.y, b.y);
    let targetPos: THREE.Vector3;
    let targetLook: THREE.Vector3;
    let omega = 5.5;
    let fov = 38;

    const dist = THREE.MathUtils.clamp(4.6 + sep * 0.62, 5.2, 10.6) + this.extraDistance + (portrait ? 3 : 0);
    targetPos = new THREE.Vector3(THREE.MathUtils.clamp(mid.x, -6.5, 6.5), 1.55 + airborne * 0.35 + sep * 0.05, mid.z * 0.5 + dist);
    targetLook = new THREE.Vector3(targetPos.x, 1.05 + airborne * 0.45, mid.z * 0.6);

    if (this.cine) {
      const c = this.cine;
      c.t += dt;
      const k = Math.min(1, c.t / c.dur);
      const f = positions[c.owner] ?? mid;
      const other = positions[1 - c.owner] ?? mid;
      const side = f.x <= other.x ? 1 : -1;
      if (c.kind === 'intro') {
        const who = c.t < c.dur / 2 ? 0 : 1;
        const p = positions[who];
        const kk = (c.t % (c.dur / 2)) / (c.dur / 2);
        const s2 = who === 0 ? -1 : 1;
        targetPos = new THREE.Vector3(p.x + s2 * (1.8 - kk * 0.6), 1.3 + kk * 0.3, 2.6 - kk * 0.4);
        targetLook = new THREE.Vector3(p.x, 1.25, p.z);
        omega = 9;
        fov = 32;
      } else if (c.kind === 'ult') {
        // close dramático no rosto do lutador durante a ativação
        targetPos = new THREE.Vector3(f.x + side * (1.1 + k * 0.4), 1.45, f.z + 1.6 - k * 0.3);
        targetLook = new THREE.Vector3(f.x, 1.35, f.z);
        omega = 12;
        fov = 30 - k * 4;
      } else if (c.kind === 'cinematic') {
        const ang = k * Math.PI * (c.style === 'slash' ? 0.9 : 1.4) - Math.PI * 0.35;
        const r = c.style === 'slam' ? 4.2 : 3.2;
        const center = f.clone().lerp(other, 0.5);
        targetPos = new THREE.Vector3(center.x + Math.sin(ang) * r * side, 1.1 + Math.sin(k * Math.PI) * (c.style === 'slam' ? 1.8 : 0.6), center.z + Math.cos(ang) * r);
        targetLook = new THREE.Vector3(center.x, 1.1 + (c.style === 'slam' ? 0.4 : 0), center.z);
        omega = 6;
        fov = 34;
      } else if (c.kind === 'ko') {
        const center = other.clone();
        targetPos = new THREE.Vector3(center.x + side * 2.4, 0.9 + k * 0.6, center.z + 3.2 - k * 0.6);
        targetLook = new THREE.Vector3(center.x, 0.6, center.z);
        omega = 3.2;
        fov = 32;
      }
      if (c.t >= c.dur) this.cine = null;
    }
    void s;

    this.spring(this.pos, this.vel, targetPos, omega, dt);
    this.spring(this.look, this.lookVel, targetLook, omega * 1.2, dt);
    this.camera.fov += (fov - this.camera.fov) * Math.min(1, dt * 6);
    this.camera.updateProjectionMatrix();

    // tremor baseado em trauma (ruído suave)
    this.trauma = Math.max(0, this.trauma - dt * 1.8);
    const sh = this.trauma * this.trauma * 0.18 * this.shakeScale;
    const t = this.time * 38;
    const off = new THREE.Vector3(Math.sin(t * 1.1) * Math.cos(t * 0.7), Math.sin(t * 1.3 + 2), 0).multiplyScalar(sh);
    this.camera.position.copy(this.pos).add(off);
    this.camera.lookAt(this.look.clone().add(off.multiplyScalar(0.5)));
    this.camera.rotation.z += Math.sin(t * 0.9) * sh * 0.08;
  }

  snap(positions: THREE.Vector3[]): void {
    const mid = positions[0].clone().add(positions[1]).multiplyScalar(0.5);
    this.pos.set(mid.x, 1.6, 8.5 + this.extraDistance);
    this.look.set(mid.x, 1.05, 0);
    this.vel.set(0, 0, 0);
    this.lookVel.set(0, 0, 0);
  }
}
