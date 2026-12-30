import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import type { AppearanceConfig, ClassId } from '@arena-zero/shared';
import { POSE_BONES, type Pose } from '../animations/poses';
import { createRimUniforms, type RimUniforms } from '../engine/materials';
import type { ModelOptions } from './CharacterModel';
import type { WeaponBuild } from './equipment';
import type { Expression } from './face';
import type { FighterModel } from './ModelLibrary';
import { buildRig, proportions, type BoneName, type Rig } from './skeleton';

/** Ossos do esqueleto do jogo que um GLB pode fornecer (as cadeias de cabelo/capa são opcionais). */
const MAPPED = [
  'hips', 'spine', 'chest', 'neck', 'head',
  'shoulderL', 'upperArmL', 'forearmL', 'handL', 'shoulderR', 'upperArmR', 'forearmR', 'handR',
  'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR',
] as const satisfies readonly BoneName[];
type Mapped = (typeof MAPPED)[number];

const REQUIRED: Mapped[] = ['hips', 'head', 'upperArmL', 'forearmL', 'upperArmR', 'forearmR', 'thighL', 'shinL', 'thighR', 'shinR'];

/** Filho usado para medir a direção de repouso de cada osso (alinhamento de pose T/A). */
const CHILD: Partial<Record<Mapped, Mapped>> = {
  spine: 'chest', chest: 'neck', neck: 'head',
  shoulderL: 'upperArmL', upperArmL: 'forearmL', forearmL: 'handL',
  shoulderR: 'upperArmR', upperArmR: 'forearmR', forearmR: 'handR',
  thighL: 'shinL', shinL: 'footL', thighR: 'shinR', shinR: 'footR',
};

/**
 * Nomes aceitos (já normalizados: minúsculas, sem "mixamorig", sem separadores).
 * Cobre o padrão do jogo, Mixamo, humanoide Unity/VRM, J_Bip (VRoid) e Rigify simples.
 */
function aliases(b: Mapped): string[] {
  const side = b.endsWith('L') ? 'l' : b.endsWith('R') ? 'r' : '';
  const word = side === 'l' ? 'left' : 'right';
  const base = side ? b.slice(0, -1).toLowerCase() : b.toLowerCase();
  const sided = (names: string[]) => names.flatMap((n) => [`${n}${side}`, `${word}${n}`, `${side}${n}`, `jbip${side}${n}`]);
  switch (base) {
    case 'hips': return ['hips', 'pelvis', 'hip', 'jbipchips'];
    case 'spine': return ['spine', 'spine01', 'abdomen', 'jbipcspine'];
    case 'chest': return ['chest', 'spine2', 'upperchest', 'spine02', 'spine1', 'jbipcchest', 'jbipcupperchest'];
    case 'neck': return ['neck', 'neck01', 'jbipcneck'];
    case 'head': return ['head', 'jbipchead'];
    case 'shoulder': return sided(['shoulder', 'clavicle']);
    case 'upperarm': return sided(['upperarm', 'arm']);
    case 'forearm': return sided(['forearm', 'lowerarm']);
    case 'hand': return sided(['hand']);
    case 'thigh': return sided(['thigh', 'upleg', 'upperleg']);
    case 'shin': return sided(['shin', 'leg', 'lowerleg', 'calf']);
    case 'foot': return sided(['foot']);
    default: return [base];
  }
}

const normalize = (n: string) => n.toLowerCase().replace(/^mixamorig\d*/, '').replace(/^(def|org|mch)[-_]/, '').replace(/[\s_.:\-]/g, '');

const EXPRESSION_MORPHS: Record<Expression, string[]> = {
  neutral: [],
  fierce: ['angry', 'fierce', 'fun'],
  hurt: ['sorrow', 'sad', 'hurt', 'pain'],
  ko: ['ko', 'dead', 'eyesclosed', 'blink'],
  happy: ['happy', 'joy', 'smile'],
};

