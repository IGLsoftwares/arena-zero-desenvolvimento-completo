# ARENA ZERO

Jogo de luta 2.5D com estética anime 3D para navegador (computador, celular e tablet), com multiplayer online de servidor autoritativo.

- Cliente: React 19 + TypeScript + Vite + Three.js (WebGL).
- Servidor: Node + Express + Socket.IO.
- Dados: PostgreSQL e Redis.
- Lógica de combate: um pacote compartilhado (`shared/`), roda idêntica no navegador e no servidor.

> Versão **0.1 beta**. Este documento separa o que está pronto e testado do que é parcial ou ainda não existe (seção 6). Os assets externos e suas licenças estão em [ASSETS.md](ASSETS.md).

---

## 1. Como rodar

Requisitos: **Node 20.12 ou mais novo** (testado no 22). Docker é opcional (só para PostgreSQL e Redis).

### 1.1 Desenvolvimento rápido (sem banco)

```bash
npm install
```

```bash
npm run dev
```

Abra http://localhost:5173. O servidor sobe em http://localhost:3001 e o Vite repassa `/api` e `/socket.io` para ele. Sem `DATABASE_URL`, o servidor guarda contas e partidas num arquivo local (`server/.data/dev-store.json`). Sem `JWT_SECRET`, ele usa um segredo aleatório e avisa (as sessões caem a cada reinício).

### 1.2 Com PostgreSQL e Redis

```bash
npm run db:up
```

```bash
cp .env.example server/.env
```

Edite `server/.env` (o `DATABASE_URL` do exemplo já aponta para o Postgres do `docker-compose.yml`) e rode `npm run dev`. As migrações do banco são aplicadas na inicialização.

### 1.3 Produção

```bash
npm run build
```

```bash
NODE_ENV=production JWT_SECRET="<32+ caracteres aleatórios>" DATABASE_URL="postgres://..." REDIS_URL="redis://..." CLIENT_DIST="$PWD/client/dist" CORS_ORIGIN="https://seu-dominio" npm start
```

Em produção o servidor **recusa iniciar** sem `JWT_SECRET` e sem `DATABASE_URL`, serve o cliente compilado na mesma origem (com CSP via Helmet) e responde 404 para arquivos inexistentes.

### 1.4 Variáveis (`.env.example`)

| Variável | Uso |
|---|---|
| `PORT` | porta HTTP (padrão 3001) |
| `DATABASE_URL` | PostgreSQL; obrigatório em produção |
| `REDIS_URL` | Redis (opcional): tokens de reconexão, limites de login, fila; sem ele, fica em memória |
| `JWT_SECRET`, `JWT_EXPIRES` | assinatura das sessões; o segredo é obrigatório em produção |
| `CORS_ORIGIN` | origens permitidas |
| `CLIENT_DIST` | pasta do build do cliente, para servir tudo junto |
| `RECONNECT_GRACE_MS` | tempo para voltar a uma partida online após cair (padrão 20 s) |

### 1.5 Testes

```bash
npm run typecheck
```

```bash
npm test
```

---

## 2. Controles

| Ação | Teclado (J1) | Controle | Toque |
|---|---|---|---|
| Andar / profundidade | A D / W S | analógico | joystick virtual |
| Pular (duplo no ar em alguns lutadores) | Espaço | A | PULO |
| Agachar | C | analógico para baixo | AGACHAR |
| Leve / Pesado (segure para carregar) | J / K | X / Y | LEVE / PESADO |
| Defesa | L | RB | DEFESA |
| Esquiva, dash aéreo, rolamento | Shift ou H | LB | ESQUIVA |
| Agarrão | L + J | RB + X | AGARRAR |
| Especiais 1, 2 e 3 | U / I / O | B / LT / RT | ESP 1–3 |
| Supremo | P | LT + RT | SUPREMO |
| Pausa | Esc | Start | ⏸ |

O J2 do versus local usa as setas e o teclado numérico. Todas as teclas podem ser remapeadas em Configurações → Controles. A lista completa de comandos (dash, backdash, lançador, golpe alto, parry, esquiva perfeita, contra de guarda, despertar…) está no menu **Como jogar** e na pausa → Golpes.

No celular, o jogo só roda na horizontal: em retrato, aparece "GIRE SEU DISPOSITIVO PARA CONTINUAR" e, ao tocar, o jogo pede tela cheia e trava a orientação pela Screen Orientation API, onde o navegador permite.

---

## 3. Estrutura

