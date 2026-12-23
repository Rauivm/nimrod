# Publicação da expansão da Arena — 29/10/2026

Status: expansão e correção Tokenizer publicadas e validadas em produção em 29/10/2026.

Autorização expressa do usuário: **“Pode subir para o servidor”**, após revisão da entrega local e das limitações. Destino existente: `raui@192.168.0.160`, checkout `/opt/nimrod`. Nenhum commit ou push Git faz parte da publicação.

## Preparação verificada

- Backup privado: `/home/raui/.local/state/nimrod/arena-expansion-20261029-ZF8G9g`. Dump PostgreSQL validado pelo catálogo pg_restore, cópia do volume de uploads e dos arquivos anteriores, configuração privada e imagens anteriores para reversão. O backup permanece fora do checkout e do contexto de build.
- Base inicial: 16 usuários, 38 personagens, 6 combates concluídos, 1 linha de ranking, 13 lançamentos de recompensas, 3 NPCs e 1 operação de moeda aplicada. Nenhuma partida pendente na conferência.
- Configuração inicial preservada na troca: `foundry-gp`, entrada 0 PO, vitória 1 PO. Às 20:01 UTC o painel registrou prêmio 0 PO; o usuário confirmou expressamente depois: **“Entrada grátis / prêmio 0 PO”**. Esse é o valor final a preservar, sem cobrança nem prêmio de PO.
- Fontes em execução conferidas contra o checkout; diferenças locais concentradas na Arena e collector. Nenhuma versão/integridade de dependência anterior foi alterada; as dependências adicionais pertencem ao Sharp.
- Pacote inicial: 138 arquivos, 77 de código/guia para instalação e 61 de frontend compilado; SHA-256 do pacote `5870870a6ac7ad9a48b85110b7cdaeb7a2e7fc80685a19ca5815c879e906f8de`. Ajustes posteriores de inventário do guia e do proxy de upload foram registrados no diretório privado e no manifesto efetivo.
- Backend preparado a partir da imagem anterior com dependências fixadas pelo lockfile; frontend preserva assets anteriores e adiciona `/arena-release-20261029/`. Não se removeu conteúdo antigo nem se enviaram as alterações locais alheias à Arena.
- Nginx da interface retorna 404 para scripts inexistentes no endereço de versão e permite até 21 MiB de corpo somente na rota de upload de mídia, para o limite de imagem de até 20 MiB mais cabeçalhos. A API conserva autorização GM, limite configurável e validação/codec.
- O motor antigo e os arquivos de moeda, ponte, autenticação e demais serviços não foram substituídos. O Foundry continuará no mesmo processo; somente collector e manifesto Nimrod Sync 4.2.0 são atualizados na instalação compartilhada.

## Ativação executada

Somente migrations 038–040 foram aplicadas, em uma transação com registro de aplicação. Houve nova verificação de ausência de combates ativos, dump imediatamente antes da ativação e comparação de fontes e serviços para detectar mudanças concorrentes. Backend/frontend foram substituídos e o proxy recarregado. A publicação não regravou a configuração econômica.

A rotina rodou no servidor separada da conexão SSH e terminou com código 0 e marcador `ARENA_EXPANSION_PUBLISHED`. O backend foi construído a partir da imagem anterior com npm lockfile. O Docker deste servidor demorou vários minutos em operações de metadata/snapshot; o build redundante do frontend foi encerrado e seus arquivos compilados foram instalados em um contêiner isolado, nunca iniciado, sem rede, volumes ou ambiente de produção. A captura dessa imagem foi verificada com `nginx -t`. Nenhum serviço do sistema foi reiniciado para contornar a lentidão.

O catálogo foi instalado por chave de modelo: **520 NPCs novos desativados**, além dos três anteriores preservados. São 26 modelos por 20 níveis: quatro de Guerreiro e dois de cada outra classe. A rotina de catálogo é idempotente e não sobrescreve edições existentes. Não se criou combate, conta ou cobrança/recompensa de teste em produção.

## Evidências em produção

- 77 arquivos de fonte/guia conferidos por SHA-256 e permissões 0644. 61 arquivos do frontend conferidos por conteúdo, tipo e status HTTP; script inexistente no prefixo retorna 404. Entrada, subrotas, tutorial e avatar genérico responderam 200.
- Interface real autenticada confirmou as 12 classes no formulário, catálogo novo e script `/arena-release-20261029/assets/index-ChWUckg0.js`. Captura: `node_modules/.cache/arena-publish-20261029/published-arena.png`.
- API autenticada conferida diretamente, pelo proxy da interface e pelo proxy externo: catálogo com 26 modelos, 12 classes cobrindo 1–20 e 88 magias habilitadas. Ranking `supported:true` nos 20 níveis. Administração sem autenticação retorna 401; corpo multipart de 2 MiB também alcança a autorização e recebe 401 em todos os caminhos, sem gravar mídia. Diretório privado de mídia retorna 404.
- Um combate real adicional terminou durante a preparação, antes da ativação. A auditoria congelada na ativação continha **sete combates históricos**, todos reproduzidos com os mesmos eventos. Hashes de combates/eventos, recompensas, rankings, configurações e aprovações foram preservados, assim como usuários, personagens, NPCs anteriores e operações de moeda.
- Arthur Dent continuou elegível como Guerreiro nível 2, PV máximos 16. Não se reprovou nem regravou sua aprovação.
- Processo Foundry preservado: `MainPID=2166145`, ativo. DB, Redis, ponte e worker da ponte mantiveram os mesmos contêineres e zero reinícios. Somente backend/frontend foram recriados.
- Nimrod Sync público **4.2.0**: manifesto SHA-256 `c232dd2290fb77ae3227cd6dfc021d0e75479489fc99e965a597a018cc869132`; collector `271e690e08190bb2fd0dd9dbb5a653d4c35edd7b239d6a807237e8e7e636c8ce`. Clientes já abertos precisam recarregar com Ctrl+F5 e executar Sync All Actors para receber a projeção ampliada.

