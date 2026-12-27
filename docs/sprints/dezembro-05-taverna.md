# Dezembro · Sprint 5 — Taverna interativa

A entrada **Taverna** do menu abre `/lobby/html5`. Esta entrega parte do Diário em `693cb6e`. O roteiro isométrico antigo de outubro e a instância separada de Source of Mana continuam preservados. O salão usa o mapa Pixi, a seleção de fichas e a conexão autenticada já existentes. Os protótipos de carta alta e serviço no balcão de Mana inspiraram as regras do salão.

## Como jogar

1. Entre com uma ficha ativa, viva e vinculada. Para andar, clique no piso ou use o teclado com o mapa em foco. Os botões de destino também funcionam por toque, Tab e Enter.
2. Converse com quem estiver a até quatro casas de distância. A contagem exclui seu próprio personagem e pessoas ausentes. As falas de até 180 caracteres e os gestos aparecem no painel. O balão mostra um trecho por cerca de oito segundos. Quando os avatares estão juntos, a fala mais recente fica em primeiro plano.
3. O **Quadro de desafios** mostra os lugares disponíveis. Selecione uma mesa ali, no mapa ou no mural. A aproximação abre o painel. **Abrir para a turma** aguarda uma segunda pessoa, que precisa chegar à mesma mesa e escolher **Sentar à mesa**. Também é possível jogar com Nara, a taverneira.
4. Em **Duelo de dados**, cada participante lança dois dados de seis faces. A soma maior vence. Em **Carta alta**, cada um recebe uma carta de um baralho de 52 cartas sem reposição. Ás vale mais e naipes não desempatam. Depois das duas decisões, o servidor gera os valores e mostra o resultado. A revanche exige as duas confirmações.
5. No **Balcão**, escolha o chá ou o suco de Nara para compartilhar um gesto com a roda. Nenhuma bebida é adicionada à ficha.

## Limites e autorização

- O WebSocket existente valida a conta e a sala confirma a ficha na entrada e periodicamente. Cada intenção usa a sessão ativa. O servidor deriva identidade e distância das posições que controla. Uma conta ocupa um avatar por vez.
- O cliente envia `HUB_SAY`, `HUB_EMOTE` ou `HUB_TABLE`. O servidor filtra as falas antes do envio individual, recusa campos extras e limita a frequência de envio. O navegador mantém as últimas 40 falas recebidas, apagadas ao sair ou reconectar. Nenhuma mensagem é gravada em banco ou enviada ao canal geral.
- As duas mesas são públicas no salão. Cada uma tem dois lugares, com uma única partida ativa. O servidor valida a distância de 1,35 casa do ponto de aproximação, o lugar, a fase e o identificador da rodada. O sorteio usa `crypto.randomInt`. O resultado é público, sem cartas ou valores ocultos antes da revelação.
- A espera, o jogo e o resultado têm janelas de 45 segundos. Sair, afastar-se, ficar ausente, perder a autorização ou desconectar libera a mesa. A sala vive em um único processo e reiniciar o backend encerra as partidas.
- Sem apostas, recompensas, placar persistente, downtime, novas rotas HTTP ou migrações. O mural mantém o link para as missões reais. O portal preserva a ação explícita de abrir o Foundry.

## Validação local

Em `backend`, rode `npm run test:hub`. Em `frontend`, rode `npm run lint`, `npm test`, `npm run build`, `npm run test:hub:ui`, `npm run test:hub:multiplayer` e `npm run test:tavern`. Os testes de navegador exigem Edge, usam perfis isolados e salvam as novas capturas em `frontend/node_modules/.cache/tavern/`. O servidor local da verificação usa WebSocket real, fichas sintéticas e nenhuma conta de produção.

A regressão ampliada usa exclusivamente bancos PostgreSQL descartáveis em loopback, `mission_audit_test` na porta 55438 e `arena_test` na 55439. Configure `MISSION_TEST_DATABASE_URL` e `ARENA_TEST_DATABASE_URL` para essas bases e aponte `DATABASE_URL` para a base de missões descartável. Execute a configuração Vitest social-hub com `NIMROD_HUB_FULL_SUITE=1` em série. Para o Diário e o replay, rode `node verification/diary.mjs` e `node verification/arena-replay.mjs` em `frontend`. O teste do portal usa uma resposta local controlada. Não abre mesa de verdade.

## Plano para eventual publicação

1. Verificar a versão e a configuração efetivamente em execução, identificar e preservar as imagens anteriores e validar o Compose de reversão. Confirmar janela sem sessões, partidas ou filas ativas e avisar sobre a reconexão da sala. Não tocar no volume do Mana nem reiniciar o Foundry.
2. Antes de ativar, fazer backup restrito de PostgreSQL com `pg_dump -Fc`, validar a leitura com `pg_restore --list` e a decodificação completa. Registrar quantidades e integridade dos vínculos, crônicas, eventos de batalha e recursos das fichas.
3. Validar imagens e atualizar só backend e frontend, nessa ordem. Conferir a saúde, o encaminhamento do WebSocket e o nginx. Verificar a tela de Taverna e a leitura da Arena e do Diário. Comparar os indicadores de integridade. Não usar fichas de produção para testes de jogo.
4. Em caso de falha, reativar as imagens anteriores do frontend e do backend, conferir o proxy e repetir as leituras. A reversão não requer restauração do banco. Preservar alterações legítimas feitas pelos jogadores.
