import { useEffect, useState } from 'react';

/** Detecta retrato em dispositivos de toque (o combate é exclusivamente horizontal). */
export function useLandscapeGuard(): boolean {
  const check = () => {
    const touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    return touch && window.innerHeight > window.innerWidth;
  };
  const [portrait, setPortrait] = useState(check);
  useEffect(() => {
    const on = () => setPortrait(check());
    window.addEventListener('resize', on);
    window.addEventListener('orientationchange', on);
    const mq = matchMedia('(orientation: portrait)');
    mq.addEventListener?.('change', on);
    return () => { window.removeEventListener('resize', on); window.removeEventListener('orientationchange', on); mq.removeEventListener?.('change', on); };
  }, []);
  return portrait;
}

export function RotateDevice() {
  const tryLock = () => {
    const el = document.documentElement;
    el.requestFullscreen?.().then(() => (window.screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape')).catch(() => undefined);
  };
  return (
    <div className="rotate" onClick={tryLock} role="alert">
      <div className="phone" aria-hidden />
      <h2>GIRE SEU DISPOSITIVO PARA CONTINUAR</h2>
      <p className="muted" style={{ maxWidth: 320 }}>ARENA ZERO é jogado na horizontal. Toque para entrar em tela cheia.</p>
    </div>
  );
}
