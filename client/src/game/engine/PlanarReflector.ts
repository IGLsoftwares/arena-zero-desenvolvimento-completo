import * as THREE from 'three';

/** Camada para objetos pesados (vegetação instanciada etc.) que só refletem em qualidade alta. */
export const LAYER_DETAIL = 3;

/**
 * Reflexo planar real: renderiza a cena a partir de uma câmera espelhada no plano do chão
 * (com plano de corte oblíquo) e injeta o resultado no material PBR do piso, combinado
 * por Fresnel e rugosidade, com distorção pelo mapa normal.
 */
export class PlanarReflector {
  readonly target: THREE.WebGLRenderTarget;
  readonly textureMatrix = new THREE.Matrix4();
  readonly uniforms = {
    tReflect: { value: null as THREE.Texture | null },
    uReflMatrix: { value: this.textureMatrix },
    uReflStrength: { value: 1 },
    uReflDistort: { value: 0.03 },
    uReflBlur: { value: 1 },
  };
  private virtualCamera = new THREE.PerspectiveCamera();
  private plane = new THREE.Plane();
  private normal = new THREE.Vector3();
  private reflectorWorld = new THREE.Vector3();
  private cameraWorld = new THREE.Vector3();
  private rotationMatrix = new THREE.Matrix4();
  private lookAt = new THREE.Vector3();
  private clipPlane = new THREE.Vector4();
  private view = new THREE.Vector3();
  private targetV = new THREE.Vector3();
  private q = new THREE.Vector4();
  enabled = true;
  scale = 0.5;
  reflectAll = true;

  constructor(readonly mesh: THREE.Mesh, scale = 0.5) {
    this.scale = scale;
    this.target = new THREE.WebGLRenderTarget(256, 256, { type: THREE.HalfFloatType, samples: 0 });
    this.target.texture.generateMipmaps = false;
    this.uniforms.tReflect.value = this.target.texture;
  }

  setSize(w: number, h: number): void {
    this.target.setSize(Math.max(64, Math.round(w * this.scale)), Math.max(64, Math.round(h * this.scale)));
  }

  /** Renderiza o reflexo. Deve ser chamado antes do render principal. */
  update(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    if (!this.enabled) return;
    const m = this.mesh;
    this.reflectorWorld.setFromMatrixPosition(m.matrixWorld);
    this.cameraWorld.setFromMatrixPosition(camera.matrixWorld);
    this.rotationMatrix.extractRotation(m.matrixWorld);
    this.normal.set(0, 0, 1).applyMatrix4(this.rotationMatrix);
    this.view.subVectors(this.reflectorWorld, this.cameraWorld);
    if (this.view.dot(this.normal) > 0) return;
    this.view.reflect(this.normal).negate();
    this.view.add(this.reflectorWorld);

    this.rotationMatrix.extractRotation(camera.matrixWorld);
    this.lookAt.set(0, 0, -1).applyMatrix4(this.rotationMatrix).add(this.cameraWorld);
    this.targetV.subVectors(this.reflectorWorld, this.lookAt).reflect(this.normal).negate().add(this.reflectorWorld);

    const vc = this.virtualCamera;
    vc.position.copy(this.view);
    vc.up.set(0, 1, 0).applyMatrix4(this.rotationMatrix).reflect(this.normal);
    vc.lookAt(this.targetV);
    vc.far = camera.far;
    vc.near = camera.near;
    vc.updateMatrixWorld();
    vc.projectionMatrix.copy(camera.projectionMatrix);

    this.textureMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    this.textureMatrix.multiply(vc.projectionMatrix).multiply(vc.matrixWorldInverse).multiply(m.matrixWorld);

    // plano de corte oblíquo (Eric Lengyel)
    this.plane.setFromNormalAndCoplanarPoint(this.normal, this.reflectorWorld);
    this.plane.applyMatrix4(vc.matrixWorldInverse);
    this.clipPlane.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant);
    const p = vc.projectionMatrix;
    this.q.x = (Math.sign(this.clipPlane.x) + p.elements[8]) / p.elements[0];
    this.q.y = (Math.sign(this.clipPlane.y) + p.elements[9]) / p.elements[5];
    this.q.z = -1.0;
    this.q.w = (1.0 + p.elements[10]) / p.elements[14];
    this.clipPlane.multiplyScalar(2.0 / this.clipPlane.dot(this.q));
    p.elements[2] = this.clipPlane.x;
    p.elements[6] = this.clipPlane.y;
    p.elements[10] = this.clipPlane.z + 1.0 - 0.003;
    p.elements[14] = this.clipPlane.w;

    vc.layers.mask = camera.layers.mask;
    if (!this.reflectAll) vc.layers.disable(LAYER_DETAIL);

    m.visible = false;
    const prevTarget = renderer.getRenderTarget();
    const prevXr = renderer.xr.enabled;
    const prevShadow = renderer.shadowMap.autoUpdate;
    renderer.xr.enabled = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.target);
    renderer.state.buffers.depth.setMask(true);
    if (renderer.autoClear === false) renderer.clear();
    renderer.render(scene, vc);
    renderer.xr.enabled = prevXr;
    renderer.shadowMap.autoUpdate = prevShadow;
    renderer.setRenderTarget(prevTarget);
    m.visible = true;
  }

  /** Injeta a amostragem do reflexo em um material PBR existente. */
  patch(mat: THREE.MeshStandardMaterial): void {
    const u = this.uniforms;
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, u);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform mat4 uReflMatrix;\nvarying vec4 vReflCoord;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvReflCoord = uReflMatrix * vec4(transformed, 1.0);');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
uniform sampler2D tReflect;
uniform float uReflStrength;
uniform float uReflDistort;
uniform float uReflBlur;
varying vec4 vReflCoord;`)
        .replace('#include <opaque_fragment>', `
{
  vec2 ruv = vReflCoord.xy / vReflCoord.w;
  ruv += normal.xy * uReflDistort;
  float rough = clamp(roughnessFactor, 0.0, 1.0);
  vec2 texel = 1.0 / vec2(textureSize(tReflect, 0));
  float rad = (1.0 + rough * 10.0) * uReflBlur;
  vec3 refl = texture2D(tReflect, ruv).rgb * 0.4;
  refl += texture2D(tReflect, ruv + vec2( texel.x,  texel.y) * rad).rgb * 0.15;
  refl += texture2D(tReflect, ruv + vec2(-texel.x,  texel.y) * rad).rgb * 0.15;
  refl += texture2D(tReflect, ruv + vec2( texel.x, -texel.y) * rad).rgb * 0.15;
  refl += texture2D(tReflect, ruv + vec2(-texel.x, -texel.y) * rad).rgb * 0.15;
  vec3 V = normalize(vViewPosition);
  float NdV = clamp(dot(normal, V), 0.0, 1.0);
  float fres = 0.04 + 0.96 * pow(1.0 - NdV, 5.0);
  float gloss = pow(1.0 - rough, 2.2);
  outgoingLight += refl * gloss * mix(0.22, 1.0, fres) * uReflStrength;
}
#include <opaque_fragment>`);
    };
    mat.customProgramCacheKey = () => 'planar-reflection';
    mat.needsUpdate = true;
  }

  dispose(): void { this.target.dispose(); }
}
