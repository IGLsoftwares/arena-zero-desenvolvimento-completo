import * as THREE from 'three';

/**
 * Sistema de partículas em pool (CPU) renderizado como billboards instanciados,
 * esticados pela velocidade (faíscas), em HDR aditivo para alimentar o bloom.
 */
export interface EmitOptions {
  pos: THREE.Vector3;
  count: number;
  color: THREE.Color;
  speed: [number, number];
  dir?: THREE.Vector3;
  spread?: number;
  size: [number, number];
  life: [number, number];
  gravity?: number;
  drag?: number;
  stretch?: number;
  intensity?: number;
  /** deslocamento aleatório inicial */
  jitter?: number;
  /** cresce ao longo da vida (fumaça/onda) */
  grow?: number;
}

export class ParticleSystem {
  readonly mesh: THREE.Mesh;
  private max: number;
  private pos: Float32Array;
  private vel: Float32Array;
  private col: Float32Array;
  private data: Float32Array; // size, life, maxLife, stretch
  private extra: Float32Array; // gravity, drag, grow
  private iPos: THREE.InstancedBufferAttribute;
  private iVel: THREE.InstancedBufferAttribute;
  private iCol: THREE.InstancedBufferAttribute;
  private iData: THREE.InstancedBufferAttribute;
  private alive = 0;
  density = 1;

  constructor(max = 3000, blending: THREE.Blending = THREE.AdditiveBlending) {
    this.max = max;
    const quad = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = quad.index;
    geo.setAttribute('position', quad.getAttribute('position'));
    geo.setAttribute('uv', quad.getAttribute('uv'));
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4);
    this.data = new Float32Array(max * 4);
    this.extra = new Float32Array(max * 3);
    this.iPos = new THREE.InstancedBufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.iVel = new THREE.InstancedBufferAttribute(this.vel, 3).setUsage(THREE.DynamicDrawUsage);
    this.iCol = new THREE.InstancedBufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage);
    this.iData = new THREE.InstancedBufferAttribute(this.data, 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iPos', this.iPos);
    geo.setAttribute('iVel', this.iVel);
    geo.setAttribute('iCol', this.iCol);
    geo.setAttribute('iData', this.iData);
    geo.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending,
      vertexShader: `
        attribute vec3 iPos; attribute vec3 iVel; attribute vec4 iCol; attribute vec4 iData;
        varying vec2 vUv; varying vec4 vC;
        void main(){
          float life = iData.y / max(iData.z, 0.0001);
          float size = iData.x * (0.3 + 0.7 * life);
          vec4 mv = viewMatrix * vec4(iPos, 1.0);
          vec3 vv = (viewMatrix * vec4(iVel, 0.0)).xyz;
          vec2 dir = length(vv.xy) > 0.0001 ? normalize(vv.xy) : vec2(0.0, 1.0);
          vec2 nrm = vec2(-dir.y, dir.x);
          float st = 1.0 + length(vv.xy) * iData.w;
          vec2 q = position.x * nrm * size + position.y * dir * size * st;
          mv.xy += q;
          vUv = uv; vC = vec4(iCol.rgb, iCol.a * smoothstep(0.0, 0.25, life));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying vec2 vUv; varying vec4 vC;
        void main(){ vec2 d = vUv - 0.5; float a = 1.0 - smoothstep(0.0, 0.5, length(d)); a *= a; gl_FragColor = vec4(vC.rgb * a * vC.a, vC.a * a); }`,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
  }

  emit(o: EmitOptions): void {
    const n = Math.max(1, Math.round(o.count * this.density));
    const dir = o.dir ?? new THREE.Vector3(0, 1, 0);
    const spread = o.spread ?? 1;
    const inten = o.intensity ?? 1;
    for (let k = 0; k < n; k++) {
      if (this.alive >= this.max) return;
      const i = this.alive++;
      const j = o.jitter ?? 0;
      this.pos[i * 3] = o.pos.x + (Math.random() - 0.5) * j;
      this.pos[i * 3 + 1] = o.pos.y + (Math.random() - 0.5) * j;
      this.pos[i * 3 + 2] = o.pos.z + (Math.random() - 0.5) * j;
      const r = new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize();
      const v = dir.clone().normalize().lerp(r, spread).normalize().multiplyScalar(o.speed[0] + Math.random() * (o.speed[1] - o.speed[0]));
      this.vel[i * 3] = v.x; this.vel[i * 3 + 1] = v.y; this.vel[i * 3 + 2] = v.z;
      this.col[i * 4] = o.color.r * inten; this.col[i * 4 + 1] = o.color.g * inten; this.col[i * 4 + 2] = o.color.b * inten; this.col[i * 4 + 3] = 1;
      const life = o.life[0] + Math.random() * (o.life[1] - o.life[0]);
      this.data[i * 4] = o.size[0] + Math.random() * (o.size[1] - o.size[0]);
      this.data[i * 4 + 1] = life;
      this.data[i * 4 + 2] = life;
      this.data[i * 4 + 3] = o.stretch ?? 0;
      this.extra[i * 3] = o.gravity ?? 0;
      this.extra[i * 3 + 1] = o.drag ?? 0.9;
      this.extra[i * 3 + 2] = o.grow ?? 0;
    }
  }

  update(dt: number): void {
    let i = 0;
    while (i < this.alive) {
      this.data[i * 4 + 1] -= dt;
      if (this.data[i * 4 + 1] <= 0) {
        // remove trocando com o último
        const last = --this.alive;
        if (i !== last) {
          this.pos.copyWithin(i * 3, last * 3, last * 3 + 3);
          this.vel.copyWithin(i * 3, last * 3, last * 3 + 3);
          this.col.copyWithin(i * 4, last * 4, last * 4 + 4);
          this.data.copyWithin(i * 4, last * 4, last * 4 + 4);
          this.extra.copyWithin(i * 3, last * 3, last * 3 + 3);
        }
        continue;
      }
      const drag = Math.pow(this.extra[i * 3 + 1], dt * 60);
      this.vel[i * 3] *= drag;
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * drag - this.extra[i * 3] * dt;
      this.vel[i * 3 + 2] *= drag;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.data[i * 4] += this.extra[i * 3 + 2] * dt;
      if (this.pos[i * 3 + 1] < 0.01 && this.vel[i * 3 + 1] < 0) { this.pos[i * 3 + 1] = 0.01; this.vel[i * 3 + 1] *= -0.35; }
      i++;
    }
    const g = this.mesh.geometry as THREE.InstancedBufferGeometry;
    g.instanceCount = this.alive;
    this.iPos.needsUpdate = true; this.iVel.needsUpdate = true; this.iCol.needsUpdate = true; this.iData.needsUpdate = true;
    this.iPos.addUpdateRange(0, this.alive * 3);
    this.iVel.addUpdateRange(0, this.alive * 3);
    this.iCol.addUpdateRange(0, this.alive * 4);
    this.iData.addUpdateRange(0, this.alive * 4);
  }

  clear(): void { this.alive = 0; }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

