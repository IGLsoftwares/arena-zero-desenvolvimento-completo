# ARENA ZERO: assets, origens e licenças

Este arquivo lista **todo** conteúdo que não foi gerado pelo próprio código do jogo, de onde veio e sob qual licença, e também os assets que ainda **não existem** e que o jogo está preparado para receber.

## 1. Gerado pelo código (original, sem arquivo externo)

| Conteúdo | Onde é gerado |
|---|---|
| 9 lutadores (malha, rosto, cabelo, roupas, armas, acessórios) | `client/src/game/characters/` (geometria procedural + rosto pintado em canvas) |
| 6 arenas (prédios, templo, árvores, ruínas, rochas, céu, partículas) | `client/src/game/arenas/` |
| Texturas PBR (albedo, normal, ORM, emissivo; 14 tipos) | `client/src/game/engine/ProceduralTextures.ts` (shader na GPU) |
| Música (8 temas) | `client/src/game/audio/music.ts` (sequenciador procedural) |
| Efeitos sonoros base (impactos, magias, interface, ambiências) | `client/src/game/audio/synth.ts` (síntese em `OfflineAudioContext`) |
| Locutor em português | síntese de fala do navegador (`speechSynthesis`), opcional nas configurações |

Personagens, nomes, golpes e histórias são originais. Nenhum personagem, nome, modelo, roupa, golpe ou música de obras protegidas foi reproduzido.

## 2. Sons gravados incluídos (`client/public/audio/`)

Todos baixados do OpenGameArt.org em 28/12/2026, depois recortados (silêncio inicial removido), limitados em duração com fade-out, normalizados em −1 dBFS e convertidos para WAV mono, 16 bits, 32 kHz. Total: 61 efeitos (1,5 MB) e 13 falas (0,9 MB). Os 3 sons de rocha servem a dois efeitos (terra e explosão).

| Arquivos | Pacote original | Autor | Licença | Endereço |
|---|---|---|---|---|
| `sfx/hit_light_1..8`, `sfx/hit_heavy_1..8` | 37 hits/punches | qubodup (Independent nu ljudbank) | CC0 | https://opengameart.org/content/37-hitspunches |
| `sfx/block_1..7` | 10 Impact/Shield Blocks | StarNinjas | CC0 | https://opengameart.org/content/10-impactshield-blocks |
| `sfx/slash_1..5`, `sfx/clash_1..4` | 20 Sword Sound Effects (Attacks and Clashes) | StarNinjas | CC0 | https://opengameart.org/content/20-sword-sound-effects-attacks-and-clashes |
| `sfx/slash_6..8`, `sfx/fire_1..4`, `sfx/spell_1..2`, `sfx/coins_1..2` | 80 CC0 RPG SFX | rubberduck | CC0 | https://opengameart.org/content/80-cc0-rpg-sfx |
| `sfx/swish_light_1..4`, `sfx/swish_heavy_1..5` | Swishes Sound Pack | artisticdude | CC0 | https://opengameart.org/content/swishes-sound-pack |
| `sfx/thud_1..3`, `sfx/shatter_1..3`, `sfx/rock_1..3` | 75 CC0 breaking/falling/hit sfx | rubberduck | CC0 | https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx |
| `voice/*.wav` (13 falas: rounds 1–3, round final, fight, K.O., perfect, game set, ready, select your character, continue, game over, new record) | Announcer Voice Pack: Fighting (Female) | voz de Aimee Smith (aimeesmithva.com), publicado por WinterWalrus | **CC-BY 4.0** (exige crédito) | https://opengameart.org/content/announcer-voice-pack-fighting-female |

O crédito exigido pela CC-BY 4.0 aparece no jogo em **Perfil → Créditos** e neste arquivo. CC0 não exige crédito, mas os autores estão listados do mesmo jeito.

Como os sons são usados: cada efeito gravado toca **em camada** com o efeito sintetizado de mesmo nome (o sintetizado dá o estalo estilizado, a gravação dá o corpo realista). O mapeamento fica em `client/src/game/audio/samples.ts`. Se um arquivo faltar ou não decodificar, o jogo usa só a síntese. O jogador pode desligar os sons gravados e trocar a locutora gravada (inglês) pela voz sintetizada (português) em Configurações → Áudio.

