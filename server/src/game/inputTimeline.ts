/**
 * Linha do tempo de entradas de um jogador no servidor.
 * Guarda mudanças de entrada indexadas por frame; o valor em um frame F é a última entrada com frame <= F.
 */
export class InputTimeline {
  private entries: [number, number][] = [];
  private last = 0;
  lastFrame = 0;

  /** insere (ou substitui) a entrada de um frame */
  put(frame: number, bits: number): void {
    const e = this.entries;
    let i = e.length;
    while (i > 0 && e[i - 1][0] > frame) i--;
    if (i > 0 && e[i - 1][0] === frame) e[i - 1][1] = bits;
    else e.splice(i, 0, [frame, bits]);
    if (frame > this.lastFrame) this.lastFrame = frame;
    if (e.length > 256) e.splice(0, e.length - 256);
  }

  /** consome o valor no frame F e descarta o que ficou para trás */
  valueAt(frame: number): number {
    const e = this.entries;
    while (e.length && e[0][0] <= frame) {
      this.last = e[0][1];
      e.shift();
    }
    return this.last;
  }

  current(): number { return this.last; }
}
