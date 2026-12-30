import { useApp } from '../app/context';

export function ExitScreen() {
  const { go } = useApp();
  const exit = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    window.close();
  };
  return (
    <div className="overlay">
      <div className="panel panel-pad modal col">
        <div className="kicker">Sair</div>
        <h2 className="title">Deixar a arena?</h2>
        <p className="muted">Seu progresso fica salvo neste dispositivo (e na sua conta, se estiver conectado).</p>
        <div className="row">
          <button className="btn hot" onClick={exit}>Sair do jogo</button>
          <button className="btn ghost" onClick={() => go({ id: 'menu' })}>Continuar jogando</button>
        </div>
      </div>
    </div>
  );
}