Fontes que não puderam ser usadas: kenney.nl recusa downloads automáticos (403 do próprio site); freesound.org e sonniss.com não foram liberados no ambiente de desenvolvimento.

## 3. Fontes tipográficas

| Fonte | Licença | Pacote |
|---|---|---|
| Dela Gothic One | SIL Open Font License 1.1 | `@fontsource/dela-gothic-one` (só o subconjunto latino) |
| Chakra Petch | SIL Open Font License 1.1 | `@fontsource/chakra-petch` (só o subconjunto latino) |

## 4. Assets que ainda NÃO existem (o jogo está pronto para recebê-los)

Nada abaixo foi fingido: sem o arquivo, o jogo usa o equivalente procedural.

### 4.1 Modelos 3D dos lutadores (GLB)

**Situação:** a integração existe e foi testada (`client/src/game/characters/GlbCharacterModel.ts`). Nenhum modelo de artista acompanha o projeto; os 9 lutadores usam o modelo procedural.

**Como ligar um modelo:** coloque o arquivo em `client/public/models/` e preencha `modelUrl` no personagem (por exemplo `modelUrl: '/models/tora.glb'` em `shared/src/characters/roster/tora.ts`). O jogo carrega na tela de carregamento; se falhar, registra o motivo no console e mantém o modelo procedural.

**Requisitos do arquivo:**

- glTF 2.0 binário (`.glb`), Y para cima, personagem olhando para **+Z** (o padrão do glTF; exportadores do Blender e do Mixamo já fazem isso). Pose de repouso T ou A, tanto faz: o retarget alinha.
- Esqueleto humanoide com estes ossos. Os nomes são reconhecidos no padrão do jogo, Mixamo (`mixamorig:LeftArm`…), humanoide Unity/VRM (`LeftUpperArm`…), VRoid (`J_Bip_L_UpperArm`…) e Rigify (`upper_arm.L`, com ou sem `DEF-`).
  - Obrigatórios: quadril, cabeça, braço e antebraço (dos dois lados), coxa e canela (dos dois lados).
  - Opcionais, recomendados: coluna, peito, pescoço, ombros, mãos, pés.
  - Ossos extras (dedos, coluna intermediária, cabelo do próprio modelo) são aceitos e ficam na pose de repouso.
- Escala livre: o jogo mede o comprimento da perna e ajusta à altura do personagem.
- Materiais padrão do glTF (PBR metallic-roughness). O jogo injeta o brilho de contorno (rim light) e o clarão de impacto.
- Opcional: morph targets de expressão chamados `angry`, `sorrow`, `happy`, `blink` (ou `ko`); nós vazios `weaponTip` e `weaponBase` na arma, para o rastro de corte.
- Orçamento sugerido para celular: até 25 mil triângulos e texturas de 1024 px por lutador.

**Como conferir antes de publicar:** rode `npm run dev` e abra `http://localhost:5173/?debug=poses&char=tora&glb=/models/tora.glb`, que mostra o GLB em todas as poses do personagem.

**Limitações atuais:** os retratos da interface continuam sendo do modelo procedural; o contorno anime (inverted hull) e a física de cabelo/capa existem só no modelo procedural.

### 4.2 Vozes dos personagens

Não há falas gravadas por personagem (gritos de golpe, dor, vitória). Hoje, as falas de vitória aparecem como texto e só a locutora tem voz. O lugar para incluí-las é `client/src/game/audio/samples.ts`: o mesmo mecanismo das amostras, com nomes como `voice:tora:attack`. Exige gravação original ou licenciada.

### 4.3 Música gravada

As 8 trilhas são procedurais. Música licenciada pode substituir um tema chamando `audio.registerSample` com a faixa e tocando-a no lugar de `audio.playMusic` (o tema procedural fica como reserva).

### 4.4 Animações capturadas

As animações são poses-chave procedurais dirigidas pelos frame data dos golpes. Clipes de captura de movimento exigiriam um tocador de clipes por golpe, que ainda não existe.