/**
 * Personagem a partir de um GLB com esqueleto humanoide.
 *
 * As poses do jogo são definidas no esqueleto procedural (repouso com rotação zero e braços
 * para baixo). Para dirigir um esqueleto qualquer, cada quadro: aplica a pose num esqueleto
 * procedural invisível, lê a rotação de mundo de cada osso (que é o próprio delta, pois o
 * repouso é identidade) e aplica ao osso equivalente do GLB por cima da sua rotação de repouso,
 * já corrigida para a direção de repouso do jogo (pose T vira braços para baixo).
 */
export class GlbCharacterModel implements FighterModel {
  readonly kind = 'glb' as const;
  readonly group = new THREE.Group();
  readonly pivot = new THREE.Group();
  readonly container = new THREE.Group();
  readonly weapons: WeaponBuild[] = [];
  readonly rim: RimUniforms;
  private readonly proc: Rig;
  private readonly target = new Map<Mapped, THREE.Bone>();
  /** rotação de mundo (espaço do modelo) de repouso do GLB, já alinhada ao repouso do jogo */
  private readonly restAligned = new Map<Mapped, THREE.Quaternion>();
  private readonly order: Mapped[];
  private readonly hipsRestModel = new THREE.Vector3();
  private readonly scaleK: number;
  private readonly morphMeshes: THREE.Mesh[] = [];
  private readonly materials: THREE.Material[] = [];
  private expression: Expression = 'neutral';
  private readonly height: number;
  private readonly tq = new THREE.Quaternion();
  private readonly tq2 = new THREE.Quaternion();
  private readonly tm = new THREE.Matrix4();
  private readonly tv = new THREE.Vector3();

