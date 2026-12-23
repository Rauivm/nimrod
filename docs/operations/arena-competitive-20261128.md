# Arena: badges, NPCs aleatórios e competição — 28/11/2026

Publicada em 28/11/2026, conforme [registro da publicação seletiva](arena-competitive-publication-20261128.md). A rodada real de 27/11 e o ranking histórico não foram convertidos ou reprocessados. A nova competição nasce desativada e sem temporada. Nenhum teste desta alteração usou o banco de produção.

## Diagnóstico e compatibilidade

As duas Arenas Livres consultavam NPCs por `updated_at,id` e escolhiam o primeiro perfil válido. Isso tornava o adversário previsível. Havia restrição de nível exato tanto no SQL/submissor quanto no motor compartilhado. O ranking existente conta 3/1/0 pontos por nível; não é um MMR. O regulamento adaptado não tinha classificação competitiva própria.

Foram reaproveitados validação/projeção do Foundry, consentimentos e identidade, submissão de snapshots, bloqueio de personagem, motor, worker com leases, relatórios, mídia e torneios. Não houve alteração do coletor, inventário, recursos, moedas ou progressão da campanha. As rotas históricas conservam seus contratos e recompensas. A Arena Livre oficial ainda apresenta o ranking histórico por compatibilidade; o novo ranking fica em uma seção própria.

## Badges

| Conquista | Condição |
| --- | --- |
| Primeiro duelo | Uma partida concluída, inclusive contra NPC |
| Primeira vitória | Vitória contra personagem de outra conta |
| Veterano | Dez partidas concluídas contra outras contas |
| Imparável | Três vitórias PvP consecutivas |
| Campeão de torneio | Campeão de torneio com pelo menos duas contas de jogadores |
| Espírito esportivo | Concessão do mestre, com justificativa |
| Distinção da Arena | Concessão do mestre, com justificativa |

Concessões automáticas ocorrem na transação de conclusão; reprocessamentos não duplicam badges. O mestre concede/revoga distinções no painel e pode revogar uma conquista em revisão. Conquistas automáticas não podem ser concedidas manualmente sem evidência. Revogações ficam registradas e não são automaticamente desfeitas pelo próximo combate. Os eventos são imutáveis.

Badges aparecem na ficha do perfil, na Arena, no pódio histórico e no ranking/perfil competitivo. Emblemas de patente são independentes das conquistas. Badges não concedem PdL, ouro, XP ou reputação. Lotes de demonstração identificados por `batchId`/`automatedTest` não geram conquistas; o lote real anterior não foi retroativamente premiado. Não houve backfill silencioso do histórico.

## NPCs aleatórios

`npcSelection.js` usa Fisher–Yates com `crypto.randomInt`. A escolha continua limitada a NPCs ativos, modo permitido, categoria, perfil válido e regras/nível compatíveis com cada modalidade. Adversários ainda não encontrados recentemente têm preferência; quando todo o conjunto já foi enfrentado, o mais antigo volta primeiro. A lista curta considera os três últimos NPCs distintos do personagem. NPCs inválidos são descartados pela validação habitual, sem relaxar elegibilidade.

A rotação é compartilhada pela Arena Livre oficial, adaptada e pelo fallback competitivo. A Arena Livre mantém o pareamento exato atual. O sorteio altera a seleção futura; snapshots e sementes antigos permanecem intactos.

## Força da ficha e MMR

O modelo `engine-anchors-bt-1.0.0` ajusta Bradley–Terry a resultados de simulação, em escala logística de rating. Usa 60 referências de três classes nos níveis 1–20, separadas por motor/regras. Cada ficha é comparada a referências do seu nível e vizinhos, com ambos os lados da iniciativa, usando sementes reproduzíveis. São 12–18 simulações por pacote/estratégia; o resultado fica em cache.

`poder_base` é a média calibrada das referências daquele nível; `poder_ficha` é o desvio medido dessa média. `MMR = poder_base + poder_ficha + residual`. Não há um segundo bônus arbitrário por PV, CA, nível ou magia. Recursos, equipamentos, multiclasse, cura, controle e economia de ações só afetam o resultado na medida em que o motor realmente os executa. As características não suportadas continuam bloqueadas pelos validadores. Nome e identidade do personagem não alteram a chave mecânica do cache.

