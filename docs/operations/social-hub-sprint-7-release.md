# Publicação da Sprint 7 — presença multiplayer

Implantação concluída em 19/10/2026 (America/Sao_Paulo), autorizada por
“Atualizar no servidor”. URL: https://nimrod.raui.uk/lobby/html5.
Somente a Sprint 7 foi ativada; Sprint 8 não iniciada.

## Versão e destino

- Servidor `raui@192.168.0.160`, checkout `/opt/nimrod`.
- Código publicado: `d00e196c6f9b2cccafaf4b6074d2cd8085bdcf93`, branch
  `codex/ui-elemental-refinement`. O `main` do GitHub não foi alterado.
- Integração da aplicação no servidor: merge `37c25ee`, partindo de `e079a70`.
  O histórico próprio `13091e7`, incluindo a capitalização de `NimrodSync.js`,
  e o arquivo não rastreado `foundry-module/nimrod-launcher` foram preservados.
- Backend ativado: `sha256:491b9e145695321d11b0c4c812f2b7e9ce148cb7bef9ed6bcecb0ab88fd4b58a`.
- Frontend ativado: `sha256:fec741d4ac059d12b231e0b69a35b366fac7867d8d6dd1d984640d1d66827242`.
- Tags de ambas as imagens: `nimrod-backend:social-hub-sprint7-d00e196` e
  `nimrod-frontend:social-hub-sprint7-d00e196`.

Backend e frontend foram atualizados juntos para disponibilizar o protocolo
`HUB_*` no WebSocket autenticado existente. A sala continua efêmera, com um
processo backend. Não houve instalação ou atualização de dependências no código.

## Backup e preservação

Backup privado: `/home/raui/.local/state/nimrod/sprint7-release-20261019-qL0wII`.
Contém bundle Git, referência anterior, arquivo próprio Foundry, configuração
privada, dump PostgreSQL, catálogo do dump, inventário de containers/volumes,
identificadores das imagens, log de build e resultado do smoke.

O dump teve o catálogo validado com `pg_restore --list`; não foi realizado um
ensaio de restauração integral. As imagens anteriores foram retidas:

- `nimrod-backend:sprint7-before-d00e196`:
  `sha256:42bf50abc23bb0e6aec8cae1040e219d2ec8943b2a4d7113ea56bec2c5a6a970`.
- `nimrod-frontend:sprint7-before-d00e196`:
  `sha256:73b24ac7d11ffb9d658d0ec7552883c8cebffb15fa4ad587510be640b77f630c`.

Somente backend e frontend foram recriados, com `--no-deps --no-build`.
Os IDs de todos os demais containers e a lista de volumes foram comparados
antes/depois e permaneceram iguais. Configuração Compose, configuração Nginx
e arquivo próprio Foundry mantiveram seus hashes; o arquivo também foi
comparado ao tar do backup. Não houve nova migração nem restauração de dados.

Source of Mana permanece preservado. Seu procedimento de retomada continua em
[source-of-mana-standby.md](source-of-mana-standby.md). Nenhum túnel ou build
Docker foi iniciado no PC. O override exclusivo do PC não foi enviado ao servidor.

## Compilação e ativação

Os builds Docker de backend e frontend passaram no servidor. O frontend passou
em TypeScript/Vite; a imagem backend passou em importação da sala e checagem
sintática. O build levou aproximadamente 27 minutos, com demora importante na
exportação/descompactação das imagens. Para futuras máquinas com recursos
limitados, executar o build de cada serviço separadamente evita depender da
interpretação de `COMPOSE_PARALLEL_LIMIT` pelo construtor.

Antes de ativar, foram conferidos 100 arquivos do backend contra os bytes do Git
e 55 arquivos do frontend, incluindo todos os chunks JS/CSS, cinco atlas e licença.
Os arquivos do frontend foram lidos como usuário `nginx` em container isolado.
O texto da licença foi comparado ao Git: o build local Windows tinha quebras
CRLF, enquanto o checkout Linux preservava LF. Apenas o manifesto de verificação
foi ajustado para usar os bytes do Git; nenhum texto de licença foi alterado.

O backend foi ativado primeiro e respondeu à saúde antes da substituição do
frontend. Ambos terminaram em execução, com zero reinícios e com os digests
esperados. O Nginx do frontend e o externo passaram em `nginx -t`; o externo
recebeu reload para resolver os endereços dos containers recriados.

## Critérios verificados após ativação

Probe executado dentro da rede de produção contra `http://frontend` e
`http://nginx`, com os seguintes resultados em ambas as origens:

- `/api/health`: HTTP 200, `status: ok`.
- `/`, `/lobby` e `/lobby/html5`: HTML da versão esperada, HTTP 200.
- 55 arquivos: HTTP 200 e SHA-256 esperado; os PNGs tinham tipo `image/png`.
- `/api/me`, `/api/me/characters` e `/nimrod/missions` sem credenciais: HTTP 401.
- WebSocket `/ws` sem credenciais: fechamento 1008, sem evento privado recebido.

O backend em execução também coincidiu com os 100 arquivos esperados.
`NODE_ENV=production` foi confirmado. O banco tinha 37 migrações aplicadas antes
e depois, sem pendências. O adaptador real de personagens reconheceu o proprietário
de um personagem elegível, recusou outro UUID de usuário e revalidou a propriedade.
Essas consultas foram somente leitura; o probe não criou usuários, avatares de
teste, missões ou inscrições e não lançou Foundry/Mana.

O endereço público sem sessão continuou respondendo HTTP 302 para a proteção
de acesso. Isso verifica a proteção externa, não uma sessão humana autenticada.

Os testes anteriores da sprint passaram: 59 frontend, 242 backend, 23 grupos
de regressão de navegador e 12 cenários de dois jogadores. Os testes interativos
usaram fixtures isoladas com sala e WebSockets reais, não contas de produção.
Os 18 testes PostgreSQL opt-in ficaram skipped. Não foi realizada sessão
interativa autenticada Cloudflare/Foundry em produção nem benchmark de 32 jogadores.

## Reversão das imagens

Se necessário, executar no servidor. O procedimento abaixo não foi necessário
nesta implantação; mantém código e volumes e restaura o par compatível anterior:

```sh
cd /opt/nimrod
docker image tag nimrod-backend:sprint7-before-d00e196 nimrod-backend:latest
docker image tag nimrod-frontend:sprint7-before-d00e196 nimrod-frontend:latest
docker compose up -d --no-deps --no-build backend frontend
docker compose exec -T frontend nginx -t
docker compose exec -T nginx nginx -t
docker compose exec -T nginx nginx -s reload
```

Após reverter, conferir saúde e digests dos dois containers e repetir o smoke.
Não usar `down -v`, `reset --hard`, `clean` ou restauração do banco para uma
simples reversão de imagens. As tags `social-hub-sprint7-d00e196` conservam as
imagens novas para uma eventual reativação, sempre do backend e frontend juntos.
