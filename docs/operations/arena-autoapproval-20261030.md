# Projeção v2 e aprovação automática — publicação após 02h

**Status: publicado e verificado em produção em 30/10/2026**, após a retomada autenticada pelo usuário. Nimrod Sync 4.2.1 público conferido; 36 fichas receberam a projeção v2 pelo fluxo real após o login GM. Não repetir os scripts desta implantação nem reaplicar a migration 041.

## Autorização e janela

O usuário relatou “Ressincronize a ficha com a projeção de combate v2 do Nimrod Sync” e pediu aprovação automática. Depois determinou: **não atualizar o servidor antes de 02h, pois os jogadores estão usando o mundo**. A publicação está agendada para **30/10/2026 às 02h10 America/Sao_Paulo (05h10 UTC)**. Preparação e testes são locais; nenhuma modificação/reinício remoto antes da janela. Não fazer commit ou push Git.

Automação existente atualizada: `concluir-publica-o-da-arena-nimrod`, heartbeat desta conversa (`01a1706f-ed8d-7431-afb8-e590352a24f5`), execução única às 02h10. O vínculo foi conferido no arquivo da automação. Não criar outra implantação nem executar filas/scripts anteriores da expansão já publicada.

## Diagnóstico

O collector 4.2.0 produz `arenaSource.combatSchema=2` e `combatFlags`, mas o schema Zod de `/sync` e `/sync/full` da ponte não declarava esses campos e os removia antes de enfileirar. Por isso uma ressincronização poderia continuar chegando ao backend sem a versão exigida. Os testes anteriores de transporte da ponte usavam uma projeção legada e não cobriam essa perda de metadados. O teste de regressão agora atravessa o parser real das duas rotas.

## Alterações publicadas

- Ponte: preservar explicitamente `combatSchema` e `combatFlags`, recusar versões desconhecidas e manter compatibilidade com payloads legados. Nenhum passthrough geral ou mudança de autenticação.
- Nimrod Sync 4.2.1: import do collector com versão na URL para evitar dependência antiga em cache. Não exige reiniciar o processo Foundry; clientes precisam recarregar o mundo para obter a versão nova.
- Backend: ao abrir a Arena ou validar uma inscrição/consentimento próprios, manter aprovações válidas e validar automaticamente fichas completas e inequívocas com o mesmo adapter usado pelo mestre. Não remover restrições de regras, classe, nível, CA, efeitos, magias ou equipamentos. Aprovação não cria partida, consentimento ou movimentação de moeda.
- Migration 041: modo de aprovação `manual`/`automatic`, seleção persistida, atribuição correta: automática sem usuário aprovador; manual com GM. Preservar reputação e aprovações anteriores.
- Escolhas não inferidas: estilo ausente, arma versátil sem definição de mãos, duas armas sem principal/offhand definido, focos/armaduras ambíguos e escolhas de classe não identificadas exigem revisão. Escolhas anteriores reais do GM podem ser reutilizadas e sempre passam novamente pelo adapter. Não inventar ancestral dracônico, Segredos Mágicos, inimigos favoritos, formas de fera vistas ou outras decisões do jogador.
- Interface: explicar aprovação automática e revisão das exceções.

## Estado de trabalho e conexão

Estado operacional: `node_modules/.cache/arena-autoapproval-20261030/state.json`. Nova fila exclusiva: `node_modules/.cache/arena-autoapproval-20261030/commands/`. Nunca reproduzir as filas antigas.

A conexão Git SSH nova foi aberta somente para autenticação e está aguardando resposta do usuário. Sessão local `91836`; `connection.log` vazio significa que a autenticação ainda não terminou. Nenhuma chave, senha ou ampliação de acesso foi criada. Se não for possível autenticar, a automação deve preservar o pacote e informar o bloqueio; não pode prometer publicação sem autenticação.

## Procedimento obrigatório de publicação

1. Confirmar no relógio do servidor e do agente que passou de 30/10/2026 05h10 UTC. Antes disso, somente trabalho local e autenticação SSH.
2. Confirmar pacote concluído e testes aprovados no estado. Se estiver incompleto, não publicar.
3. Fazer inventário/guardas de hashes e versões remotas, backup do banco e fontes, imagens anteriores e volume de mídia. Preservar entrada **0 PO** e prêmio **0 PO**.
4. Verificar combates `queued`/`running`; esperar sem cancelar ou interromper jogadores. Não reiniciar Foundry, DB, Redis, worker da ponte ou serviços alheios.
5. Aplicar somente migration 041 e o pacote desta correção. A expansão anterior e migrations 036–040 já estão instaladas.
6. Preparar backend, ponte e frontend a partir das imagens em execução; não capturar contêiner de produção com segredos. Usar novo prefixo de assets `/arena-release-20261030/` e manter os arquivos anteriores. O Docker remoto tem operações de metadata muito lentas; preferir preparação isolada sem rede/volumes quando não há dependências novas. Conferir modos 0644 e 0755 nos diretórios.
7. Recriar somente os serviços necessários, atualizar o DNS dos proxies por reload e conferir saúde/autenticação/assets. Fazer diagnóstico de projeção e elegibilidade com dados reais em memória, sem criar partidas, inscrições, cobranças ou prêmios de teste em produção.
8. A API GET `/arena` passa a persistir aprovações automáticas dos personagens do usuário. Para uma auditoria sem alterar aprovações reais, usar o adapter em memória; uma visita normal do jogador à Arena pode criar uma aprovação legítima.
9. Registrar resultado, parar a automação e encerrar a conexão própria após as verificações. Não restaurar dump por cima de atividade nova. Após existirem aprovações automáticas, um rollback deve respeitar a nova atribuição; não falsificar aprovação manual nem remover dados.

