import * as THREE from 'three';
import type { AppearanceConfig, ClassId } from '@arena-zero/shared';
import { createCharacterMaterial, createHairMaterial, createOutlineMaterial, createPropMaterial, createRimUniforms, type RimUniforms } from '../engine/materials';
import { POSE_BONES, type Pose, NB } from '../animations/poses';
import { buildBody, buildFaceGeometry, headCenter, palette, setHeadShape, type Palette } from './body';
import { buildAccessories, buildWeapons, resolveWeapon, type WeaponBuild } from './equipment';
import { faceTextures, type Expression } from './face';
import { buildHair } from './hair';
import { SkinnedBuilder } from './meshBuilder';
import { buildRig, CHAINS, proportions, type BoneName, type Rig } from './skeleton';

interface Spring {
  bones: THREE.Bone[];
  rest: THREE.Vector3[];
  len: number[];
  p: THREE.Vector3[];
  prev: THREE.Vector3[];
  stiffness: number;
  drag: number;
  gravity: number;
  ready: boolean;
}

export interface ModelOptions {
  outlines: boolean;
  fabric: THREE.Texture | null;
  shadows: boolean;
}

const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const tmpM = new THREE.Matrix4();
const tmpM3 = new THREE.Matrix3();
const UP = new THREE.Vector3(0, 1, 0);

/**
 * Personagem 3D procedural completo (modelo + esqueleto + rosto + equipamentos + física secundária).
 * Construído a partir de uma AppearanceConfig; pode ser substituído por GLB no futuro (mesmos nomes de ossos).
 */
export class CharacterModel {
  readonly kind = 'procedural' as const;
  readonly group = new THREE.Group();
  readonly pivot = new THREE.Group();
  readonly rig: Rig;
  readonly body: THREE.SkinnedMesh;
  readonly hair: THREE.SkinnedMesh | null;
  readonly outlines: THREE.Mesh[] = [];
  readonly face: THREE.Mesh;
  readonly weapons: WeaponBuild[];
  readonly rim: RimUniforms;
  readonly palette: Palette;
  readonly height: number;
  private faceMat: THREE.MeshStandardMaterial;
  private faces: ReturnType<typeof faceTextures>;
  private expression: Expression = 'neutral';
  private springs: Spring[] = [];
  private detached: { object: THREE.Object3D; kind: string }[] = [];
  private mats: THREE.Material[] = [];
  private facingSign = 1;
  private glowBase: { mesh: THREE.Mesh; color: THREE.Color }[] = [];