  constructor(gltf: GLTF, appearance: AppearanceConfig, classId: ClassId, opts: ModelOptions) {
    void classId;
    this.height = appearance.height;
    this.proc = buildRig(proportions(appearance.body, appearance.build, appearance.headSize));
    this.proc.root.updateMatrixWorld(true);
    this.rim = createRimUniforms(appearance.auraColor, 0.18);

    const scene = cloneSkinned(gltf.scene) as THREE.Group;
    this.container.add(scene);
    this.pivot.add(this.container);
    this.group.add(this.pivot);

    // ossos por nome
    const byName = new Map<string, THREE.Bone>();
    scene.traverse((o) => { if ((o as THREE.Bone).isBone) { const k = normalize(o.name); if (!byName.has(k)) byName.set(k, o as THREE.Bone); } });
    for (const b of MAPPED) {
      for (const a of aliases(b)) { const bone = byName.get(a); if (bone && ![...this.target.values()].includes(bone)) { this.target.set(b, bone); break; } }
    }
    const missing = REQUIRED.filter((b) => !this.target.has(b));
    if (missing.length) throw new Error(`ossos obrigatórios ausentes: ${missing.join(', ')}`);

    // malhas: sombras, sem culling por esfera de repouso, rim/flash injetados nos materiais
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = opts.shadows; m.receiveShadow = opts.shadows;
      if ((m as THREE.SkinnedMesh).isSkinnedMesh) m.frustumCulled = false;
      const mats = (Array.isArray(m.material) ? m.material : [m.material]).map((mat) => this.patchMaterial(mat.clone()));
      m.material = Array.isArray(m.material) ? mats : mats[0];
      if (m.morphTargetDictionary) this.morphMeshes.push(m);
    });

    // escala pelo esqueleto (quadril → tornozelo), não pela caixa da malha: cabelo alto, chapéu
    // ou arma não podem encolher o personagem. O grupo aplica depois a altura do personagem.
    const legOf = (hip: THREE.Vector3, foot: THREE.Vector3) => Math.max(1e-4, hip.y - foot.y);
    const tHips = this.modelPos(this.target.get('hips')!, new THREE.Vector3());
    const tFoot = this.target.has('footL') ? this.modelPos(this.target.get('footL')!, new THREE.Vector3())
      : this.modelPos(this.target.get('shinL')!, new THREE.Vector3());
    const pFoot = this.target.has('footL') ? this.proc.bind.footL : this.proc.bind.shinL;
    this.scaleK = legOf(this.proc.bind.hips, pFoot) / legOf(tHips, tFoot);
    this.container.scale.setScalar(this.scaleK);
    // pés no chão: altura do tornozelo igual à do esqueleto do jogo
    scene.position.y += (pFoot.y / this.scaleK) - tFoot.y;
    this.container.updateMatrixWorld(true);

    // ordem pai → filho para compor rotações já atualizadas
    const depth = (o: THREE.Object3D) => { let d = 0; for (let p = o.parent; p; p = p.parent) d++; return d; };
    this.order = [...this.target.keys()].sort((a, b) => depth(this.target.get(a)!) - depth(this.target.get(b)!));

    // repouso alinhado: rotação que leva a direção de repouso do GLB à direção de repouso do jogo
    const procDir = new THREE.Vector3();
    const glbDir = new THREE.Vector3();
    for (const b of this.order) {
      const bone = this.target.get(b)!;
      const rest = this.modelQuat(bone, new THREE.Quaternion());
      const child = CHILD[b];
      const align = new THREE.Quaternion();
      if (child && this.target.has(child)) {
        procDir.copy(this.proc.bind[child]).sub(this.proc.bind[b]).normalize();
        glbDir.copy(this.modelPos(this.target.get(child)!, new THREE.Vector3())).sub(this.modelPos(bone, new THREE.Vector3())).normalize();
        if (glbDir.lengthSq() > 0.5 && procDir.lengthSq() > 0.5) align.setFromUnitVectors(glbDir, procDir);
      }
      this.restAligned.set(b, align.multiply(rest));
    }
    this.modelPos(this.target.get('hips')!, this.hipsRestModel);

    // pontos de arma opcionais (nós "weaponTip" e "weaponBase" no GLB)
    let tip: THREE.Object3D | undefined;
    let base: THREE.Object3D | undefined;
    scene.traverse((o) => { const n = normalize(o.name); if (n === 'weapontip') tip = o; if (n === 'weaponbase') base = o; });
    if (tip && base) this.weapons.push({ object: base.parent ?? base, hand: 'R', tip, base } as WeaponBuild);

    this.group.scale.setScalar(this.height);
    this.setFacing(1);
  }

  /** Injeta rim light e clarão de impacto em materiais padrão do three.js. */
  private patchMaterial(mat: THREE.Material): THREE.Material {
    const rim = this.rim;
    mat.onBeforeCompile = (shader) => {
      const fs = shader.fragmentShader;
      if (!fs.includes('#include <emissivemap_fragment>') || !fs.includes('#include <normal_fragment_begin>') || !fs.includes('vViewPosition')) return;
      shader.uniforms.uRimColor = rim.uRimColor;
      shader.uniforms.uRimStrength = rim.uRimStrength;
      shader.uniforms.uRimPower = rim.uRimPower;
      shader.uniforms.uHitFlash = rim.uHitFlash;
      shader.fragmentShader = 'uniform vec3 uRimColor;\nuniform float uRimStrength;\nuniform float uRimPower;\nuniform float uHitFlash;\n' + shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float azRim = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), uRimPower);
        totalEmissiveRadiance += uRimColor * azRim * uRimStrength + vec3(uHitFlash);`,
      );
    };
    mat.customProgramCacheKey = () => 'az-glb-rim';
    this.materials.push(mat);
    return mat;
  }

  /** Rotação de um objeto no espaço do contêiner (modelo), compondo as rotações locais. */
  private modelQuat(o: THREE.Object3D, out: THREE.Quaternion): THREE.Quaternion {
    out.identity();
    const chain: THREE.Object3D[] = [];
    for (let p: THREE.Object3D | null = o; p && p !== this.container; p = p.parent) chain.push(p);
    for (let i = chain.length - 1; i >= 0; i--) out.multiply(chain[i].quaternion);
    return out;
  }

  private modelMatrix(o: THREE.Object3D, out: THREE.Matrix4): THREE.Matrix4 {
    out.identity();
    const chain: THREE.Object3D[] = [];
    for (let p: THREE.Object3D | null = o; p && p !== this.container; p = p.parent) chain.push(p);
    for (let i = chain.length - 1; i >= 0; i--) { chain[i].updateMatrix(); out.multiply(chain[i].matrix); }
    return out;
  }

  private modelPos(o: THREE.Object3D, out: THREE.Vector3): THREE.Vector3 {
    return out.setFromMatrixPosition(this.modelMatrix(o, this.tm));
  }

  applyPose(p: Pose): void {
    // 1) pose no esqueleto procedural invisível
    const pb = this.proc.bones;
    for (let i = 0; i < POSE_BONES.length; i++) pb[POSE_BONES[i]].rotation.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
    const r = POSE_BONES.length * 3;
    pb.hips.position.set(p[r], this.proc.p.hipsY + p[r + 1], p[r + 2]);
    this.proc.root.updateMatrixWorld(true);

    // 2) rotações: mundo desejado = delta do jogo × repouso alinhado; local = inverso do pai × mundo
    for (const b of this.order) {
      const bone = this.target.get(b)!;
      pb[b].getWorldQuaternion(this.tq).multiply(this.restAligned.get(b)!);
      if (bone.parent && bone.parent !== this.container) this.modelQuat(bone.parent, this.tq2).invert().multiply(this.tq);
      else this.tq2.copy(this.tq);
      bone.quaternion.copy(this.tq2);
    }

    // 3) deslocamento do quadril (agachar, saltos, investidas), convertido para o espaço do pai
    const hips = this.target.get('hips')!;
    this.tv.set(p[r], p[r + 1], p[r + 2]).divideScalar(this.scaleK).add(this.hipsRestModel);
    if (hips.parent && hips.parent !== this.container) this.tv.applyMatrix4(this.modelMatrix(hips.parent, this.tm).invert());
    hips.position.copy(this.tv);
  }

  setFacing(f: number, toCamera = 0.38): void {
    const s = f >= 0 ? 1 : -1;
    const yaw = Math.PI / 2 - toCamera;
    this.pivot.rotation.y = s > 0 ? yaw : -yaw;
    this.pivot.scale.x = s;
  }

  setExpression(e: Expression): void {
    if (e === this.expression || !this.morphMeshes.length) return;
    this.expression = e;
    for (const m of this.morphMeshes) {
      const dict = m.morphTargetDictionary!;
      const inf = m.morphTargetInfluences!;
      inf.fill(0);
      for (const name of EXPRESSION_MORPHS[e]) {
        const key = Object.keys(dict).find((k) => normalize(k) === name);
        if (key !== undefined) { inf[dict[key]] = 1; break; }
      }
    }
  }

  setHitFlash(v: number): void { this.rim.uHitFlash.value = v; }

  setShadows(on: boolean): void { this.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = on; }); }

  /** Modelos importados trazem o próprio traço (ou nenhum): não há contorno extra a esconder. */
  setOutlinesVisible(v: boolean): void { void v; }

  boneWorld(name: BoneName, out = new THREE.Vector3()): THREE.Vector3 {
    const fallback: Partial<Record<BoneName, Mapped>> = { root: 'hips' };
    const key = (this.target.has(name as Mapped) ? name : fallback[name] ?? (name.startsWith('cape') || name.startsWith('scarf') ? 'chest' : 'head')) as Mapped;
    const bone = this.target.get(key) ?? this.target.get('head')!;
    return out.setFromMatrixPosition(bone.matrixWorld);
  }

  update(dt: number, time: number, glow = 0): void {
    void dt; void time; void glow;
    this.group.updateMatrixWorld(true);
  }

  /** Geometrias e texturas pertencem ao GLB em cache (compartilhadas entre clones): só os materiais são próprios. */
  dispose(): void {
    for (const m of this.materials) m.dispose();
    this.group.removeFromParent();
  }
}