## Pacote preparado

Artefato: `node_modules/.cache/arena-autoapproval-20261030/package.tgz`; manifesto e checksum em `manifest.json` e `package-result.json`, no mesmo diretório. Contém **10 arquivos de fonte/guia** e **61 assets compilados**. Nenhuma dependência ou lockfile foi alterado. Os outros **113 arquivos de fonte do frontend** foram conferidos contra a versão anteriormente publicada para evitar incluir alterações alheias ao pedido. Arquivos de Source of Mana e outros diretórios de build não foram incluídos.

`upload-after-window.sh` é uma rotina de staging com trava de data/hora e checksum. **Não foi colocada na fila SSH.** Antes da janela, não copiar nenhum script para `commands/`. Na janela autorizada, conferir estado/autenticação/checksum e enfileirar esse script uma única vez via arquivo `.tmp` renomeado atomicamente para um novo `.sh`. Ele cria um backup privado, confere as fontes e imagens remotas, verifica a migration pendente e a economia e salva dump/fontes/uploads. Ele **não substitui os serviços**: a ativação ainda segue o procedimento acima, após conferir o inventário e a quiescência reais. O diretório remoto é registrado em `/tmp/nimrod-arena-autoapproval-20261030-location`.

Preparação das imagens sem novas dependências: usar clones isolados das imagens inventariadas, nunca contêineres de produção. No backend, copiar `automaticApproval.js`, `arenaService.js` e migration 041; na ponte, `src/syncRoutes.js`; no frontend, instalar o `dist` preparado tanto na raiz quanto em `/arena-release-20261030/`, preservando os assets anteriores. O nginx publicado já suporta prefixos numéricos de release. Não recriar o worker da ponte. Atualizar os dez arquivos de host por troca atômica, somente após validar as imagens e a janela. Recarregar os dois proxies depois da troca de backend/ponte.

## Validação local concluída

- Backend: **532 testes passaram** em 47 arquivos; 18 testes de missões não relacionados foram explicitamente ignorados pela configuração de execução. As quatro novas integrações usam PostgreSQL/HTTP reais e atravessam collector → parser da ponte → rota autenticada de push → persistência → aprovação ao abrir a Arena.
- Os cinco testes unitários de aprovação incluem **520 combinações de modelo/nível** com decisões anteriores reais de revisão, além de fichas novas inequívocas e rejeições de regras, CA, equipamento e escolhas inválidas.
- Atribuição manual/automática, idempotência e concorrência verificadas. Nenhuma aprovação cria consentimento, combate, recompensa ou operação de moeda; permissões de dono/GM permanecem exigidas. Reputação e revisão manual válida são preservadas.
- Ponte: **7 testes passaram**, incluindo preservação v2 nas duas rotas, compatibilidade legada e recusa da versão desconhecida.
- Frontend: **59 testes passaram**, TypeScript/Vite e ESLint passaram. Prefixo de build `/arena-release-20261030/`.
- Navegador IAB, ambiente local isolado e dados sintéticos: ficha válida liberada automaticamente, falta de projeção v2 bloqueada com orientação e estilo ambíguo bloqueado para revisão. Não foi iniciado combate nem dado consentimento na interface. Captura: `node_modules/.cache/arena-autoapproval-20261030/automatic-preview.png`. Prévia e servidor temporários encerrados após a conferência.
- Sintaxe Python da rotina adiada de preflight conferida localmente. A fila SSH nova continua vazia e o servidor remoto não foi alterado nesta correção.

Na preparação, a autenticação SSH era a única dependência externa pendente. O servidor permaneceu na expansão 4.2.0 até a retomada autenticada e a ativação registrada abaixo.

## Execução agendada — 30/10 às 02h10

A janela autorizada foi alcançada e o pacote foi novamente conferido: SHA-256 `7e857c644aa33d9038295b67a27c0ea1e7db88e6d6f1e401ca8450defb805740`, dez fontes/guias e 61 assets compilados. A sessão SSH 91836 permanece sem autenticação; o log da conexão está vazio e a fila nova tem zero comandos. A publicação foi bloqueada antes de qualquer upload, migration ou reinício. O servidor não foi alterado.

Estado registrado como `blocked-ssh-authentication`. O agendamento de execução única foi removido para não repetir tentativas que dependem do usuário. O trabalho e os artefatos permanecem preservados. Após autenticar a conexão e solicitar a retomada, conferir novamente horário, versões remotas e ausência de combates antes de publicar; não reproduzir filas antigas nem armazenar senha.