```
shared/   lógica pura e determinística, sem DOM (TypeScript)
  src/combat/      simulação a 60 Hz: estados, frame data, hitbox/hurtbox, projéteis, cinemáticas
  src/characters/  classes, golpes, habilidades, elenco, cores, criador de personagens
  src/ai/          IA com 6 níveis
  src/net/         protocolo do multiplayer
  test/            33 testes (Vitest)
server/   API REST, autenticação, Socket.IO, partidas autoritativas, fila, salas
  src/game/        MatchRunner (simulação no servidor), MatchManager, InputTimeline
  src/database/    PostgreSQL (migrações) ou arquivo/memória em desenvolvimento
  test/            7 testes de integração (HTTP e sockets reais)
client/   React + Three.js
  src/game/engine/      renderizador, pós-processamento, texturas PBR, reflexos, qualidade adaptativa
  src/game/arenas/      6 arenas procedurais
  src/game/characters/  modelo procedural, esqueleto, rosto, cabelo, GLB opcional
  src/game/animations/  poses e animador
  src/game/audio/       síntese, música, amostras gravadas, locutor
  src/game/match/       partida local e partida online (predição + reconciliação)
  src/pages/            telas (menu, seleção, criador, luta, arcade, online, perfil…)
  public/audio/         sons gravados de licença livre (ver ASSETS.md)
```

---

## 4. Arquitetura

### 4.1 Combate determinístico

`shared/src/combat` é uma simulação de passo fixo a 60 Hz cujo estado é JSON puro (fácil de clonar para rollback). Detalhes:

- RNG com semente (mulberry32) e nenhuma trigonometria no caminho da simulação (só raiz quadrada), para dar o mesmo resultado em qualquer máquina.
- A entrada de um quadro é uma máscara de 14 bits: é tudo o que um jogador envia ao servidor.
- Golpes com frame data (início, ativo, recuperação), hitboxes e hurtboxes 3D (AABB), níveis alto, médio e baixo.
- Mecânicas: cancelamentos, limite de juggle e escala de dano em combos, buffer de 7 quadros.
- Defesa: parry, esquiva perfeita (o atacante fica em câmera lenta), quebra de guarda, contra de guarda, defesa aérea.
- Agarrões: comum, aéreo, para trás, com escape.
- Energia e supremos cinematográficos.
- Despertar (transformação com metade da vida).

### 4.2 Multiplayer com servidor autoritativo

Não é um repasse de comandos entre clientes:

1. O cliente envia só `[quadro, bits]`.
2. O servidor valida (taxa máxima, formato, janela de quadros) e executa a **mesma simulação** a 60 Hz.
3. O servidor manda instantâneos do estado a cada 3 quadros (20 Hz) e decide dano, rounds e vitória.
4. O cliente **prevê** localmente (as próprias entradas mais a última entrada conhecida do rival). A cada instantâneo, ele restaura o estado do servidor e **re-simula** até o presente (reconciliação estilo rollback), suavizando a correção visual.
5. A antecedência das entradas se ajusta sozinha à latência. Quem cai tem 20 s para reconectar (token no Redis); depois disso, perde por W.O.

A partida pode ser rápida (casual ou ranqueada, por faixa de pontuação que se alarga com a espera) ou em sala privada com código, onde o anfitrião escolhe a arena e a sala volta ao lobby para revanche. As partidas ranqueadas usam ELO com ligas e só valem com conta.

### 4.3 Renderização

- Um único contexto WebGL.
- Cena em HDR (meio-float) com profundidade, seguida do pós-processamento:
  - bloom emissivo, com pré-filtro de joelho suave e teto anti-"firefly";
  - raios de luz volumétricos em espaço de tela, a partir da máscara do céu;
  - color grading: ACES, lift/gamma/gain, temperatura, vinheta, granulação, aberração;
  - FXAA.
- Reflexos planares no chão (câmera espelhada com plano de corte oblíquo).
- Texturas PBR geradas na GPU.
- Instanciamento procedural: distribuição de Poisson com balanço de vegetação na GPU.
- Feixes volumétricos e partículas ambientes 100% na GPU.
- Qualidade adaptativa:
  - 4 predefinições, escolhidas pelo aparelho;
  - resolução dinâmica guiada pelo FPS;
  - queda de predefinição se o FPS continuar baixo;
  - monitor de FPS opcional.

### 4.4 Personagens

Cada personagem procedural tem:

- esqueleto com nomes padrão;
- malha única com material próprio (pele, tecido, couro, metal, emissivo, seda) e luz de contorno;
- contorno anime (inverted hull);
- rosto pintado com 5 expressões;
- física de mola para cabelo, rabos de cavalo, capa e cachecol.

