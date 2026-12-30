# Skills de gamedev aplicadas ao ARENA ZERO

Fonte: https://github.com/gamedev-skills/awesome-gamedev-agent-skills (lidas em 30/12/2026).
Ler este arquivo antes de começar uma etapa e atualizar no fim.

## Quais servem a um jogo de luta em three.js

| Skill | Serve? | Por quê |
|---|---|---|
| game-feel | sim | impacto dos golpes (níveis de reação, hit-stop, tremor) |
| game-ui-ux | sim | HUD enxuto, áreas seguras, navegação por controle |
| performance-optimization | sim | medir antes, orçamento por quadro, corrigir o maior custo |
| threejs-scene-setup / materials-lighting / gltf-loading | sim | renderizador, materiais, importação de GLB |
| input-systems | sim | buffer de entradas, zona morta radial, remapeamento |
| camera-systems | sim | suavização exponencial, tremor por cima do enquadramento |
| game-visuals, shader-programming | sim | efeitos sem exagero, armadilhas de shader |
| audio-design | sim | barramentos, sliders em dB, variação de efeitos |
| game-ai | sim | reação com atraso, sem informação impossível |
| physics-tuning | parcial | passo fixo e interpolação (a luta não usa motor de física) |
| web-game-playtest | sim | testes no navegador com entradas reais e capturas |
| game-docs | sim | este registro |
| Unity, Godot, Unreal, Roblox, Phaser, Pixi, gêneros | não | outro motor ou outro gênero |

## O que foi aplicado

### Etapa 1 (30/12/2026): personagens, seleção e HUD

- **game-ui-ux:** HUD da luta reduzido ao essencial: retrato pequeno, nome, vida, energia fina (brilha com o supremo pronto), guarda só quando gasta, rounds junto ao cronômetro. Saíram títulos, quadros "1 2 3 SUP DESP" e o dano do combo fora do treino. O botão de pausa só aparece em telas de toque.
- **game-ui-ux:** seleção de lutadores com cartões grandes (retrato, nome, estilo, barras FOR/VEL/TÉC), J1/J2 marcados, navegação por setas e Enter, opções compactas numa barra inferior.
- **threejs-materials-lighting / game-visuals:** material de borracha novo (solas, luvas, protetores), reflexos do chão a 55% e bloom padrão menor (preferência do usuário: efeitos de luz contidos).
- **threejs-gltf-loading:** a importação de GLB (clonagem com SkeletonUtils, retarget) já existia; os campos novos de aparência valem também para personagens criados.
- **web-game-playtest:** roteiro Playwright com entradas reais: seleção por teclado, luta com acerto registrado, caixas de colisão ocultas, criador salvando, sem erros de console.

## Pendente para as próximas etapas

- game-feel: reação aos golpes por níveis (pequeno, médio, grande) numa função só, limite de 3 clarões por segundo.
- performance-optimization: medir chamadas de desenho por arena e o custo por quadro; teto de resolução 1,25–1,5 em celulares.
- input-systems: zona morta radial no analógico; conflito de teclas no remapeamento.
- audio-design: sliders em escala quadrática (dB); abaixar a música sob a locutora.
- animações: golpes e reações por estilo de luta (hoje só a guarda é por estilo).
