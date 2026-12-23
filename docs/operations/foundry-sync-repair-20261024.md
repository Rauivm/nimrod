# Reparo da sincronização Foundry → Nimrod — 24/10/2026

Status: correção publicada às 09:50 e sincronização real confirmada às 13:00:42 de 24/10/2026 (São Paulo).

## Causa confirmada

O bridge registrou repetidamente `FST_ERR_CTP_BODY_TOO_LARGE` (HTTP 413) após a inclusão dos dados de combate da Arena nos atores. Fastify mantinha o limite padrão de 1 MiB tanto na ponte quanto no backend. O Nginx aceitava o corpo, mas a aplicação o rejeitava antes de enfileirar.

Também havia rejeições HTTP 400 em `actors[n].xpNext`: valores não finitos produzidos pelo Foundry viravam `null` na serialização JSON e invalidavam o lote inteiro. A última atualização encontrada antes do reparo era 24/10 às 04:41:33 UTC (01:41:33 em São Paulo). Havia 22 personagens e apenas um com projeção da Arena; a fila não estava congestionada.

## Correção

- Limite de 16 MiB restrito às rotas de envio de atores no bridge e no backend; os demais endpoints mantêm seus limites.
- Módulo `nimrod-sync` 4.0.1 divide a sincronização em lotes de até 512 KiB por bytes UTF-8, salvo quando um único ator já excede esse tamanho.
- XP máximo não finito, ausente ou zero usa o fallback existente de 300. A ponte também normaliza `null`/zero recebidos de módulos antigos, mantendo a validação dos demais campos.
- Records do schema declaram chave e valor explicitamente, compatíveis com o Zod 4 instalado no servidor.
- Falhas mantêm o último snapshot de cada ator e disparam nova tentativa automática com espera crescente, limitada a um minuto. Uma edição feita durante o envio não é sobrescrita pelo snapshot antigo. Cada requisição tem timeout de 30 segundos.
- O botão informa envio pendente quando a ponte rejeita a requisição; não anuncia conclusão nesses casos.

## Verificação

- Backend: 276 testes aprovados; 39 testes condicionais de banco não executados nesta rodada.
- Oito testes novos do collector cobrem XP inválido, lotes Unicode e concorrência/reenvio; dois testes novos da rota backend cobrem projeção acima de 1 MiB e autenticação.
- Dois testes de HTTP da ponte cobrem lote legado grande com XP nulo, preservação de dados de combate, full sync e rejeição de campos inválidos.
- Os testes da ponte também são executados durante a construção da imagem com as dependências exatas de produção.

A validação automatizada pela interface do Foundry não ficou disponível nesta sessão. Após a solicitação de sincronização, os logs reais da ponte/worker/backend e os timestamps do PostgreSQL confirmaram o fluxo Foundry → ponte → fila → backend → banco.

## Resultado no servidor

- Backend e ponte respondem saudáveis; os dois proxies foram validados e recarregados. Zero reinícios inesperados dos novos containers.
- Os testes da ponte passaram com Fastify 5.8.5 e Zod 4.4.3 reais de produção; essas versões também passaram em uma reprodução local descartável.
- Um processo separado no backend ativo confirmou a rota real de envio autenticado acima de 1 MiB com acesso ao banco substituído nesse processo por um mock. Nenhum personagem de teste foi inserido.
- Pela rede real, o backend e o Nginx retornaram 401 para o mesmo corpo grande sem chave válida. A ponte e o Nginx retornaram 400 por uma identidade deliberadamente inválida, sem rejeição por tamanho ou por XP nulo e sem criar jobs.
- O Foundry serve /modules/nimrod-sync/module.json com versão 4.0.1. As três instalações conhecidas continuam apontando para o módulo atualizado no checkout.
- Worker, PostgreSQL, Redis, frontend, túnel, Nginx externo e volumes mantiveram os mesmos identificadores.
- Após as verificações técnicas, ainda havia 22 personagens, última sincronização 04:41:33 UTC e uma projeção da Arena. Os dois jobs falhos retidos são históricos, anteriores ao reparo; não foram reexecutados. Não havia fila pendente.

Imagens ativas:

| Serviço | Digest |
|---|---|
| backend | sha256:86d3c6e59512bf73fde3056ba452da6a1d8880e6b6da8347bac68f4385ec7549 |
| foundry-bridge | sha256:c8b3742e5348944325a3de84ddd4df524611c462e728bb68aea5814674defcd4 |

Arquivos, manifestos SHA-256, Dockerfiles e logs de construção/ativação ficam no backup privado.

## Publicação e reversão

Servidor `/opt/nimrod`, sem commit ou push. Backup dos arquivos e referências anteriores em `/home/raui/.local/state/nimrod/sync-repair-20261024-ROyhU5`.

As imagens derivam das versões já publicadas, sem reinstalar dependências. Tags anteriores: `nimrod-backend:sync-before-20261024` e `nimrod-foundry-bridge:sync-before-20261024`. Apenas backend e bridge precisam ser recriados; o worker usa o mesmo protocolo e permanece em execução. Após a troca, os proxies recebem reload para resolver os endereços dos containers.

Nenhuma migration, aprovação de ficha, partida, recompensa ou alteração manual de personagem faz parte do reparo.

## Confirmação de sincronização real

Às **13:00:42 de 24/10/2026 (16:00:42 UTC)**, foram confirmados **35 atores distintos** atualizados por **19 jobs concluídos**. Cada resposta de persistência do backend teve upserted positivo e skipped zero. O banco passou a 36 personagens totais, com 35 projeções de combate e os mesmos 35 registros com last_synced_at desta nova sincronização. A fila ficou sem espera, ativos ou atrasados; os dois erros retidos continuam sendo os históricos anteriores.

O endereço público https://foundry-dev.raui.uk/bridge/health retornou HTTP 200. O preflight de https://foundry-dev.raui.uk/bridge/sync retornou 204 e os envios reais retornaram 200. Abrir /bridge/ no navegador retorna 404 porque não existe rota GET da raiz; isso não indica falha de sincronização. A configuração de Bridge URL deve apontar para https://foundry-dev.raui.uk/bridge, e o módulo acrescenta /sync.
