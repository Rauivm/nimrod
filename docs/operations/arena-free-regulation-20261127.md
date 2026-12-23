# Arena Livre — pacotes adaptados para todos os personagens

Implementação de 27/11/2026. **Publicação seletiva concluída em 27/11/2026 às 10:35:01 (America/Sao_Paulo).** [Registro](arena-free-publication-20261127.md). O usuário confirmou que deseja os pacotes do Regulamento Arena v1 também nos duelos da Arena Livre, para todos os personagens.

O aviso anterior descrevia apenas as pendências das regras oficiais. A tabela agora apresenta duas colunas independentes: pacote adaptado e compatibilidade oficial. A Arena Livre abre no regulamento adaptado, com uma opção para retornar às regras oficiais.

## Comportamento

- As 12 classes e multiclasses, níveis 1–20, usam o mesmo pacote e balanceamento já implementados no regulamento dos torneios. Nenhuma alteração do motor ou da política de combate foi necessária.
- O jogador confere o pacote e marca o aceite antes do duelo. Trocar de personagem ou de modo desmonta o formulário e exige novo aceite. A autorização como adversário é separada da autorização oficial e pode ser retirada sem novo aceite.
- O aceite é vinculado ao pacote inteiro, à identidade, à versão da política e às condições do duelo. Fonte, nome ou condições relevantes alteradas invalidam o aceite anterior. O servidor regenera o perfil, confere propriedade e não aceita perfis enviados pelo cliente.
- Pareamento por nível exato: primeiro jogadores de outras contas com autorização válida para o regulamento; depois NPCs ativos, habilitados para Arena Livre e adaptáveis no mesmo nível. Sem adversário elegível, retorna conflito e não cria disputa.
- Inscrições repetidas são idempotentes. Inscrições oficiais e adaptadas recusam a reutilização cruzada da mesma chave. A disputa ativa é protegida pelo mesmo lock e índice usados nos outros modos.
- Duelo gratuito e não ranqueado, sem moeda, XP, itens, reputação, cota ou pontos oficiais. Snapshot, fila, worker, eventos imutáveis e relatório são compartilhados com os fluxos existentes. O histórico identifica o regulamento.
- Identidade incompleta, projeção ausente ou níveis/classes inconsistentes continuam bloqueados. Nenhum atributo ou documento do Foundry é alterado para contornar esses problemas.

## Verificação

Captura de **26/11/2026 às 23:04:13, America/Sao_Paulo**: 64 registros; os 49 pacotes disponíveis passaram novamente em seis simulações cada, total de 294. Os 15 bloqueados têm oito registros sem classe/nível válido, três projeções ausentes e quatro identidades inconsistentes. A captura foi conferida antes e depois. Essa é uma verificação offline, não uma consulta atual à produção.

A suíte completa passou em **439 testes / 56 arquivos**, com PostgreSQL descartável em `127.0.0.1:55439/arena_test` e schemas novos. Inclui oito testes novos de integração HTTP/worker e as integrações anteriores de duelos oficiais, torneios, economia e replays. Build/typecheck e lint dos três componentes alterados passaram.

A QA real da interface passou para o novo modo: aceite e sua retirada, troca de modo/personagem, ficha incompleta, duelo com worker e relatório persistido sem recompensas, identificação do regulamento no histórico e status independentes em todas as linhas da tabela. As quatro auditorias de acessibilidade (entrada e tabela, desktop e celular) passaram sem violações. A QA anterior `frontend/verification/arena.cjs` também passou, incluindo inscrição oficial, ranking, revisão 2024, mídia e torneio de dupla eliminação.

Evidências privadas locais em `node_modules/.cache/arena-character-status-20261127/`: `profiles.json`, `backend-tests.log`, `build.log` e logs/artefatos de QA visual.

## Montagem utilizada na publicação

A migration nova **047_arena_free_regulation.sql** cria somente a tabela de consentimentos adaptados, sem migrar ou reinterpretar consentimentos existentes. Deve ser aplicada antes de ativar o backend novo.

O workspace contém a expansão oficial 3.1.0 ainda não publicada e muitas alterações anteriores. Não publicar o workspace integralmente nem aplicar a 045 por consequência desta correção. Preparar uma camada sobre as fontes efetivamente publicadas, preservando os motores oficiais e o regulamento existente. As filas antigas de publicação não fazem parte desta implementação.

Arquivos de runtime envolvidos: `freeRegulationService.js`, integração em `arenaService.js`, duas rotas em `routes/arena.js`, ajuste de mensagem em `matchSubmission.js`, `FreeRegulationEntry.jsx`, `CharacterValidationPanel.jsx`, `ArenaPage.jsx` e migration 047. O servidor e os scripts de verificação recebem mudanças somente para QA sintética.

O Docker Desktop estava parado e foi iniciado para executar os testes. Os contêineres com política de reinício subiram automaticamente; o PostgreSQL descartável `nimrod-arena-test` foi conferido por nome, banco e bind de porta antes de ser iniciado explicitamente. Nenhuma publicação remota foi executada.
