# Expansão da Arena — acompanhamento em 29/10/2026

Pedido: texto anexado pelo usuário em `attachments/79bb41ef-db3f-45a2-a3c7-2faa9bce4f6b/Texto colado.txt`. A publicação desta expansão foi autorizada posteriormente com **“Pode subir para o servidor”** e executada em 29/10/2026. Não houve commit ou push Git. Evidências e estado de produção: [registro da publicação](arena-publication-20261029.md).

## Diagnóstico concluído antes das alterações

1. `catalog.js` valida exclusivamente Guerreiro puro nível 1/2, atributos até 20 e PV compatíveis com d10 nesses níveis. `turnResolver.js` fixa +2 de proficiência; `engine.js` só inicializa Second Wind e Action Surge. Não há estados de magia, concentração, slots, subclasses ou movimento.
2. Implementado: iniciativa/desempate, ataques corpo a corpo SRD, crítico, escudo/armadura, estilos, duas armas, Dodge, recuperação e ação extra, resistências/imunidades/vulnerabilidades, condições iniciais poisoned/frightened. `protection` e `archery` aparecem no catálogo, mas o turno atual não resolve reação Protection nem armas à distância — precisam ser corrigidos antes de ampliar o suporte declarado.
3. `collector.js` já envia `prototypeToken.texture.src` como `tokenImg`, separado de `arenaSource`. `foundrySync.js` mantém `token_img` e `portrait_img`. O snapshot atual da partida usa apenas `portrait`, sem cópia estável da imagem. O proxy genérico `/foundry/asset` depende da disponibilidade futura da origem; não atende sozinho à preservação histórica.
4. NPCs existentes ficam em `arena_npcs`, com perfil JSON validado pelo mesmo catálogo, estratégia, ativo e categorias. Há criação, edição, desativação e importação de ficha sincronizada. Faltam duplicação, modelos, lote, imagens e modos de participação. O pareador usa erroneamente `1=ANY(categories)` em todos os níveis, adequado apenas ao MVP Aspirante.
5. `arena_matches` tem CHECK nível 1/2. Snapshots, seed e versões são imutáveis por trigger; eventos são append-only. Preservar essas garantias e as operações de moeda da migration 037. O relatório atual é textual, sem tokens e com classe Guerreiro fixa.
6. `arena_rankings` já usa chave `(season_id, character_id, level)`, consulta por nível exato, pódio, paginação, pontuação 3/1/0 e critérios de desempate. O serviço e a tela ainda marcam níveis acima de 2 como indisponíveis. Não recriar a tabela nem transferir pontos entre níveis.
7. Painel próprio: Nimrod Sync `currencyIdentity.js`/`currencyPanel.js`; correção 4.1.1 já publicada e conferida em sessão GM. Users/latência/FPS pertencem ao Players nativo. Servidor conferido nesta sessão: Foundry **14 Build 360**, sistema **dnd5e 5.3.2**. Não alterar módulos externos.
8. Infraestrutura: Vitest no backend; testes reais HTTP/PostgreSQL/worker_threads em schema descartável no banco local `127.0.0.1:55439/arena_test`; Node test runner, build TypeScript/Vite, ESLint e Playwright/axe no frontend. Nunca usar o banco de produção para gerar combates ou recompensas de teste.

## Regras e compatibilidade