  constructor(readonly appearance: AppearanceConfig, readonly classId: ClassId, opts: ModelOptions) {
    const a = appearance;
    this.palette = palette(a);
    this.height = a.height;
    this.rig = buildRig(proportions(a.body, a.build, a.headSize));
    this.rim = createRimUniforms(a.auraColor, 0.18 + a.auraIntensity * 0.3);

    const bodyB = new SkinnedBuilder(this.rig);
    setHeadShape(a.faceShape);
    buildBody(a, this.rig, bodyB, this.palette);
    const acc = buildAccessories(a, this.rig, bodyB, this.palette);
    const hairB = new SkinnedBuilder(this.rig);
    const hairChains = buildHair(a, this.rig, hairB);

    const bodyMat = createCharacterMaterial(this.rim, opts.fabric);
    const hairMat = createHairMaterial(this.rim);
    const propMat = createPropMaterial(this.rim);
    this.mats.push(bodyMat, hairMat, propMat);

    this.group.add(this.pivot);
    this.pivot.add(this.rig.root);
    this.body = new THREE.SkinnedMesh(bodyB.build(), bodyMat);
    this.body.bind(this.rig.skeleton, new THREE.Matrix4());
    this.body.castShadow = opts.shadows;
    this.body.frustumCulled = false;
    this.pivot.add(this.body);
    this.hair = null;
    if (!hairB.empty) {
      this.hair = new THREE.SkinnedMesh(hairB.build(), hairMat);
      this.hair.bind(this.rig.skeleton, new THREE.Matrix4());
      this.hair.castShadow = opts.shadows;
      this.hair.frustumCulled = false;
      this.pivot.add(this.hair);
    }
    if (opts.outlines) {
      const om = createOutlineMaterial(new THREE.Color(a.primary).multiplyScalar(0.08), 0.0055);
      this.mats.push(om);
      for (const src of [this.body, this.hair]) {
        if (!src) continue;
        const o = new THREE.SkinnedMesh(src.geometry, om);
        o.bind(this.rig.skeleton, new THREE.Matrix4());
        o.frustumCulled = false;
        this.outlines.push(o);
        this.pivot.add(o);
      }
    }

    // rosto (decalque com expressões)
    this.faces = faceTextures(a);
    this.faceMat = new THREE.MeshStandardMaterial({
      map: this.faces.map.neutral, transparent: true, alphaTest: 0.04, depthWrite: false, roughness: 0.6,
      emissive: a.eyeGlow ? new THREE.Color(a.eyeColor).multiplyScalar(2.2) : new THREE.Color(0x000000),
      emissiveMap: a.eyeGlow ? this.faces.glow.neutral : null,
      polygonOffset: true, polygonOffsetFactor: -4,
    });
    this.mats.push(this.faceMat);
    const R = this.rig.p.headR;
    this.face = new THREE.Mesh(buildFaceGeometry(R), this.faceMat);
    this.face.position.copy(headCenter(this.rig));
    this.face.renderOrder = 2;
    this.rig.bones.head.add(this.face);

    // armas
    this.weapons = buildWeapons(resolveWeapon(a, classId), this.palette, propMat);
    for (const w of this.weapons) {
      const bone = w.hand === 'forearmL' ? this.rig.bones.forearmL : w.hand === 'L' ? this.rig.bones.handL : this.rig.bones.handR;
      bone.add(w.object);
      if (w.glow) this.glowBase.push({ mesh: w.glow, color: (w.glow.material as THREE.MeshBasicMaterial).color.clone() });
    }
    for (const d of acc.detached) {
      this.rig.bones[d.bone as BoneName].add(d.object);
      this.detached.push(d);
    }

    // física de molas
    const active = new Set<string>([...acc.chains]);
    for (const hc of hairChains) {
      if (hc[0].startsWith('hair')) active.add('hair');
      if (hc[0].startsWith('twinL')) active.add('twinL');
      if (hc[0].startsWith('twinR')) active.add('twinR');
    }
    for (const ch of CHAINS) {
      if (!active.has(ch.name)) continue;
      const bones = ch.bones.map((n) => this.rig.bones[n]);
      const rest = bones.map((b, i) => (bones[i + 1] ? bones[i + 1].position.clone() : (bones[i].position.clone().normalize().multiplyScalar(0.12).setY(-0.14))));
      this.springs.push({ bones, rest, len: rest.map((r) => r.length()), p: [], prev: [], stiffness: ch.stiffness, drag: ch.drag, gravity: ch.gravity, ready: false });
    }

    this.group.scale.setScalar(this.height);
  }

  /** Aplica uma pose compilada aos ossos. */
  applyPose(p: Pose): void {
    const bones = this.rig.bones;
    for (let i = 0; i < NB; i++) {
      bones[POSE_BONES[i]].rotation.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
    }
    const r = NB * 3;
    const hips = bones.hips;
    hips.position.set(p[r], this.rig.p.hipsY + p[r + 1], p[r + 2]);
  }

  /** Orientação lateral (espelha o modelo quando olha para a esquerda). Inclina para a câmera. */
  setFacing(f: number, toCamera = 0.38): void {
    this.facingSign = f >= 0 ? 1 : -1;
    const yaw = Math.PI / 2 - toCamera;
    this.pivot.rotation.y = this.facingSign > 0 ? yaw : -yaw;
    this.pivot.scale.x = this.facingSign;
  }

  setExpression(e: Expression): void {
    if (e === this.expression) return;
    this.expression = e;
    this.faceMat.map = this.faces.map[e];
    if (this.appearance.eyeGlow) this.faceMat.emissiveMap = this.faces.glow[e];
    this.faceMat.needsUpdate = true;
  }

  setHitFlash(v: number): void { this.rim.uHitFlash.value = v; }

  setRim(color: THREE.ColorRepresentation, strength: number): void {
    this.rim.uRimColor.value.set(color);
    this.rim.uRimStrength.value = strength;
  }

  /** Posição de mundo de um osso (para efeitos). */
  boneWorld(name: BoneName, out = new THREE.Vector3()): THREE.Vector3 {
    return out.setFromMatrixPosition(this.rig.bones[name].matrixWorld);
  }