## Retomada e publicação concluída

O usuário autenticou uma nova conexão após a janela. As tentativas anteriores que haviam expirado não executaram a publicação. A conexão efetivamente usada foi a sessão local 92212, com fila exclusiva desta correção. Nenhum commit ou push Git foi realizado.

- Backup privado: `/home/raui/.local/state/nimrod/arena-autoapproval-20261030-lEpCU3`, contendo dump validado com pg_restore, fontes e uploads anteriores, imagens para reversão e logs. Conferência de fonte/imagem sem diferenças concorrentes e **zero duelos ativos** antes da ativação.
- Migration **041** aplicada em transação e registrada. Somente backend, ponte receptora e frontend recriados; Foundry manteve o mesmo processo. DB, Redis e worker da ponte mantiveram seus contêineres, sem reinícios.
- Imagens preparadas em clones isolados, sem ambiente/volumes de produção. No servidor, Node 20.20.2 validou as 520 combinações; Node 22.23.4 validou collector → duas rotas da ponte e rejeição de schema desconhecido. Nginx passou na validação. Não se capturou imagem de contêiner de produção.
- Ativação terminou com código **0** e marcador `AUTOAPPROVAL_PUBLICATION_COMPLETE`. Dez fontes e 61 assets conferidos por SHA-256; prefixo `/arena-release-20261030/`, arquivo JS inexistente retorna 404, rotas públicas e tutorial respondem 200.
- API autenticada conferida diretamente e pelos dois proxies. Administração sem autenticação retorna 401; ranking aceita os 20 níveis. **Nove combates reais anteriores** foram reproduzidos sem diferenças. Hashes auditados de partidas, eventos, recompensas, rankings, configurações, consentimentos, operações de moeda, NPCs e aprovações anteriores permaneceram iguais na troca.
- Economia preservada: entrada **0 PO**, prêmio **0 PO**, cota móvel **5**, reputação +1 por vitória. Nenhuma partida, consentimento ou operação de moeda de teste criada em produção.
- Arthur Dent continuou elegível: Guerreiro nível 2, PV máximos 16. A interface autenticada real carregou `/arena-release-20261030/assets/index-BXbg-q8A.js`, mostrou a nova explicação e o botão de disputa habilitado. Captura de produção: `node_modules/.cache/arena-autoapproval-20261030/published-arena.png`.
- Manifesto público 4.2.1 e entrada `nimrod-sync.js` conferidos contra o pacote por SHA-256. Após o usuário entrar no mundo como GM, o console confirmou o collector `?v=4.2.1` e sincronização inicial de 36 Actors. O banco confirmou **36 projeções v2**; Arthur permaneceu elegível. Foi observado o transporte real, sem alterar Actors ou fabricar dados no banco.
- Na análise em memória das 39 fichas ativas: uma elegível preservada; 38 ainda sem aprovação atualizada, sendo três sem projeção nova, 25 com origem 2014 não identificada na classe e dez sem classe única identificada ou com multiclasse. A aprovação automática não elimina essas exigências; as pendências continuam explícitas e exigem dados completos ou revisão do mestre.
- Contêineres temporários de preparação/verificação removidos após confirmação de rótulo próprio e estado parado. Backup, imagens anteriores e mídias mantidos.

Imagens finais: backend `sha256:8d54fa1a6f078c31d4b159b5759623d1efc3d04beb393ae25777cc1f214b4f22`, ponte `sha256:833c0c7702cb5a4b7deb5833cd9cc83d9ff29bf95b8f0a420676906d0c294662`, frontend `sha256:cb30bc5022876099bce39e2229613b96285aa02fa16cdd43bd32670c166bed2e`.

Evidências: `publication-result.json`, `live-sync-validation.json` e `state.json` no diretório local desta correção; `publication-result.json`, `audit-before.json`, `audit-after.json`, `release.log`, `migration.log` e `cleanup-exit` no backup remoto. O agendamento anterior permanece removido; esta retomada foi concluída nesta conversa.

## Revisão posterior das 39 fontes oficiais

Após o usuário informar o uso do Plutonium e proibir mudanças nas fichas do Foundry, as 39 fontes sincronizadas foram inspecionadas individualmente no painel GM. Os textos genéricos do adapter acima eram o primeiro bloqueio, não uma classificação completa: 33 projeções atuais contêm itens de classe **PHB 2024 / regras 2024**, oito delas multiclasse; duas projeções não têm classe e são nível 0; três estão sem schema v2 atual. Duas dessas projeções antigas também contêm PHB 2024. Arthur Dent permaneceu apto no adapter legado, sem reaprovação ou alteração de ficha. Consulte [o relatório completo](../verification/arena-character-review-20261030.md) e [a correção separada do diagnóstico](arena-diagnostics-20261030.md). A falta de suporte 2024 no Nimrod não deve ser contornada mudando a origem oficial das fichas ou confirmando 2014.