O residual é atualizado pelo Glicko-2, considerando resultado, adversário, RD e volatilidade. Implementação e exemplo numérico baseados no [documento original de Mark Glickman](https://glicko.net/glicko/glicko2.pdf). **Adaptação explícita:** um duelo equivale a um período de rating para permitir liquidação imediata; a inatividade aumenta a incerteza em escala diária. Isso deve ser acompanhado por Brier Score e recalibração, não apresentado como ajuste definitivo para toda população.

Alterações aceitas pelo upsert monotônico do Foundry alimentam uma outbox de versões. O worker recalcula a força, preservando residual, PdL, vitórias e histórico. Um pacote diferente amplia a incerteza; uma repetição idêntica não cria nova versão. Cálculos longos ficam fora da transação. Antes de aplicar o resultado, são conferidos a revisão da fonte, o rating, a temporada e a ausência de combate confirmado. Projeções inválidas são auditadas e impedem novas inscrições; não apagam resultados anteriores.

Além disso, cada ciclo da fila valida novamente vínculo, atividade, regras e fonte. Mudanças durante a espera atualizam o pacote; mudanças após confirmação não alteram a partida. A ficha competitiva da temporada é persistida para que edições narrativas futuras não movam personagens entre filtros de temporadas encerradas.

## Fila e integridade

Inscrição persistente no PostgreSQL, cancelável antes de confirmar. Fechar o navegador não cancela a busca. O cliente envia apenas personagem, estratégia, regras e aceites; nunca define força, resultado ou PdL.

| Espera | Janela inicial de MMR |
| --- | --- |
| 0–30 s | ±50 |
| 30–60 s | ±100 |
| 60–120 s | ±150 |
| 120–180 s | ±200 |
| ≥180 s | ±250 |

Também se aplicam limite absoluto de diferença, probabilidade, distância de nível, mesmo motor/regras/modelo, disponibilidade, contas distintas, cota móvel e repetição de adversários. Inicialmente: diferença máxima de três níveis, probabilidade entre 25% e 75%; atravessar marcos 5/11/17 exige faixa mais estreita de 35%–65%. Esses valores são propostas iniciais guardadas por configuração, com limites máximos no backend. Aumentar a espera nunca remove as barreiras absolutas.

Pareamentos priorizam probabilidade próxima a 50%. A inspeção dos candidatos roda em páginas com rotação para não deixar permanentemente presos os candidatos além da primeira página. Buscas expiram em 900 s por padrão. Duas réplicas usam o mesmo advisory lock e índices únicos; uma ficha não pode estar simultaneamente buscando em uma modalidade e entrando em outra. As chaves de idempotência também são protegidas entre modalidades.

Cada confirmação guarda um registro privado imutável com rating anterior, residual, poder, desvio, volatilidade, PdL, versão da fonte/pacote/modelo, algoritmo, regras, motor, timestamp e hash. O snapshot público habitual conserva a ficha completa usada na simulação. As duas liquidações usam o mesmo estado anterior; eventos, ratings, PdL e badges são transacionais. Uma falha parcial desfaz a liquidação e o lease normal permite recuperação. Resultados concluídos não são reescritos.

Contra farming: limite por par de contas, inclusive com personagens alternativos; cota móvel; limite do residual em torno da força medida; NPCs sem impacto competitivo; autorização de origem e revalidação. Sinais e intervenções ficam auditáveis. Não há punição automática por derrotas ou por um placar suspeito. Como o duelo é automatizado, desconectar depois de confirmar não permite abandonar ou evitar a derrota.

## Patentes, temporadas e economia

Ferro, Bronze, Prata, Ouro, Platina e Diamante têm divisões IV–I, de 100 PdL. Acima vêm Mestre, Grão-Mestre e Lendário. Os dois últimos exigem população mínima, partidas e atividade, além de posição percentual por regulamento/motor. Os critérios estão centralizados em `APEX_POLICY`; o maior patamar conquistado fica persistido.

Posicionamento padrão de dez partidas PvP, configurável para cada temporada. Cada vitória/derrota elegível altera PdL, com ganho/perda entre 15 e 40 conforme expectativa e convergência residual; empate não altera PdL. Um adversário mais forte aumenta o ganho esperado de uma vitória. Alterar a ficha não promove nem concede PdL.

Encerramento aguarda partidas confirmadas; buscas pendentes são canceladas. Histórico, melhor patente e classificação anterior permanecem. A temporada seguinte conserva inicialmente 75% do residual, amplia a incerteza e reinicia PdL/posicionamento. O ranking público filtra regulamento, temporada, nível e classe; oferece estatísticas, sequências, conquistas e histórico, sem MMR numérico.

O documento original solicita reset parcial configurável, sem definir duração de três meses. A implementação atual abre e encerra temporadas por ação do mestre; não há agendamento de reset trimestral automático. Essa ausência foi conferida com a pergunta do mestre em 28/11/2026 e mantida na publicação.

**Decisão econômica documentada antes de ativação:** a nova modalidade usa entrada e recompensas econômicas zeradas. Não reutiliza o `ranked` legado para pontuar no ranking antigo, nem altera seus saldos, cota, moedas, XP, reputação ou torneios. NPCs competitivos estão desativados inicialmente; quando habilitados pelo mestre, exigem aceite explícito e espera mínima. Seus resultados não dão MMR, PdL ou posicionamento. Não há premiação sazonal econômica automática; sua adoção exige uma regra econômica específica.

## Persistência, API e administração

Migration **048**: badges e eventos. Migration **049**: configuração, temporadas, modelos imutáveis, cache de força, ratings por temporada/regras/motor, fila, snapshots privados, resultados idempotentes, auditoria e outbox da fonte. As tabelas antigas não são truncadas ou reclassificadas.

| Contrato | Uso |
| --- | --- |
| `GET /arena/badges` | Catálogo |
| `GET /arena/characters/:id/badges` | Conquistas públicas autenticadas |
| `POST /arena/admin/badges` | Conceder/revogar, com justificativa |
| `GET /arena/competitive` | Estado privado do dono, com MMR removido |
| `POST /arena/competitive/queue` | Inscrição e aceites explícitos |
| `DELETE /arena/competitive/queue/:id` | Cancelamento antes da confirmação |
| `GET /arena/competitive/ranking` | Classificação pública sem MMR |
| `GET /arena/competitive/characters/:id` | Perfil, temporadas e histórico público |
| `GET /arena/admin/competitive` | Configuração, modelos, ratings privados, auditoria e métricas |
| `POST /arena/admin/competitive/settings` | Configurar e invalidar aceites antigos |
| `POST /arena/admin/competitive/seasons` | Abrir/encerrar temporada |
| `POST /arena/admin/competitive/models` | Importar modelo calibrado e conferir hash/motor |
| `POST /arena/admin/competitive/adjust` | Ajuste residual justificado, fora de combate |

Todos exigem autenticação; operações administrativas verificam GM/GM_PRINCIPAL no servidor. Dados extras da inscrição são rejeitados. O painel do mestre expõe controles, badges, importação de calibração, ratings privados e auditoria. O ajuste residual também tem contrato administrativo próprio. Métricas atuais: buscas, pareamentos, cancelamentos, expirações, P50/P95/P99 de espera e Brier dos resultados elegíveis.

O domínio matemático é verificado em modo TypeScript estrito via JSDoc. Serviços permanecem em JavaScript ESM conforme o repositório, com schemas HTTP, constraints e validações no servidor.

## Calibração e verificação

`backend/verification/arena-competitive-calibrate.mjs` executa calibração offline sem importar o banco. Os três modelos versionados estão em `backend/verification/competitive-models/`. `arena-competitive-evaluate.mjs` testa independentemente as 12 classes nos níveis 1, 5, 11, 17 e 20. Total executado: **8.208 simulações** (3.600 de calibração, 2.808 de medição e 1.800 de validação independente).

| Conjunto | Brier de calibração, holdout 240 | Brier independente, 600 partidas | Brier nos pares aceitos |
| --- | --- | --- | --- |
| 2014 | 0,1864 | 0,0657 | 0,2269 |
| 2024 | 0,0969 | 0,0599 | 0,2339 |
| Regulamento | 0,2294 | 0,0891 | 0,2315 |

O holdout independente inclui muitos confrontos distantes, naturalmente fáceis de prever; não se deve comparar seu Brier agregado diretamente ao subconjunto equilibrado. Poucas partidas por combinação não provam uma probabilidade real de 50% para toda build. As referências são iniciais e devem ser ampliadas com dados reais, outros equipamentos, multiclasse, consumíveis e estratégias. Não confundir a calibração do motor com equilíbrio oficial de D&D.

Evidência numérica: [arena-competitive-simulation-20261128.json](../verification/arena-competitive-simulation-20261128.json). Testes locais e UI: `node_modules/.cache/arena-competitive-20261128/`. A verificação de interface usa API, PostgreSQL e workers reais em schema descartável, incluindo concessão manual, aceites, fila, combate, PdL e ranking. Desktop/celular e auditoria WCAG são automatizados em `frontend/verification/arena-competitive.cjs`.

Resultado executado: **462 testes em 59 arquivos, todos aprovados**, sem skips. Após a última proteção do posicionamento por temporada, as **13 integrações competitivas** passaram novamente. Typecheck do domínio matemático, typecheck/build do frontend e ESLint dos dez componentes/páginas alterados passaram. A interface passou em seis auditorias WCAG A/AA (três telas, desktop 1440 px e celular 390 px), sem violações. Foram inspecionadas as capturas reais. Resumo e hashes dos arquivos: [arena-competitive-20261128.json](../verification/arena-competitive-20261128.json).

## Implantação progressiva e retorno

1. Preparar uma distribuição seletiva a partir das imagens atualmente publicadas. O workspace também contém trabalho oficial 3.1 anterior; **não publicar a árvore inteira** para ativar este recurso.
2. Preservar os motores históricos, inclusive o regulamento congelado publicado. Os novos drivers têm IDs `arena-competitive-2014-1.0.0`, `arena-competitive-2024-1.0.0` e `arena-competitive-regulation-1.0.0`. Modelos devem ser regenerados se o conteúdo do driver mudar.
3. Validar release Linux, migrations e backup contra a versão efetivamente publicada. Aplicar 048/049 sem reaplicar migrations não relacionadas. Nenhuma etapa foi executada em produção nesta tarefa.
4. Publicar badges e rotação de NPCs; manter competição desativada. Importar modelos correspondentes à distribuição revisada e abrir uma temporada no painel.
5. Ativar a modalidade por configuração justificada após avaliar os limites iniciais. Monitorar espera, repetição e Brier. Não converter a rodada de demonstração anterior em PdL.
6. Para retornar, desativar a flag; buscas não confirmadas são invalidadas e partidas confirmadas conservam suas regras. Encerrar somente depois de liquidar os combates. Preservar tabelas e histórico. Um rollback de imagem deve manter os drivers necessários para terminar partidas competitivas já confirmadas.

## Limites e continuação

Implementados: badges, sorteio/rotação de NPCs, fundação competitiva versionada, força por simulação, residual Glicko-2, sincronização assíncrona, fila flexível, snapshots, liquidação, patentes, temporadas, ranking, perfis, administração e verificações locais.

Não constituem aprovação definitiva: pesos/modelos e políticas iniciais, justiça de toda combinação de builds ou capacidade horizontal da produção. Ainda exigem validação operacional no ambiente de destino: teste de carga/soak em múltiplas réplicas, expansão do corpus e calibração longitudinal. Gráficos administrativos detalhados por subclasse, classificação de redes de win trading e premiação sazonal econômica são extensões, não funcionalidades simuladas por dados fictícios. Não há reprocessamento destrutivo de resultados históricos nem punição automática baseada apenas em suspeita.
