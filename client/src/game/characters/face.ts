import * as THREE from 'three';
import type { AppearanceConfig } from '@arena-zero/shared';

/**
 * Rosto estilo anime pintado proceduralmente em canvas (olhos grandes, íris em degradê,
 * reflexos, cílios, sobrancelhas, boca e marcas). Gera uma textura por expressão.
 */
export type Expression = 'neutral' | 'fierce' | 'hurt' | 'ko' | 'happy';
export const EXPRESSIONS: Expression[] = ['neutral', 'fierce', 'hurt', 'ko', 'happy'];

const W = 512;
const H = 512;

function shade(hex: string, k: number): string {
  const c = new THREE.Color(hex);
  c.multiplyScalar(k);
  return `#${c.getHexString()}`;
}

function drawEye(g: CanvasRenderingContext2D, a: AppearanceConfig, cx: number, cy: number, side: 1 | -1, ex: Expression, glowOnly: boolean) {
  const style = a.eyeStyle;
  const w = style === 'felino' || style === 'intenso' ? 70 : style === 'gentil' ? 64 : 66;
  const h = style === 'gentil' ? 66 : style === 'sereno' ? 50 : style === 'felino' ? 48 : 58;
  const lash = '#120c10';
  g.save();
  g.translate(cx, cy);
  const tilt = (style === 'felino' ? -0.16 : style === 'intenso' ? -0.12 : style === 'gentil' ? 0.06 : -0.05) * side;
  g.rotate(tilt);

  if (ex === 'ko' || ex === 'happy') {
    if (glowOnly) { g.restore(); return; }
    g.strokeStyle = lash;
    g.lineWidth = 7;
    g.lineCap = 'round';
    g.beginPath();
    if (ex === 'happy') g.arc(0, 10, w * 0.42, Math.PI * 1.15, Math.PI * 1.85);
    else { g.moveTo(-w * 0.4, -6); g.lineTo(w * 0.4, 6); g.moveTo(-w * 0.4, 6); g.lineTo(w * 0.4, -6); }
    g.stroke();
    g.restore();
    return;
  }
  if (ex === 'hurt') {
    if (glowOnly) { g.restore(); return; }
    g.strokeStyle = lash;
    g.lineWidth = 7;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-w * 0.42, -10 * side * 0 - 10); g.lineTo(w * 0.1 * side, 0); g.lineTo(-w * 0.42, 12);
    g.stroke();
    g.restore();
    return;
  }
  const squint = ex === 'fierce' ? 0.78 : 1;
  const eh = h * squint;
  // esclera
  if (!glowOnly) {
    g.fillStyle = '#fbf8f4';
    g.beginPath();
    g.ellipse(0, 0, w / 2, eh / 2, 0, 0, Math.PI * 2);
    g.fill();
  }
  // íris com degradê
  g.save();
  g.beginPath();
  g.ellipse(0, 0, w / 2, eh / 2, 0, 0, Math.PI * 2);
  g.clip();
  const ir = Math.min(w, h) * 0.44;
  const grad = g.createLinearGradient(0, -ir, 0, ir);
  grad.addColorStop(0, shade(a.eyeColor, 0.35));
  grad.addColorStop(0.55, a.eyeColor);
  grad.addColorStop(1, shade(a.eyeColor, 1.6));
  g.fillStyle = glowOnly ? a.eyeColor : grad;
  g.beginPath();
  g.ellipse(side * 3, 4, ir * 0.92, ir * 1.08, 0, 0, Math.PI * 2);
  g.fill();
  if (!glowOnly) {
    g.fillStyle = shade(a.eyeColor, 0.18);
    g.beginPath();
    g.ellipse(side * 3, 6, ir * (style === 'felino' ? 0.18 : 0.38), ir * 0.55, 0, 0, Math.PI * 2);
    g.fill();
    // anel interno
    g.strokeStyle = shade(a.eyeColor, 0.5);
    g.lineWidth = 3;
    g.beginPath();
    g.ellipse(side * 3, 4, ir * 0.92, ir * 1.08, 0, 0, Math.PI * 2);
    g.stroke();
    // reflexos
    g.fillStyle = '#ffffff';
    g.beginPath(); g.ellipse(-side * 10 + 3, -10, 9, 11, 0.3, 0, Math.PI * 2); g.fill();
    g.globalAlpha = 0.8;
    g.beginPath(); g.arc(side * 13, 14, 5, 0, Math.PI * 2); g.fill();
    g.globalAlpha = 1;
    // sombra da pálpebra
    g.fillStyle = 'rgba(40,20,30,0.25)';
    g.fillRect(-w / 2, -eh / 2, w, eh * 0.22);
  }
  g.restore();
  if (glowOnly) { g.restore(); return; }
  // cílio superior grosso
  g.strokeStyle = lash;
  g.lineCap = 'round';
  g.lineWidth = 9;
  g.beginPath();
  g.ellipse(0, 2, w / 2 + 2, eh / 2 + 2, 0, Math.PI * 1.05, Math.PI * 1.95);
  g.stroke();
  // ponta do cílio
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(side * (w / 2 - 2), -eh * 0.18);
  g.lineTo(side * (w / 2 + 12), -eh * 0.38);
  g.stroke();
  // cílio inferior fino
  g.lineWidth = 2.5;
  g.globalAlpha = 0.6;
  g.beginPath();
  g.ellipse(0, 0, w / 2 - 4, eh / 2, 0, Math.PI * 0.2, Math.PI * 0.8);
  g.stroke();
  g.globalAlpha = 1;
  g.restore();
}

