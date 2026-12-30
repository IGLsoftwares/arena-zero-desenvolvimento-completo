import * as THREE from 'three';

/**
 * Materiais compartilhados.
 * - Material "uber" de personagem: um único draw call para corpo/roupas/acessórios.
 *   O atributo de vértice `surface` define o tipo de superfície PBR:
 *   0 pele · 1 tecido · 2 couro · 3 metal · 4 emissivo · 5 tecido brilhante.
 * - Rim light (contorno de luz estilo anime) e contorno por casco invertido.
 */
export const SURF = { SKIN: 0, CLOTH: 1, LEATHER: 2, METAL: 3, EMISSIVE: 4, SILK: 5, RUBBER: 6 } as const;

export interface RimUniforms {
  uRimColor: { value: THREE.Color };
  uRimStrength: { value: number };
  uRimPower: { value: number };
  uEmissiveBoost: { value: number };
  uHitFlash: { value: number };
}

export function createRimUniforms(color: THREE.ColorRepresentation, strength = 0.8): RimUniforms {
  return {
    uRimColor: { value: new THREE.Color(color) },
    uRimStrength: { value: strength },
    uRimPower: { value: 3.2 },
    uEmissiveBoost: { value: 1.8 },
    uHitFlash: { value: 0 },
  };
}

const RIM_DECL = `
uniform vec3 uRimColor;
uniform float uRimStrength;
uniform float uRimPower;
uniform float uEmissiveBoost;
uniform float uHitFlash;`;

const RIM_APPLY = `
{
  vec3 Vr = normalize(vViewPosition);
  float rim = pow(1.0 - clamp(dot(normal, Vr), 0.0, 1.0), uRimPower);
  outgoingLight += uRimColor * rim * uRimStrength;
  outgoingLight = mix(outgoingLight, vec3(3.0, 2.8, 2.6), uHitFlash);
}
#include <opaque_fragment>`;

export function createCharacterMaterial(rim: RimUniforms, fabric: THREE.Texture | null): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.6,
    metalness: 0,
    sheen: 0.35,
    sheenRoughness: 0.55,
    sheenColor: new THREE.Color(1, 0.92, 0.88),
    clearcoat: 0,
    normalMap: fabric,
    normalScale: new THREE.Vector2(0.6, 0.6),
    envMapIntensity: 1,
  });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, rim);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float surface;\nvarying float vSurface;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurface = surface;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vSurface;${RIM_DECL}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
float sId = floor(vSurface + 0.5);
roughnessFactor = sId < 0.5 ? 0.5 : sId < 1.5 ? 0.86 : sId < 2.5 ? 0.42 : sId < 3.5 ? 0.24 : sId < 4.5 ? 0.35 : sId < 5.5 ? 0.3 : 0.62;`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
metalnessFactor = (sId > 2.5 && sId < 3.5) ? 0.95 : 0.0;`)
      .replace('mapN.xy *= normalScale;', 'mapN.xy *= normalScale * ((sId > 0.5 && sId < 2.5) || (sId > 4.5 && sId < 5.5) ? 1.0 : sId > 5.5 ? 0.35 : 0.12);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
if (sId > 3.5 && sId < 4.5) totalEmissiveRadiance += diffuseColor.rgb * uEmissiveBoost;`)
      .replace('#include <opaque_fragment>', RIM_APPLY);
  };
  mat.customProgramCacheKey = () => `char-uber-${fabric ? 1 : 0}`;
  return mat;
}

/** Cabelo: anisotropia + gradiente por cor de vértice + rim. */
export function createHairMaterial(rim: RimUniforms): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    // sem anisotropia: as mechas não têm UV (tangentes degeneradas gerariam NaN)
    vertexColors: true, roughness: 0.4, metalness: 0, sheen: 0.7, sheenRoughness: 0.35,
    sheenColor: new THREE.Color(1, 1, 1), clearcoat: 0.25, clearcoatRoughness: 0.4, side: THREE.DoubleSide,
  });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, rim);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${RIM_DECL}`)
      .replace('#include <opaque_fragment>', RIM_APPLY);
  };
  mat.customProgramCacheKey = () => 'char-hair';
  return mat;
}

/** Material para armas e objetos presos aos ossos (não skinned). */
export function createPropMaterial(rim: RimUniforms): THREE.MeshPhysicalMaterial {
  const mat = createCharacterMaterial(rim, null);
  mat.customProgramCacheKey = () => 'char-prop';
  return mat;
}

/** Contorno anime por casco invertido (funciona com e sem skinning). */
export function createOutlineMaterial(color: THREE.ColorRepresentation, thickness = 0.011): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  const u = { uOutline: { value: thickness } };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uOutline;')
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
#ifdef USE_SKINNING
  transformed += normalize(objectNormal) * uOutline;
#else
  transformed += normalize(normal) * uOutline;
#endif`);
  };
  mat.customProgramCacheKey = () => 'outline';
  mat.userData.outline = u;
  return mat;
}

/** Material aditivo HDR para efeitos (energia, brilhos). */
export function glowMaterial(color: THREE.ColorRepresentation, intensity = 3, opacity = 1): THREE.MeshBasicMaterial {
  const c = new THREE.Color(color).multiplyScalar(intensity);
  return new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
}

/** Material com Fresnel aditivo (cascas de projéteis, escudos, auras). */
export function fresnelMaterial(color: THREE.ColorRepresentation, intensity = 2.5, power = 2.2): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uIntensity: { value: intensity }, uPower: { value: power }, uTime: { value: 0 }, uOpacity: { value: 1 } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); vP = position; gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uIntensity; uniform float uPower; uniform float uTime; uniform float uOpacity;
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), uPower);
        float n = 0.75 + 0.25 * sin(vP.y * 14.0 + uTime * 6.0) * sin(vP.x * 11.0 - uTime * 4.0);
        gl_FragColor = vec4(uColor * uIntensity * (f * n + 0.08), (f + 0.05) * uOpacity); }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
}
