# Publicação da Arena automática — 24/10/2026

Status: publicação concluída e verificada em 24/10/2026.

## Destino e pacote

- Servidor existente: `raui@192.168.0.160`, checkout `/opt/nimrod`.
- Arena em https://nimrod.raui.uk/arena e ranking em https://nimrod.raui.uk/arena/ranking.
- O HEAD do servidor permanece `37c25ee`, preservando o histórico próprio. Fonte base local `d00e196`, mais o pacote da Arena: 39 arquivos verificados e ajuste complementar do adapter/documentação/testes.
- Publicação autorizada pelo usuário; nenhum commit ou push executado. As alterações locais anteriores, os experimentos e o override exclusivo do PC não foram enviados.
- Backend, frontend, bridge e worker foram compilados no servidor e ativados. Apenas o backend recebe o ajuste complementar para ler o formato dnd5e 5.3.

## Backup e banco

Backup privado: `/home/raui/.local/state/nimrod/arena-release-20261023-vvLjGp`.

Contém bundle Git, diff anterior, módulo próprio não rastreado, configuração privada, inventário de containers/volumes, referências das imagens anteriores, dumps PostgreSQL e logs de build/ativação/smoke. A configuração privada está fora do checkout e não integra o pacote público.

Foram criados dumps antes da alteração e imediatamente antes da ativação. Os catálogos foram validados com `pg_restore --list`; não foi executada restauração integral em produção.

Migration `036_arena.sql` aplicada com sucesso: **38 migrations aplicadas, zero pendentes**. Mudanças aditivas: projeção `arena_source` e tabelas/índices/guards da Arena. Nenhuma restauração, remoção de dados ou reset de temporada.

Contagens verificadas antes/depois da primeira ativação: **16 usuários, 21 personagens, 2 missões, 3 inscrições e 2 sessões**. Nenhuma partida ou recompensa de teste foi criada em produção.

Na conferência final havia **22 personagens**: a auditoria identificou um novo registro de origem `foundry`, com Actor ID real, recebido pela sincronização durante a publicação. Não corresponde aos nomes usados pelas verificações isoladas. Uma projeção de combate real com versão **5.3.2** já foi recebida pelo backend. Os demais totais permaneceram iguais; Arena continuou com **zero partidas e zero lançamentos de recompensas**.

## Compatibilidade Foundry

A inspeção encontrou sistemas dnd5e **5.3.0** e **5.3.2**. O serviço Foundry em execução manteve seu PID e configuração; não foi reiniciado. As três instalações do `nimrod-sync` apontam por symlink para `/opt/nimrod/foundry-module/nimrod-sync`, portanto os arquivos publicados também atualizam o módulo instalado.

O adapter foi ampliado para a família 5.3 após conferir os schemas oficiais de arma, equipamento e atributos. FormulaField com valor literalmente zero é neutro; bônus/fórmulas não suportados continuam bloqueados. Fichas e itens 2024 continuam rejeitados. O motor permanece **SRD 5.1/2014, arena-1.0.0**, com suporte a Fighter 1–2.

O complemento foi montado como camada da imagem backend já validada, usando a tag preservada `nimrod-backend:arena-initial-20261024`, sem reinstalar ou atualizar dependências. O código correspondente também está no checkout do servidor. Fonte, Dockerfile e log desse complemento ficam no backup privado.

Para começar a jogar, o GM deve recarregar o Foundry, executar a sincronização e revisar as fichas 2014 no painel da Arena; também deve cadastrar/ativar ao menos um NPC elegível ou haver outro jogador com autorização válida de pareamento. Não foram criados NPCs demonstrativos, aprovadas fichas reais automaticamente ou inscritas contas em combates durante a publicação.

## Verificações

- Backend local: **287 testes passaram, 18 condicionais de missões ignorados**; inclui **45 testes da Arena** e regressão das rotas existentes.
- Frontend: **59 testes**, lint, TypeScript/Vite e Playwright/Edge desktop/móvel aprovados na implementação; builds do servidor também passaram.
- Runtime do backend: imports da Arena em `NODE_ENV=production`; adapter aceita os formatos 5.3.0/5.3.2 com fichas 2014 e rejeita a variante 2024 em processo isolado, sem inserir dados.
- Smoke autenticado somente leitura com GM já existente: `/arena`, histórico, ranking níveis 1/2/20 e administração retornaram HTTP 200 diretamente e pelos proxies frontend/Nginx. Nível 20 permaneceu indisponível.
- Sem autenticação: APIs HTTP 401; WebSocket fecha com código 1008 nas três origens, sem autenticar a conexão.
- HTML da Arena/ranking e seus chunks: HTTP 200. Endereço público sem sessão: HTTP 302 para a proteção Cloudflare.
- Nginx frontend e externo passaram em `nginx -t` e receberam reload. PostgreSQL, Redis, túnel, Nginx externo e volumes foram preservados; os containers dos serviços publicados tiveram zero reinícios na primeira conferência.

As verificações foram repetidas após o ajuste 5.3, novamente com sucesso, zero migrations pendentes e zero reinícios dos quatro serviços publicados. Imagens finais:

| Serviço | Digest |
|---|---|
| backend | `sha256:293fad5a157b14cac4696b713ce4e782830279b986c545fcb4c25b8e90a27a75` |
| frontend | `sha256:e8f07f7b1afface1faf8b7e7103242a73db11fa359dc9e5bf29f60ec650eca4b` |
| foundry-bridge | `sha256:e2f9ceffaaf583a26f2fcd05e917a660a2a50cddd538d1d5d9714ae90ec8d89f` |
| foundry-bridge-worker | `sha256:cc676d39291a00d934ae821885e4117b26bf68b9b9779b6cb40eddecc8405daf` |

A conferência de versões e de rotas não equivale a uma sessão humana autenticada de combate no Foundry. Fichas com recursos não suportados continuam bloqueadas com o motivo. XP/itens permanecem pendentes de entrega; Gold é a carteira local Nimrod.

## Reversão

As imagens anteriores permanecem nas tags `nimrod-<serviço>:arena-before-20261024` para backend, frontend, foundry-bridge e foundry-bridge-worker. A ativação possui recuperação das imagens anteriores em caso de falha; a migration aditiva deve ser mantida. Não usar `down -v`, reset/clean do checkout nem restauração do banco para uma reversão apenas de imagens.

O arquivo privado `images-after.txt` registra os digests finais, e os logs `smoke.json`/`smoke-adapter53.json` registram as verificações. O acompanhamento automático desta conversa foi pausado ao concluir. O PostgreSQL descartável dos testes e a proteção temporária contra suspensão do PC são encerrados na limpeza final.