  update(dt: number, time: number, glow = 0): void {
    this.group.updateMatrixWorld(true);
    this.updateSprings(Math.min(dt, 1 / 30));
    for (const d of this.detached) {
      if (d.kind === 'halo') d.object.rotation.z = time * 0.8;
      if (d.kind === 'orbs') {
        d.object.children.forEach((o) => {
          const ph = (o.userData.phase as number) + time * 1.6;
          o.position.set(Math.cos(ph) * 0.38, 0.1 + Math.sin(ph * 2) * 0.08, Math.sin(ph) * 0.3 - 0.05);
        });
      }
    }
    for (const g of this.glowBase) {
      (g.mesh.material as THREE.MeshBasicMaterial).color.copy(g.color).multiplyScalar(1 + glow * 1.5 + Math.sin(time * 4) * 0.1);
    }
  }

  private updateSprings(dt: number): void {
    const g = -9.8 * this.height;
    for (const s of this.springs) {
      const n = s.bones.length;
      for (const b of s.bones) b.quaternion.identity();
      s.bones[0].parent!.updateMatrixWorld(true);
      // alvos rígidos (sem física) em mundo
      const targets: THREE.Vector3[] = [];
      s.bones[0].updateMatrixWorld(true);
      targets.push(new THREE.Vector3().setFromMatrixPosition(s.bones[0].matrixWorld));
      for (let i = 0; i < n; i++) {
        const t = s.rest[i].clone().applyMatrix4(s.bones[i].matrixWorld);
        targets.push(t);
      }
      if (!s.ready || targets[0].distanceTo(s.p[0] ?? targets[0]) > 1.2) {
        s.p = targets.map((t) => t.clone());
        s.prev = targets.map((t) => t.clone());
        s.ready = true;
      }
      s.p[0].copy(targets[0]);
      s.prev[0].copy(targets[0]);
      const chest = tmpV2.setFromMatrixPosition(this.rig.bones.chest.matrixWorld);
      for (let i = 1; i <= n; i++) {
        const p = s.p[i];
        const vel = tmpV.subVectors(p, s.prev[i]).multiplyScalar(s.drag);
        s.prev[i].copy(p);
        p.add(vel);
        p.y += g * s.gravity * dt * dt * 0.35;
        p.lerp(targets[i], s.stiffness);
        // restrição de comprimento
        const dir = tmpV.subVectors(p, s.p[i - 1]);
        const L = s.len[i - 1] * this.height;
        dir.setLength(L);
        p.copy(s.p[i - 1]).add(dir);
        // colisão simples com o tronco
        const d = p.distanceTo(chest);
        const minD = 0.17 * this.height;
        if (d < minD) p.sub(chest).setLength(minD).add(chest);
      }
      // orienta os ossos para seguir as partículas
      for (let i = 0; i < n; i++) {
        const b = s.bones[i];
        const parent = b.parent!;
        tmpM.copy(parent.matrixWorld).invert();
        tmpM3.setFromMatrix4(tmpM);
        const want = tmpV.subVectors(s.p[i + 1], s.p[i]).applyMatrix3(tmpM3).normalize();
        const rest = s.rest[i].clone().normalize();
        tmpQ.setFromUnitVectors(rest, want);
        b.quaternion.copy(tmpQ);
        b.updateMatrixWorld(true);
      }
    }
    void UP;
  }

  setShadows(on: boolean): void {
    this.body.castShadow = on;
    if (this.hair) this.hair.castShadow = on;
    for (const w of this.weapons) w.object.traverse((o) => { (o as THREE.Mesh).castShadow = on; });
  }

  setOutlinesVisible(v: boolean): void { for (const o of this.outlines) o.visible = v; }

  dispose(): void {
    this.body.geometry.dispose();
    this.hair?.geometry.dispose();
    this.face.geometry.dispose();
    for (const m of this.mats) m.dispose();
    for (const t of Object.values(this.faces.map)) t.dispose();
    for (const t of Object.values(this.faces.glow)) t.dispose();
    for (const w of this.weapons) w.object.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); if (m.material && !this.mats.includes(m.material as THREE.Material)) (m.material as THREE.Material).dispose(); });
    for (const d of this.detached) d.object.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose(); });
  }
}