Base: SRD 5.1, regras **2014**, sob CC BY 4.0. Fonte primária: [SRD 5.1 oficial](https://media.dndbeyond.com/compendium-images/srd/5.1/SRD_CC_v5.1.pdf), [página oficial SRD](https://www.dndbeyond.com/srd). Registrar atribuição ao incluir dados derivados. Não misturar SRD 5.2/2024. Artificer e conteúdo adicional dependem de dados licenciados no ambiente; não presumir autorização nem inventar regras ausentes.

O novo motor será versionado e organizado por capacidades: economia de ações, recursos, ataques, salvaguardas, efeitos, concentração e magias. O motor 1.0.0 precisa continuar reproduzindo os eventos antigos. A elegibilidade só poderá ser ampliada junto das capacidades comprovadas, com identificação explícita de itens/habilidades sem implementação.

## Entrega local e cobertura verificada

Implementação concluída no conjunto fechado descrito abaixo e publicada após autorização expressa. Migrations 038–040 aplicadas; 520 NPCs de catálogo instalados desativados, preservando os três anteriores. Nenhum combate, cobrança ou recompensa de teste foi criado em produção. O painel 4.1.1 foi uma entrega anterior; a sincronização ampliada foi distribuída como Nimrod Sync 4.2.0 e precisa ser recarregada nos clientes Foundry.

O motor novo é `arena-2.0.0`, selecionado pela versão persistida da partida. O motor 1.0.0, seus dados, desempates e eventos históricos permanecem compatíveis. A migration 040 amplia o CHECK para 1–20; isso não substitui a aprovação: classe, nível, equipamento, magias, efeitos e escolhas precisam passar pelos validadores de capacidade.

| Classe | Subclasse habilitada | Níveis | Capacidades de combate verificadas |
|---|---|---|---|
| Guerreiro | Campeão | 1–20 | Ataques extras, estilos, crítico ampliado, Second Wind, Action Surge, Indomitable, Remarkable Athlete e Survivor |
| Bárbaro | Berserker | 1–20 | Fúria/Frenesi e exaustão, Reckless Attack, Danger Sense, crítico brutal, Relentless Rage, Retaliation, Intimidating Presence, Persistent Rage e Primal Champion |
| Bardo | Conhecimento | 1–20 | Inspiração, Jack of All Trades, Cutting Words, Countercharm, Segredos Mágicos por etapa, Peerless Skill, Superior Inspiration e conjuração |
| Clérigo | Vida | 1–20 | Domínio, Channel Divinity, Preserve Life, Turn/Destroy Undead, cura ampliada, Divine Strike, Supreme Healing e Divine Intervention com política de Arena |
| Druida | Terra / Ártico | 1–20 | Magias de círculo, quatro formas vistas com limites de ND/voo/natação, PV de forma/transbordamento, Land’s Stride, Nature’s Ward/Sanctuary, Beast Spells e Archdruid |
| Monge | Mão Aberta | 1–20 | Artes marciais, ki, Flurry, Patient Defense, Step of the Wind, Stunning Strike, Deflect Missiles, Wholeness, Stillness, Evasion, Diamond Soul, Tranquility, Empty Body, Quivering Palm e Perfect Self |
| Paladino | Devoção | 1–20 | Lay on Hands, Divine Sense/Smite, estilos, Sacred Weapon/Turn Unholy, ataques extras, auras, Improved Divine Smite, Cleansing Touch, Purity of Spirit e Holy Nimbus |
| Patrulheiro | Caçador | 1–20 | Inimigos favoritos, estilos, Hunter’s Mark, escolhas de Hunter e defesas, ataques extras, Primeval Awareness, Feral Senses, Foe Slayer e conjuração |
| Ladino | Ladrão | 1–20 | Sneak Attack, Cunning Action, expertise, Uncanny Dodge, Evasion, Reliable Talent, Slippery Mind, Elusive, Thief’s Reflexes e Stroke of Luck |
| Feiticeiro | Dracônico | 1–20 | PV/CA dracônicos, pontos de feitiçaria, Flexible Casting, oito metamagias, afinidade elemental, asas/queda e Draconic Presence |
| Bruxo | O Corruptor | 1–20 | Pact Magic, Lâmina/Tomo, dez invocações, Arcanum 6–9, Dark One’s Blessing/Luck, Resiliência, Hurl Through Hell e Eldritch Master |
| Mago | Evocação | 1–20 | Slots/preparação, Sculpt Spells, Potent Cantrip, Empowered Evocation, Overchannel, Spell Mastery e Signature Spells |

A classificação `validated` corresponde a essas capacidades e aos perfis aceitos, **não a toda ficha possível de cada classe**. Recursos de descanso são inicializados restaurados no duelo isolado, sem consumir PV, slots, munição ou recursos do Actor real. Só a economia já existente de PO tem confirmação no Foundry. Não foram misturadas regras de 2024.

### Magias, itens e condições

Há **88 entradas explícitas no catálogo do motor**, com resolução de dano/cura, ataques/salvaguardas, slots/Pact Magic/Arcanum, componentes e mãos, concentração, Counterspell/Dispel/Shield, efeitos, controle, teleporte, terreno, visão e movimento/altura. Consultas como Commune/Commune with Nature exigem adjudicação e tempo fora do duelo; Raise Dead também não vira uma ação instantânea. A aprovação não transforma uma magia sem resolver em dano genérico.

A base de **319 magias SRD 2014 é referência**, não 319 magias habilitadas. `spellCatalog()` é a relação efetiva. Itens aceitos: equipamentos canônicos SRD, munição, focos/componentes e bônus mágicos literais +0 a +3; efeitos arbitrários de itens, talentos e fórmulas personalizadas são recusados. Traços permanentes e imunidades precisam corresponder às capacidades implementadas; NPCs não podem ganhar resistências livres. Atributos humanos respeitam máximos iniciais e orçamento de ASI; deslocamento base é 30 pés e bônus de classe são calculados pelo motor.

Interações verificadas incluem: uma ação ou bônus e um ataque sob Slow; atraso de conjuração em d20 ≥11, sem pagar novamente; reação recuperada quando Slow termina; dano misto com uma salvaguarda de concentração; bônus de Inspiração preservado ao rerrolar somente o d20; queda/Slow Fall; terreno difícil sem empilhamento; dano real por deslocamento em Spike Growth, percepção se não viu a transformação e ausência de dano no trajeto de teleporte; Sleet Storm/obscuridade/concentração; Light e Darkness em ambas as ordens; Devil’s Sight; Charmed e efeitos hostis; conjuração de ação bônus conforme 2014.

A estratégia automática considera dano, controle, recuperação e terreno: usa Spike Growth quando um oponente corpo a corpo precisará atravessar a área e Sleet Storm contra concentração/voo dentro de seus limites, sem reconjurar o próprio efeito de concentração ativo.

A geometria é a abstração do duelo: posição horizontal e altura, alcances espaciais e terreno. Não representa um mapa de campanha com rotas laterais, cobertura arbitrária, aliados ou objetos ambientais. Habilidades que exigem outro aliado/adversário não recebem alvos fictícios; capacidades fora do combate, descanso ou adjudicação permanecem fora do duelo.

### NPCs e categorias

**26 modelos × 20 níveis = 520 combinações validadas**, com humano/matriz padrão, ASI por classe e PV fixos médios. Quatro modelos de Guerreiro e dois para cada uma das outras onze classes, variando equipamentos e estratégias. O lote completo pode ser selecionado em um botão, pré-visualizado e criado desativado; a chave de modelo evita duplicação e preserva edições do GM ao repetir.

Cadastro, edição, desativação, importação Foundry e duplicação passam pelo mesmo adapter/motor dos jogadores. É possível escolher disponibilidade na Arena Livre e em torneios; isso não cria um sistema novo de torneios. O pareamento da Arena Livre exige nível exato e modo `free`; categoria é `ceil(level/2)`, com os dez nomes originais. Não há prêmios ou classificação pública para NPCs.

### Imagens, relatório e ranking

O snapshot recupera token do Actor sem depender de cena, depois retrato, depois avatar padrão. Há cópia privada e estável em WebP, hash e registro imutável; alterações futuras do Actor não quebram a referência histórica. Indisponibilidade da origem gera fallback explícito.

Upload GM de PNG/JPEG/WebP estático, 8 MB padrão configurável até 20 MB, limite de 24 milhões de pixels e saída máxima de 2048 px. Decodificação/regravação retira metadados. ACL, ETag após autorização, validação de diretórios reais, symlinks, traversal, origem Foundry fixa, limite de tempo/tamanho e ausência de redirects. Sem SVG arbitrário, URL externa de processamento ou Base64 no banco. O diretório privado é bloqueado no servidor estático e excluído do contexto Docker.

O editor permite biblioteca local autorizada/Foundry, recorte X/Y/zoom, quadrado/círculo, moldura interna opcional e prévia de 512 px. O relatório mostra tokens, classe/nível/estratégia, PV iniciais/finais, corpo e forma do Druida separadamente, vencedor, duração/rodadas, ataques/danos/habilidades, recompensas e pontos. O registro detalhado e os dados de reprodução permanecem disponíveis.

O ranking existente agora atende 1–20 com avatar, pódio, paginação, vitórias/derrotas/**empates** e aproveitamento. Mantém 3/1/0 e os desempates originais; não usa PV nem transfere pontos ao subir de nível. O avatar usa a imagem estável mais recente do personagem ou fallback autorizado. Identificadores da conta não são expostos.

### Foundry e sincronização

A correção do painel próprio permanece: minimizar, ocultar, reabrir pelo menu, arrastar/teclado, limitar à tela, fundo 20–100% com texto opaco, preferências por mundo/usuário/painel, conexão ativa quando oculto e uma única instância após reconexão. Players, latência e FPS nativos não foram modificados. O corpus do adapter usa dados reais do dnd5e **5.3.2** e aliases de conteúdo 2014; o ambiente remoto conferido era Foundry **14 Build 360**.

O collector envia metadados de combate/escolhas e projeções preparadas adicionais. O hash legado retira apenas esses campos aditivos; o hash v2 desconsidera valores gastos de recursos/slots/usos para o duelo restaurado, mas preserva máximos, preparação, componentes, atributos e equipamento. Efeitos de transferência canônicos do dnd5e são reconhecidos por mudanças verificadas; bônus/efeitos alterados são recusados.

## Validação final

Os testes usam dados sintéticos **somente como entradas**, codecs/HTTP/PostgreSQL/worker e motor reais. Banco exclusivamente descartável em loopback; nenhum teste gerou disputa ou moeda em produção.

- Backend geral: **523 testes passaram** em 45 arquivos. Os 18 testes de missões/sessões ficam desativados nessa configuração e foram executados separadamente no seu próprio PostgreSQL descartável: **18 passaram**. Total de testes distintos do backend executados: **541**.
- Arena: testes de regras por classe/nível, todas as 520 combinações de modelo e um corpus com efeitos canônicos nativos nas mesmas 520 combinações. Os totais de testes não devem ser confundidos com porcentagem de cobertura de linhas.
- SQL/HTTP/worker: upload/crop/ACL/fallback/histórico, lote idempotente, aprovação, inscrição, falha/estorno, quota/concorrência/recompensas e ranking; Guerreiro nos níveis 3/5/11/20 e as oito classes conjuradoras no 20 com replay e avatar privado no ranking.
- Matriz estatística: **4.800 duelos**, 12 classes × 20 níveis × 20 sementes controladas, alternando lados, adversários e estratégias; **240 replays idênticos**; sem mutação do snapshot, HP não finito/negativo ou ruptura de sequência. Resultado em [arena-v2-matrix-20261029.json](../verification/arena-v2-matrix-20261029.json). Não é uma garantia de equilíbrio entre classes nem substitui testes de regras.
- Frontend: **59 testes passaram**; TypeScript/Vite build e ESLint passaram.
- Foundry Bridge: **6 testes passaram**. Collector, identidade, autorização, moedas e transporte incluídos na regressão geral do backend.
- Navegador real Edge/Playwright: inscrição → worker → relatório; relatório do Druida 20 com formas e magias; ranking com pódio/paginação/empates, estado vazio e classificação no nível 20; upload/recorte/token salvo/associação/duplicação/modos; cadastro real de Bruxo e Druida 20. Desktop e 390 px, sem overflow da página e **zero violações axe nas cinco superfícies auditadas**. Capturas e resultados locais em `node_modules/.cache/arena-ui/`.
- Painel Foundry: **9 grupos de verificação passaram** incluindo teclado, persistência, isolamento de usuário, reconexão, ausência de duplicação e polling oculto; auditoria axe aprovada. Artefatos em `node_modules/.cache/foundry-currency-panel-20261029/`.
- Docker local: build Node 20 Alpine passou; contêiner descartável **sem rede/volumes** executou WebP nativo e a matriz de **520 combinações de NPC/nível** no runtime Node 20, além do duelo Druida/Bruxo nível 20. A publicação posterior preparou imagens no próprio servidor, sem envio a registro externo.

### Limites explícitos

Humano puro e subclasses da tabela; outras raças/subclasses, talentos, multiclasse, Chain/familiars, outros terrenos do Círculo da Terra, outras formas de fera, magias fora do catálogo e efeitos personalizados seguem recusados com motivo. O contrato de combate original da Arena era de classe única; a lista genérica de itens de classe do Foundry não equivale a suporte multiclasse na Arena. O helper de slots multiclasse não habilita tais perfis. Armas prateadas e outras propriedades especiais sem capacidade mapeada são recusadas pelo adapter; a arma do pacto precisa ser uma arma corpo a corpo real. Artificer/conteúdo adicional não foi incluído sem uma fonte licenciada válida e autorização de uso.

Divine Intervention aplica a política explícita de Arena: efeito de Heal, com teste percentual real 10–19 e sucesso automático no 20. Não inventa outras intervenções. Consultas divinas e informações narrativas não são respostas automáticas de combate. Duelo termina no nocaute; não administra morte/morte permanente de Actor real. Não há transferência automática de XP/itens que antes eram marcados como entrega pendente.

### Revisão e publicação

Arquivos por responsabilidade: [inventário da expansão](arena-expansion-files-20261029.md). A publicação preservou alterações preexistentes, volume privado de imagens e backup do banco; aplicou somente migrations 038–040 e distribuiu backend/frontend e collector 4.2.0 compatíveis. Saúde, relatórios antigos, configuração de cobrança/prêmio e assets foram conferidos. Procedimento e resultados no [registro da publicação](arena-publication-20261029.md). Um rollback de aplicação deve preservar esquema aditivo, imagens e resultados novos; o script antigo de cinco arquivos do painel 4.1.1 não publica esta expansão.