As poses vêm de um sistema semântico (com IK de pernas) dirigido pelos frame data. Um GLB de artista pode substituir o modelo procedural; veja [ASSETS.md](ASSETS.md#41-modelos-3d-dos-lutadores-glb).

### 4.5 Áudio

Efeitos sintetizados e pré-renderizados, com reverb por convolução e posição estéreo. Sons gravados de licença livre entram em camada com a síntese. Há música procedural por arena, ambiências e locutor (voz gravada em inglês ou sintetizada em português).

---

## 5. Conteúdo

- **9 lutadores originais**, cada um com história, personalidade, atributos, 3 especiais, supremo e 4 cores (uma liberada no Arcade, duas compradas com moedas do jogo):
  - Tora (boxe), Yuzuki (espada), Lyra (magia), Nox (ninja), Bram (guardião), Suzu (invocadora), Gael (luta agarrada), Mika (kickboxing);
  - Nullis, o chefe, liberado ao vencer o Arcade.
- **6 classes:** lutador, espadachim, mago, assassino, guardião, invocador. Cada uma com estilos de luta, habilidades e supremos próprios.
- **Criador de personagens:**
  - corpo, cabelo, rosto, roupa, acessórios, cores, aura;
  - classe, estilo, elemento, 3 habilidades e supremo;
  - visualizador 3D com órbita, botão aleatório;
  - salva no aparelho e, com conta, no servidor.
- **6 arenas:** Neo-Kyoto (chuva, neon), Templo do Sol Partido, Floresta Lúmen, Ruínas de Aethra, Núcleo Hexa, Fenda do Vazio.
- **Modos:**
  - Arcade (6 lutas com rival e chefe, pontuação, continues, final por personagem);
  - Versus (2 jogadores locais ou contra a CPU);
  - Treino;
  - Sobrevivência;
  - Online.
- **Treino:**
  - boneco parado, defendendo, pulando, andando ou com IA;
  - gravação e reprodução de comandos;
  - vida e energia infinitas;
  - hitboxes visíveis;
  - painel de frame data (início, ativo, recuperação, vantagem no bloqueio).
- **IA em 6 níveis** (de Muito fácil a Especialista). Ela reage com atraso humano a uma visão atrasada do estado (não lê entradas do jogador), aprende hábitos (golpes baixos, saltos, agarrões) e recua com pouca vida.
- **Progressão:**
  - XP e níveis, moedas, missões diárias e semanais, conquistas;
  - histórico de lutas, ranking online, títulos;
  - loja de cores apenas com moedas do jogo (sem dinheiro real).
- **Acessibilidade:**
  - alto contraste, 3 modos para daltonismo;
  - redução de flashes, tamanho da interface;
  - legendas e falas em texto;
  - comandos simplificados (assistência para iniciantes).

---

## 6. Situação frente ao pedido

| Item | Situação |
|---|---|
| Menu com todos os botões funcionando, carregamento, pausa, resultados, aviso de rotação | ✅ testado no navegador |
| Movimentação completa (dash, corrida, backdash, salto duplo, dash aéreo, agachar, passo lateral, rolamentos, recuperação no chão) | ✅ |
| Ataques leve/pesado em corrente, carregado, aéreo, baixo, alto de surpresa, lançador | ✅ |
| Defesa, parry, esquiva perfeita, quebra de guarda, contra de guarda, defesa aérea, escape de agarrão | ✅ |
| Combos, cancelamentos, energia, supremo cinematográfico, despertar | ✅ |
| Transformações únicas por personagem | ⚠️ parcial: um despertar genérico (força e velocidade) para todos |
| 6–10 lutadores, 6 classes, criador, cores, aleatório | ✅ (9 lutadores) |
| Arcade, Versus, Treino, Sobrevivência, Online casual e ranqueado, salas | ✅ |
| História, Torneio, Equipes, Desafios, Espectador | ❌ não implementados |
| IA com 4+ níveis sem informação impossível | ✅ (6 níveis) |
| Servidor autoritativo, fila, salas com código, reconexão, validação, predição e reconciliação | ✅ testado com dois navegadores |
| Rollback P2P (estilo GGPO) | ❌; o modelo usado é servidor autoritativo com predição e re-simulação no cliente |
| Instanciamento procedural, PBR, reflexos planares, bloom, luz volumétrica, color grading | ✅ |
| Teclado (remapeável), controle, toque; qualidade adaptativa | ✅ teclado e toque testados; controle físico não testado |
| Contas, progressão, ranking, histórico | ✅ |
| Pipeline GLB | ✅ integração testada; nenhum modelo de artista incluído |
| Sons realistas | ✅ 61 efeitos gravados (CC0) em camada com síntese; locutora gravada (CC-BY 4.0) |
| Vozes de personagens | ❌ não há gravações (ASSETS.md §4.2) |
| Tutorial | ⚠️ páginas de comandos e modo treino; não há tutorial guiado passo a passo |
| Inventário dedicado | ⚠️ as cores ficam na galeria e na seleção, sem tela própria |

---

## 7. O que foi verificado e como

**Testes automatizados** (`npm test`):

- 33 testes da simulação: determinismo, rollback, golpes, defesa, agarrões, projéteis, supremos e as mecânicas avançadas.
- 7 testes de integração do servidor com sockets reais: cadastro, login e rotas protegidas; CRUD de personagens criados com validação; recompensa do Arcade com teto; sala privada com resultado decidido pelo servidor; desconexão, reconexão e vitória por W.O.; fila rápida; health.
- Os testes do servidor passam com armazenamento em memória e também contra PostgreSQL 16 e Redis 7 reais.
- `npm run typecheck` sem erros nos três pacotes.

**No navegador** (Chromium headless, renderização por software):

- Menu → seleção → luta, com dano aplicado.
- Arcade: tela VS → luta → K.O. → resultados.
- Criador (salvar), galeria, treino (hitboxes, frame data, opções da pausa).
- Configurações: remapear tecla e confirmar.
- Perfil: criar conta → ranking.
- Tutorial.
- Celular (Pixel 7 emulado): aviso em retrato; na horizontal, luta com controles de toque.
- Online entre dois navegadores: sala com código, os dois clientes chegam ao **mesmo estado** (vida e posição idênticas), e o servidor decide o vencedor após a desistência. Testado também no build de produção, servido pelo próprio servidor com PostgreSQL e Redis, sem violações de CSP.
- Pipeline GLB: um GLB de teste no padrão Mixamo, em pose T, com osso intermediário e Armature girada e escalada, reproduz as poses do jogo com erro de junta de 0,00% da altura (controle negativo: 159%). Um GLB sem esqueleto e um arquivo inexistente caem no modelo procedural com o motivo registrado.
- Áudio: os 74 arquivos gravados (61 efeitos e 13 falas) decodificam, as camadas tocam (contagem de fontes) e o modo só síntese funciona.

**Não verificado** (precisa de aparelhos e pessoas reais):

- Desempenho em GPU real: os testes rodaram a cerca de 10 FPS por renderização de software, então o FPS em celulares e PCs reais é desconhecido.
- Safari no iOS, Chrome no Android e controle físico.
- Latência e instabilidade de rede reais.
- Qualidade auditiva dos sons (escolhidos por análise espectral, não ouvidos por uma pessoa).
- Equilíbrio com jogadores humanos: o balanceamento foi medido só com IA contra IA, e o Bram ainda vence 81% dessas lutas.

**Observação do teste online:** com dois navegadores a cerca de 10 FPS na mesma máquina do servidor, cerca de 200 entradas por partida chegaram com mais de 0,5 s de atraso e foram descartadas (o servidor repete a última entrada). Não houve nenhuma rejeição por taxa, formato ou entrada adiantada. Os contadores por motivo ficam em `GET /api/health` (`inputsRejectedBy`).

---

## 8. Segurança

- Nenhum segredo no frontend. O cliente guarda só o token de sessão do próprio usuário (JWT, HS256, com emissor verificado).
- Senhas com bcrypt (custo 11), comparação com tempo constante mesmo para usuário inexistente, limite de tentativas de login por usuário.
- Entradas validadas com zod (API) e sanitizadas por bits (partida). Limites de taxa por IP e por socket. Jogadores com entradas inválidas em excesso são desconectados.
- Helmet com CSP restritiva, corpo JSON limitado a 64 KB, CORS por lista.
- O servidor decide todo resultado (dano, vitória, recompensas do Arcade com teto); o cliente nunca informa resultado.

---

## 9. Laboratório visual (desenvolvimento)

Com `npm run dev`:

| Endereço | Mostra |
|---|---|
| `/?debug=chars` | o elenco lado a lado |
| `/?debug=poses&char=yuzuki` | todas as poses de um lutador |
| `/?debug=poses&char=tora&glb=/models/tora.glb` | um GLB importado em todas as poses |
| `/?debug=arena&arena=templo&q=alta` | uma arena numa qualidade específica |
| `/?q=baixa` | força uma predefinição de qualidade no jogo |
