import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/global.css';
import { App } from './App';

const params = new URLSearchParams(location.search);
const debug = params.get('debug');

if (debug) {
  // laboratório visual (somente desenvolvimento): ?debug=chars | poses | arena
  void Promise.all([import('./debug/CharacterLab'), import('./game/characters/ModelLibrary')]).then(async ([{ startLab }, { preloadModel, modelFailure }]) => {
    const glb = params.get('glb');
    if (glb && !(await preloadModel(glb))) console.warn(`[lab] GLB não carregou: ${modelFailure(glb)}`);
    document.body.style.margin = '0';
    document.getElementById('root')!.style.display = 'none';
    const c = document.createElement('canvas');
    c.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;display:block';
    document.body.appendChild(c);
    startLab(c, debug, glb);
  });
} else {
  const root = document.getElementById('root')!;
  // StrictMode só em desenvolvimento seria duplicado o contexto WebGL; o motor é criado uma vez
  createRoot(root).render(import.meta.env.DEV ? <App /> : <StrictMode><App /></StrictMode>);
}