## Imagens publicadas e reversão

Frontend publicado: `sha256:2e0609d4a708e0e392e1fdbf0702b44bb596a9d1894933506b6154cf649408ce`. Backend final com compatibilidade Tokenizer: `sha256:879c7cd3922ab54b957cdf385995d1ea48fa5e123b24592e4b7b719910f386a3`. Backend inicial da expansão, também preservado para reversão específica: `sha256:47f18534b69dcc31da1abd54112dd3749e4dd022784566b402fc0ad861e522f5`.

As imagens anteriores estão preservadas nas tags `nimrod-backend:before-arena-expansion-20261029-ZF8G9g` e `nimrod-frontend:before-arena-expansion-20261029-ZF8G9g`. O backup contém manifestos, dumps, fontes anteriores e logs de preparação/ativação/verificação. A captura de imagem foi feita somente de clones isolados; nunca de um contêiner em execução com segredos de produção.

Uma reversão deve preservar esquema aditivo, mídias e resultados novos. Não restaurar um dump por cima de atividade posterior. Partidas pendentes do motor novo impedem retorno automático ao motor antigo incompatível. A rotina inicial de ativação não deve ser repetida cegamente: seus guardas e registros de migrations pertencem àquela troca específica.

## Compatibilidade Tokenizer

A conferência das referências reais identificou 34 personagens com imagens `tokenizer/*.webp?timestamp` e quatro usando SVG padrão do sistema. A origem interna antiga `http://foundry:30001` não resolve no backend; a origem pública configurada é válida. O importador foi ajustado para priorizar a origem pública (mantendo precedência da origem de assets explícita), aceitar o diretório Tokenizer e preservar somente o parâmetro numérico de cache. Continua rejeitando outros hosts, credenciais, fragmentos, queries arbitrárias, traversal e SVG.

Os 19 testes focados de mídia/integração passaram novamente. Uma amostra de seis referências reais teve três respostas 200 e três 404 na própria origem Foundry; uma imagem foi decodificada em memória e normalizada para WebP 2048×2048. Arquivos ausentes mantêm a tentativa de retrato e o fallback explícito, sem alterar snapshots históricos. Nenhuma imagem ou partida de teste foi gravada na produção.

A imagem corrigida passou no teste offline sem rede/volumes. A troca exclusiva do backend terminou com código 0: 12 verificações HTTP passaram novamente, sete replays históricos idênticos, 16 usuários, 38 personagens, 523 NPCs e uma operação de moeda. Hashes das tabelas auditadas, Arthur e os três NPCs anteriores permaneceram iguais. O prêmio confirmado de 0 PO foi preservado. A limpeza automática do contêiner de teste e operações de metadata do Docker demoraram vários minutos; não foi necessário reiniciar o daemon ou o Foundry.

SHA-256 final de `backend/src/services/arena/mediaService.js`: `cd0170c2e80cc8d51c76cd2097a566b85f909dc486d529401d8426c402dd18ae`. Evidências adicionais no backup privado: `tokenizer-published.json`, `tokenizer-smoke-after.json` e `final-publication.json`.

A conferência final terminou com código 0 e `ARENA_PUBLICATION_ALL_CHECKS_PASSED`: os 77 hashes de fontes (incluindo o patch) e os 61 assets foram conferidos novamente. O importador real de produção foi exercitado em memória, sem gravar mídia: na amostra final de seis referências, quatro passaram na política raster, uma foi recuperada/normalizada (400×400, WebP 78.818 bytes), três estavam indisponíveis na origem e duas foram recusadas pela política de formato. A origem pode mudar quando os Actors são sincronizados; arquivos ausentes ou recusados usam o fallback previsto.

Backend final: contêiner `a0d41f10f008c9db42f334ba38116365a0f0e7677613d73a81a0163cdcb9e5a7`, iniciado às 20:27:29 UTC, em execução e sem reinícios. Frontend, ponte, worker, DB e Redis mantiveram seus contêineres após o ajuste Tokenizer; Foundry manteve o mesmo processo. Configuração final confirmada: entrada **0 PO**, prêmio **0 PO**.