function drawBrow(g: CanvasRenderingContext2D, a: AppearanceConfig, cx: number, cy: number, side: 1 | -1, ex: Expression) {
  const thick = a.brows === 'grossas' ? 8 : a.brows === 'finas' ? 4 : 6;
  const angry = ex === 'fierce' ? 0.32 : ex === 'hurt' ? -0.28 : a.brows === 'arqueadas' ? -0.05 : 0.08;
  g.save();
  g.translate(cx, cy);
  g.rotate(angry * side);
  g.strokeStyle = shade(a.hairColor, 0.8);
  g.lineCap = 'round';
  g.lineWidth = thick;
  g.beginPath();
  if (a.brows === 'arqueadas') g.arc(0, 18, 44, Math.PI * 1.25, Math.PI * 1.75);
  else { g.moveTo(-34, 2); g.quadraticCurveTo(0, -6, 34, 0); }
  g.stroke();
  g.restore();
}

function drawMouth(g: CanvasRenderingContext2D, ex: Expression) {
  const cx = W / 2;
  const cy = H * 0.82;
  g.strokeStyle = '#5a2a2a';
  g.fillStyle = '#5a1a22';
  g.lineCap = 'round';
  g.lineWidth = 4;
  g.beginPath();
  switch (ex) {
    case 'fierce':
      g.moveTo(cx - 22, cy - 4); g.quadraticCurveTo(cx, cy + 22, cx + 22, cy - 4); g.closePath(); g.fill();
      g.fillStyle = '#fff'; g.fillRect(cx - 16, cy - 4, 32, 5);
      break;
    case 'hurt':
      g.moveTo(cx - 18, cy + 4); g.lineTo(cx - 6, cy - 3); g.lineTo(cx + 6, cy + 4); g.lineTo(cx + 18, cy - 3); g.stroke();
      break;
    case 'ko':
      g.ellipse(cx, cy + 2, 8, 10, 0, 0, Math.PI * 2); g.fill();
      break;
    case 'happy':
      g.moveTo(cx - 20, cy - 4); g.quadraticCurveTo(cx, cy + 16, cx + 20, cy - 4); g.closePath(); g.fill();
      break;
    default:
      g.moveTo(cx - 12, cy); g.quadraticCurveTo(cx, cy + 4, cx + 12, cy); g.stroke();
  }
}

