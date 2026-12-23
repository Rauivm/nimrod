# Diagnóstico das fichas oficiais — 30/10/2026

## Escopo autorizado

O usuário pediu validar todas as fichas, informou que usa Plutonium e determinou que nenhuma ficha de jogador no Foundry seja alterada: o Foundry é a fonte oficial. A revisão completa está em [arena-character-review-20261030.md](../verification/arena-character-review-20261030.md).

39 fichas revisadas somente nos dados sincronizados: Arthur Dent apto; 33 projeções v2 com conteúdo explícito PHB 2024; duas sem classe/nível; três sem projeção v2 atual. Entre as projeções antigas, duas também têm conteúdo 2024. Oito fichas são multiclasse. Nenhuma aprovação adicional foi forçada. A compatibilidade atual da Arena é SRD 5.1/2014; as fichas oficiais da campanha não foram julgadas incorretas nem convertidas.

## Correção preparada

Somente `backend/src/services/arena/automaticApproval.js`: distinguir conteúdo 2024, classe ausente e multiclasse de origem de regras desconhecida. Explicar que ressincronizar ou confirmar 2014 não implementa conteúdo 2024. Nenhuma alteração em cálculos, capacidades, critérios de elegibilidade, schemas, migrations, economia, Actors ou módulos Foundry. Não é uma implementação de regras 2024.

Validação local: 16 testes de aprovação/adapters e quatro integrações PostgreSQL/HTTP passaram. Inclusas rejeição de conteúdo 2024 mesmo com escolhas anteriores do GM, imutabilidade da origem e ausência de cobrança/aprovação para ficha incompatível. As 39 fontes reais foram validadas em memória sem alterações, com SHA-256 preservado; Arthur passou no adapter legado com sua configuração oficial.

## Publicação

Status: **publicada e verificada em 30/10/2026 às 09h53 America/Sao_Paulo**. Nova conexão/fila exclusiva em `node_modules/.cache/arena-diagnostics-20261030/`. Nenhuma fila ou pacote de implantação anterior deve ser repetido. Migrations 036–041 já foram aplicadas; não executar migrations.

Antes de publicar: autenticar SSH normalmente, conferir imagem/backend e hash de origem publicados, backup privado do banco e arquivo anterior, verificar zero duelos em fila/em andamento e esperar sua conclusão. Preparar imagem isolada a partir da imagem publicada, sem segredos/volumes de produção; alterar um único arquivo. Validar a imagem, ativar somente backend, recarregar proxies e conferir saúde, autenticação, preservação de aprovações, moeda 0/0, históricos e rankings. Não reiniciar Foundry ou serviços alheios, nem criar combates, consentimentos ou moeda de teste. Não fazer commit/push Git. Se faltar autenticação, preservar os artefatos e registrar o bloqueio.


## Publicação concluída e evidências

- Backup privado: `/home/raui/.local/state/nimrod/arena-diagnostics-20261030-uHej82`, com dump validado por extração somente de leitura, arquivo anterior, uploads e imagem anterior para reversão. Nenhum dump foi restaurado no banco.
- Pacote de publicação `bc05b3b19a20300eab45f4b02473362d2607492dd58acd3d37672d321badea56`, oito membros, com um único arquivo de aplicação alterado. Hash da fonte instalada: `4a42323117e6d56e64cc4fbe7c25e9e22f7bb1cac16aa9b4c9e99fe36e613556`.
- Imagem final `sha256:8745e88e9f37289a313355c879529a7f95f6155563e180d8957beba260fd9cb9`; contêiner `f3adad8652c3154443ae72d98b8c55a976d2069de474c904cea6b82c8aff95ee`, zero reinícios. Imagem preparada em build sem rede, sem volumes, credenciais ou dados de produção. Node 20.20.2 validou 520 combinações e rejeição de conteúdo 2024, projeção ausente e alterações dos objetos de origem.
- Antes da troca, o procedimento obteve o mesmo advisory lock da inscrição, confirmou zero duelos em fila/em andamento e preservou o bloqueio até o backend novo responder e os proxies serem recarregados. Nenhum combate foi interrompido ou criado para teste.
- Somente backend recriado. Frontend, ponte, worker, DB, Redis e nginx mantiveram seus contêineres e contagens de reinício. Os proxies receberam apenas reload. Foundry manteve o PID **2166145**, sem reinício ou escrita de Actor.
- Seis verificações HTTP autenticadas responderam 200 diretamente e pelos dois proxies. Administração sem autenticação continuou retornando 401; rankings dos 20 níveis passaram. Nove combates anteriores foram reproduzidos sem diferenças. Onze conjuntos de dados históricos/financeiros (incluindo registros de mídia, participantes, consentimentos e aprovações) mantiveram os hashes. Entrada **0 PO**, prêmio **0 PO**, reputação e cota preservados.
- Arthur Dent continuou elegível, Guerreiro 2, PV 16. Auditoria atual: uma aprovação válida, nenhuma candidata adicional inequívoca, três projeções antigas, 33 projeções com regras 2024 e duas sem classe. O texto novo foi observado no backend em produção; não houve aprovação forçada nem remoção de validadores.
- A primeira auditoria de ativação encerrou com código 1 por divergência do hash agregado das projeções mutáveis. A comparação detalhada das 39 linhas com o dump primeiro coincidiu integralmente; uma captura seguinte identificou somente atualizações da ficha **Grilo**, trocando armadura equipada e valores derivados de CA/furtividade. O worker confirmou sincronizações reais do Foundry e os metadados do item indicaram alteração pelo usuário `4hz6gjZXvNuhZ2gP`. Essas atualizações concorrentes oficiais foram preservadas. Nenhuma linha foi sobrescrita ou restaurada para forçar o hash antigo. A verificação final distinguiu os dados históricos imutáveis das atualizações legítimas da campanha; os validadores de combate não mudaram.
- As tentativas SSH anteriores expiraram sem executar comandos. A conexão usada foi a sessão **75171**, fila exclusiva `ssh-05`; o controle renovava apenas janelas vencidas da própria tentativa, sem capturar/guardar senha, e não repetia comandos após autenticar. Não houve commit ou push Git, nova migration, combate, consentimento ou moeda de teste em produção.

Evidências locais em `node_modules/.cache/arena-diagnostics-20261030/`: `publication-result.json`, `state.json`, `publication-package-result.json` e log da conexão `ssh-05/connection.log`. Evidências remotas no backup: `stage.log`, `audit-before.json`, `audit-after.json`, `audit-final.json`, `projection-differences.json`, `projection-canonical-verification.json` e `publication-result.json`. O código 1 da auditoria inicial foi investigado e resolvido pela conferência detalhada acima; a aplicação havia iniciado com sucesso. Não repetir a ativação.

Conferência visual em navegador autenticado após a publicação: Arthur Dent selecionado, botão de disputa habilitado, entrada 0 PO e prêmio 0 PO. Captura local: `node_modules/.cache/arena-diagnostics-20261030/published-arena.png`. Nenhum botão de combate ou consentimento foi acionado.

Encerramento: sessão SSH 75171 terminou com código 0 após salvar as evidências; os 30 comandos foram arquivados em `ssh-05/completed-commands/`, e a fila está vazia. Nenhum acompanhamento novo foi criado.
