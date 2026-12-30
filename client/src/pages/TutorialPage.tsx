import { useState } from 'react';
import { useApp } from '../app/context';
import { Head, Tabs } from '../components/ui';

type Tab = 'movimento' | 'ataque' | 'defesa' | 'agarrao' | 'combos' | 'energia';

const CONTENT: Record<Tab, [string, string][]> = {
  movimento: [
    ['A / D (ou ←/→)', 'Andar para frente e para trás.'],
    ['Toque duplo para frente', 'Dash que vira corrida se você continuar segurando.'],
    ['Toque duplo para trás', 'Backdash rápido com breve invulnerabilidade.'],
    ['W / S', 'Mover em profundidade (o plano 2.5D).'],
    ['Espaço', 'Pular. Com Nox, Mika e acrobatas: aperte de novo no ar para salto duplo.'],
    ['Esquiva no ar', 'Dash aéreo para frente ou para trás (uma vez por salto).'],
    ['C', 'Agachar (desvia de golpes altos).'],
    ['Shift', 'Esquiva: sozinha recua, com W/S esquiva para o lado, com frente rola atravessando o rival.'],
  ],
  ataque: [
    ['J (Leve) ×3', 'Soco fraco → médio → forte, em corrente.'],
    ['Frente + J', 'Chute fraco (mais alcance).'],
    ['K (Pesado)', 'Golpe forte. Segure para carregar e solte para quebrar guardas.'],
    ['Trás + K', 'Lançador: joga o adversário para o alto.'],
    ['Frente + K', 'Golpe de surpresa (alto): só pode ser defendido em pé.'],
    ['Agachado + J / K', 'Golpes baixos (rasteira derruba): defenda agachado.'],
    ['No ar + J / K', 'Ataques aéreos (altos).'],
    ['U / I / O', 'Especiais (consomem energia e têm recarga).'],
  ],
  defesa: [
    ['L (Defesa)', 'Bloqueio em pé (golpes altos e médios).'],
    ['L + C', 'Bloqueio agachado (golpes baixos e médios).'],
    ['L no ar', 'Defesa aérea.'],
    ['L no instante do golpe', 'Parry: atordoa o atacante e dá energia.'],
    ['Esquiva no último instante', 'Esquiva perfeita: o rival fica em câmera lenta.'],
    ['Shift durante o bloqueio', 'Contra de guarda: empurra o atacante (25 de energia).'],
    ['Barra fina abaixo da energia', 'Guarda. Se zerar, você fica atordoado (quebra de defesa).'],
    ['Shift / L ao cair', 'Rolamento de recuperação: levanta mais rápido.'],
  ],
  agarrao: [
    ['L + J', 'Agarrão (ignora defesa).'],
    ['Trás + L + J', 'Arremesso para trás (troca de lado).'],
    ['L + J no ar', 'Agarrão aéreo: crava o rival no chão.'],
    ['L + J ao ser agarrado', 'Escapa do agarrão (janela curta).'],
    ['Especial do Gael', 'Agarrão especial: não pode ser escapado.'],
  ],
  combos: [
    ['Leve → Leve → Especial', 'Combo básico: cancele o golpe que acertou em um especial.'],
    ['Leve → Leve → Trás+K → Espaço → J → J → K', 'Combo aéreo: lance, pule no acerto e continue no ar.'],
    ['Especial → Supremo', 'Cancele um especial que acertou no supremo para garantir o golpe.'],
    ['Contra-ataque', 'Acertar durante o início do golpe do rival causa mais dano e atordoa mais.'],
    ['Limite de combo', 'O dano diminui ao longo do combo, e o rival no ar fica intocável após vários golpes.'],
  ],
  energia: [
    ['Barra de energia (4 segmentos)', 'Enche ao atacar, ao receber dano e ao defender.'],
    ['P (Supremo)', 'Com a barra cheia: golpe supremo cinematográfico.'],
    ['U + I juntos', 'Despertar: com metade da vida, transforma o lutador (mais força e velocidade) por 9 segundos.'],
    ['Indicadores 1/2/3', 'Acendem quando o especial está pronto.'],
  ],
};

export function TutorialPage() {
  const { go, lastSelect } = useApp();
  const [tab, setTab] = useState<Tab>('movimento');
  return (
    <div className="screen screen-solid">
      <Head kicker="Tutorial" title="Como jogar" sub="Teclas padrão do teclado (podem ser remapeadas). Controle e toque têm os mesmos comandos."
        right={<button className="btn hot" onClick={() => { lastSelect.p2 = { kind: 'roster', id: 'bram' }; go({ id: 'select', mode: 'training' }); }}>Praticar no treino ›</button>} />
      <div className="panel panel-pad scroll" style={{ flex: 1, minHeight: 0, maxWidth: 900 }}>
        <Tabs<Tab> value={tab} onChange={setTab} tabs={[{ id: 'movimento', label: 'Movimentação' }, { id: 'ataque', label: 'Ataques' }, { id: 'defesa', label: 'Defesa' }, { id: 'agarrao', label: 'Agarrões' }, { id: 'combos', label: 'Combos' }, { id: 'energia', label: 'Energia' }]} />
        {CONTENT[tab].map(([k, v]) => <div key={k} className="move-row"><span className="k">{k}</span><span style={{ textAlign: 'right' }}>{v}</span></div>)}
      </div>
    </div>
  );
}