function drawMarking(g: CanvasRenderingContext2D, a: AppearanceConfig) {
  if (a.marking === 'cicatriz') {
    g.strokeStyle = 'rgba(150,70,70,0.75)';
    g.lineWidth = 4;
    g.beginPath(); g.moveTo(W * 0.68, H * 0.46); g.lineTo(W * 0.78, H * 0.66); g.stroke();
    for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(W * (0.69 + i * 0.03) - 8, H * (0.5 + i * 0.05)); g.lineTo(W * (0.69 + i * 0.03) + 8, H * (0.5 + i * 0.05) - 3); g.stroke(); }
  } else if (a.marking === 'tatuagem') {
    g.strokeStyle = a.accent;
    g.globalAlpha = 0.9;
    g.lineWidth = 3;
    g.beginPath(); g.moveTo(W * 0.5, H * 0.66); g.lineTo(W * 0.5, H * 0.74); g.stroke();
    g.beginPath(); g.arc(W * 0.5, H * 0.63, 6, 0, Math.PI * 2); g.stroke();
    g.globalAlpha = 1;
  } else if (a.marking === 'pintura') {
    g.fillStyle = a.accent;
    g.globalAlpha = 0.85;
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(W / 2 + s * 70, H * 0.6); g.lineTo(W / 2 + s * 150, H * 0.62); g.lineTo(W / 2 + s * 74, H * 0.66); g.closePath(); g.fill();
    }
    g.globalAlpha = 1;
  }
}

export function paintFace(a: AppearanceConfig, ex: Expression, glowOnly = false): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, W, H);
  const eyeY = H * 0.55;
  const dx = W * 0.165;
  if (!glowOnly) {
    // blush suave
    const bl = g.createRadialGradient(W / 2 - dx * 1.2, H * 0.68, 2, W / 2 - dx * 1.2, H * 0.68, 46);
    bl.addColorStop(0, 'rgba(255,120,130,0.22)'); bl.addColorStop(1, 'rgba(255,120,130,0)');
    g.fillStyle = bl; g.fillRect(0, 0, W, H);
    const br = g.createRadialGradient(W / 2 + dx * 1.2, H * 0.68, 2, W / 2 + dx * 1.2, H * 0.68, 46);
    br.addColorStop(0, 'rgba(255,120,130,0.22)'); br.addColorStop(1, 'rgba(255,120,130,0)');
    g.fillStyle = br; g.fillRect(0, 0, W, H);
    drawBrow(g, a, W / 2 - dx, eyeY - 62, -1, ex);
    drawBrow(g, a, W / 2 + dx, eyeY - 62, 1, ex);
    // nariz minimalista
    g.strokeStyle = 'rgba(120,60,50,0.45)';
    g.lineWidth = 3;
    g.beginPath(); g.moveTo(W / 2 + 4, H * 0.68); g.lineTo(W / 2 - 3, H * 0.72); g.stroke();
    drawMouth(g, ex);
    drawMarking(g, a);
  }
  drawEye(g, a, W / 2 - dx, eyeY, -1, ex, glowOnly);
  drawEye(g, a, W / 2 + dx, eyeY, 1, ex, glowOnly);
  return c;
}

export function faceTextures(a: AppearanceConfig): { map: Record<Expression, THREE.Texture>; glow: Record<Expression, THREE.Texture> } {
  const map = {} as Record<Expression, THREE.Texture>;
  const glow = {} as Record<Expression, THREE.Texture>;
  for (const ex of EXPRESSIONS) {
    const t = new THREE.CanvasTexture(paintFace(a, ex));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    map[ex] = t;
    const gt = new THREE.CanvasTexture(paintFace(a, ex, true));
    gt.colorSpace = THREE.SRGBColorSpace;
    glow[ex] = gt;
  }
  return { map, glow };
}
