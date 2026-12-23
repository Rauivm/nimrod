# Publicação da Arena — 28/11/2026

Publicação concluída em **28/11/2026 13:47:53 -03:00** em https://nimrod.raui.uk/arena. Badges, sorteio/rotação de NPCs e infraestrutura competitiva publicados. A competição permanece **desativada**, sem temporada; os três modelos calibrados estão disponíveis para administração. **Não há reset trimestral automático.**

## Validação e preservação

- 139 testes Linux passaram em 19 arquivos, em PostgreSQL descartável sem rede de produção. O primeiro ensaio excedeu 30 s na preparação; a repetição com limite de hook de 120 s passou integralmente, sem alterar o produto.
- A interface da candidata foi verificada com API, PostgreSQL e worker reais isolados. Seis auditorias de acessibilidade em desktop/celular não encontraram violações.
- Os 83 combates históricos foram reproduzidos com resultados e eventos idênticos. As 64 projeções de personagens permaneceram iguais.
- Contagens e hashes das 18 tabelas preexistentes conferiram antes/depois: personagens, resultados, eventos, ranking, moedas, torneios, NPCs, configurações e inscrições preservados. Nenhum combate real ou consentimento pessoal foi criado pela publicação.
- Foundry, bridges, PostgreSQL, Redis e demais serviços conservaram identidade e reinícios. Somente backend/frontend foram recriados. Backups de banco e fontes foram validados e preservados no estágio privado da publicação.
- Saúde HTTP conferida por backend, frontend e proxy; rotas novas exigem autenticação. Os 153 recursos e o índice da interface foram conferidos no servidor. A requisição HTTPS externa por linha de comando recebeu Cloudflare 403/1010; no navegador, o endereço apresentou a tela normal de autenticação do Cloudflare Access. A verificação autenticada complementar em 28/11/2026 14:38:24 -03:00 confirmou no Brave a Arena Livre, o histórico, a classificação competitiva e o painel do mestre com concessão/revogação de badges. O painel mostrou competição desativada, nenhuma temporada aberta, três modelos calibrados e preservação residual de 0,75. O carregamento inicial demorou e exibiu reconexão; depois os dados e o indicador ao vivo carregaram. A proteção foi preservada; a conferência foi somente de leitura.

## Escopo seletivo

A imagem anterior foi usada como base. Foram distribuídos 100 arquivos de runtime e 11 fontes de interface; 318 arquivos históricos ficaram idênticos. O motor oficial permanece `arena-3.0.0`, e o regulamento histórico conserva sua política congelada. A migration 045 e a expansão oficial 3.1 presente no diretório de desenvolvimento **não foram publicadas**.

As mecânicas novas foram isoladas em `competitivev1` (76 arquivos privados ao motor competitivo), com identificadores próprios. Apenas migrations 048/049 foram aplicadas. O ranking histórico não foi convertido; badges não foram atribuídos retroativamente ao lote real anterior.

## Temporadas

O documento original pede reset parcial configurável, sem definir periodicidade de três meses. Abertura e encerramento continuam manuais pelo mestre. A próxima temporada preserva inicialmente 75% do residual, amplia a incerteza e reinicia PdL/posicionamento, mantendo o histórico. Não foi criado agendamento de reset.

## Limite do conjunto de NPCs

A escolha anterior usava o primeiro NPC elegível. Agora há sorteio criptográfico e preferência por adversários fora dos três últimos encontros distintos. Continuam valendo atividade, modo, categoria, regras, perfil válido e nível exato na Arena Livre.

A auditoria de produção encontrou 43 NPCs ativos no modo livre. No regulamento adaptado, os níveis 5, 7, 9, 11, 14 e 15 têm apenas um elegível; os níveis 10, 12, 13 e 16–20 não têm nenhum. Níveis com um único elegível continuam repetindo esse adversário; onde não há nenhum, o sorteio não cria um oponente. Os NPCs e as decisões de ativação do mestre foram preservados.

## Imagens e evidências

- Backend: `nimrod-backend:arena-competitive-20261128-c73b9d2e` — `sha256:4e1e8f1eae4dbb4ce77c692d60508c8665a602c379b0d409639e086d7752c9e2`.
- Frontend: `nimrod-frontend:arena-competitive-20261128-c73b9d2e` — `sha256:9b265fd073e0042df97796c5c4f1d34ebb96367365f428a32ccb41aa634423e1`.
- Estágio privado no servidor: `/home/raui/.local/state/nimrod/arena-competitive-20261128-c73b9d2e`.
- [Prova da publicação](../verification/arena-competitive-publication-20261128.json).
- [Manifesto de arquivos e recursos](../verification/arena-competitive-publication-runtime-20261128.json).
- [Descrição funcional](arena-competitive-20261128.md).