/** Fita de rastro (corte de espada / golpe) a partir de dois pontos por frame. */
export class Trail {
  readonly mesh: THREE.Mesh;
  private points: { a: THREE.Vector3; b: THREE.Vector3; t: number }[] = [];
  private geo: THREE.BufferGeometry;
  private posAttr: THREE.BufferAttribute;
  private alphaAttr: THREE.BufferAttribute;
  private readonly n: number;
  active = false;

  constructor(color: THREE.Color, segments = 16) {
    this.n = segments;
    this.geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(new Float32Array(segments * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.alphaAttr = new THREE.BufferAttribute(new Float32Array(segments * 2), 1).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', this.posAttr);
    this.geo.setAttribute('alpha', this.alphaAttr);
    const idx: number[] = [];
    for (let i = 0; i < segments - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    this.geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uColor: { value: color.clone().multiplyScalar(3) } },
      vertexShader: 'attribute float alpha; varying float vA; void main(){ vA = alpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 uColor; varying float vA; void main(){ gl_FragColor = vec4(uColor * vA, vA); }',
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
  }

  setColor(c: THREE.Color): void { ((this.mesh.material as THREE.ShaderMaterial).uniforms.uColor.value as THREE.Color).copy(c).multiplyScalar(3); }

  push(a: THREE.Vector3, b: THREE.Vector3): void {
    this.points.unshift({ a: a.clone(), b: b.clone(), t: 0 });
    if (this.points.length > this.n) this.points.pop();
  }

  update(dt: number): void {
    for (const p of this.points) p.t += dt;
    this.points = this.points.filter((p) => p.t < 0.16);
    const pa = this.posAttr.array as Float32Array;
    const al = this.alphaAttr.array as Float32Array;
    for (let i = 0; i < this.n; i++) {
      const p = this.points[Math.min(i, this.points.length - 1)];
      if (!p) { al[i * 2] = al[i * 2 + 1] = 0; continue; }
      pa.set([p.a.x, p.a.y, p.a.z], i * 6);
      pa.set([p.b.x, p.b.y, p.b.z], i * 6 + 3);
      const fade = i < this.points.length ? (1 - i / this.n) * (1 - p.t / 0.16) : 0;
      al[i * 2] = fade * 0.15;
      al[i * 2 + 1] = fade;
    }
    this.posAttr.needsUpdate = true;
    this.alphaAttr.needsUpdate = true;
    this.mesh.visible = this.points.length > 1;
  }

  dispose(): void { this.geo.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
