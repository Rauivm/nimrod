# Diário do Aventureiro e Crônicas

No perfil, abra **Diário** na ficha escolhida. O endereço contém o UUID de `player_characters.id`. Mudar o personagem no mural ou trocar a inscrição de uma missão pausada mantém o Diário das sessões anteriores.

## Como uma sessão entra no Diário

- A sessão de missão precisa estar encerrada, com data de encerramento, e a conta precisa constar na lista de jogadores daquela sessão.
- A presença precisa estar confirmada em `session_attendance`, vinculada à mesma missão e à ficha pertencente ao jogador. Inscrições, reservas, conexões, eventos de combate e lançamentos de recursos isolados não comprovam participação.
- A partir da migração 053, iniciar uma sessão congela as vagas aprovadas de jogador em `session_character_roster`. A ficha confirmada precisa coincidir com a escolhida. Um conflito ou uma escolha ausente impede a exibição. Sessões anteriores dependem do vínculo de presença já gravado, sem reconstrução pela inscrição atual.
- A linha do tempo usa `session_logs.started_at` em ordem crescente e apresenta datas em horário de Brasília. O nível do cabeçalho vem da ficha atual. O nível da sessão vem exclusivamente do registro feito na abertura. Os nomes dos companheiros são os nomes atuais das fichas com presença confirmada.
- Duas sessões da mesma missão contam como uma aventura. A marca de conclusão exige missão finalizada e evento `FINISH` associado àquela sessão em `mission_history`. Se o encerramento ocorreu fora de sessão, nenhuma ficha recebe uma conclusão presumida.
- O Diário não consulta partidas, recompensas da Arena, PV, notas privadas ou o Cemitério. O jogador só pode abrir os próprios Diários. A troca de proprietário ou a revogação de presença remove a participação da consulta.

## Crônicas

No próprio perfil do mestre, expanda **Crônicas das sessões**, escolha um personagem e use **Escrever crônica**. Salve até 1.200 caracteres de texto simples. **Publicar crônica** torna o mesmo texto visível no Diário de cada participante confirmado. **Retirar publicação** preserva o texto como rascunho privado e libera a edição. A página já aberta reflete as alterações na próxima consulta.

O servidor exige papel de mestre e vínculo como narrador ou mestre responsável na sessão. O mestre principal tem acesso global. Criar uma missão como jogador não concede permissão de narrar. A revisão impede uma gravação concorrente de sobrescrever outra. Não há disparo de avisos.

## Verificação e publicação

- Testes locais usam `MISSION_TEST_DATABASE_URL` na base descartável `127.0.0.1:55438/mission_audit_test`. Em `backend`, execute `npm test -- tests/diary.integration.test.js`. Em `frontend`, execute `npm run build` e `node verification/diary.mjs` com Edge instalado.
- Para a regressão do replay, use a base isolada da Arena em `127.0.0.1:55439/arena_test` via `ARENA_TEST_DATABASE_URL` e execute `node verification/arena-replay.mjs` em `frontend`.
- Após aprovação, confira a versão em execução, a fila e as sessões abertas. Valide backup e reversão antes de aplicar `053_adventurer_diary.sql`, atualizar o backend e depois o frontend. A abertura de sessões com captura de nível requer o backend novo.
- No retorno à versão anterior, restaure primeiro o frontend e depois o backend. Preserve as tabelas aditivas e os textos gravados. Compare registros de sessões e Arena, confira a saúde dos serviços e valide o acesso autenticado.
