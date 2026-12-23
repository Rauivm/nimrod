# Docker Desktop local e servidor publicado

O PC de desenvolvimento deve usar seu banco local e nao participar do tunel
Cloudflare que publica o servidor. Replicas de um mesmo tunel podem receber
trafego destinado ao site publico, fazendo o navegador mostrar a instancia e
os dados do PC. Isso nao demonstra que o banco do servidor foi sobrescrito.
Referencia: [Cloudflare: replicas e roteamento](https://developers.cloudflare.com/tunnel/concepts/routing/).

## Preparar o PC Windows

Na raiz do repositorio, com Docker Desktop instalado:

```powershell
.\scripts\configure-local-docker.ps1 -StartDocker
docker compose up -d --build
```

O script e exclusivo do PC Windows e aceita apenas o contexto `desktop-linux`
com endpoint de named pipe local. Nao executa comandos no servidor.

O script copia `docker-compose.pc.yml` para `docker-compose.override.yml`.
O destino e ignorado pelo Git e carregado automaticamente pelo Compose padrao.
Se ja existir outro override, o script interrompe sem sobrescreve-lo; nesse
caso integre as configuracoes locais antes de continuar.

A protecao local:

- Exclui `cloudflared` do inicio padrao por meio de um profile desativado.
- Define o conector sem reinicio automatico, sem rede, sem token no ambiente
  esperado pelo cloudflared e com comando que apenas informa a versao caso
  esse profile seja explicitamente selecionado.
- Desativa a sincronizacao agendada de Actors e as notificacoes Discord no
  backend local. A integracao manual com Foundry continua configurada no `.env`.
- Mantem o projeto `nimrod` e seus volumes, inclusive `nimrod_pgdata`.

Containers antigos conservam suas configuracoes. Por isso o script tambem
desativa o reinicio e para os conectores `cloudflared` do projeto local com
nome igual ao diretorio do repositorio (`nimrod` nesta instalacao).
Ele nao exclui containers, imagens, bancos ou volumes.
Alterar o `.env` ou executar apenas `docker compose restart` nao atualiza o
ambiente de containers existentes: [Docker: compose restart](https://docs.docker.com/reference/cli/docker/compose/restart/).

O script nao recria o backend. Se a stack ja existia, aplique as configuracoes
locais com `docker compose up -d --build`, preservando os volumes. Na aplicacao
de 16/10/2026, apenas o backend foi recriado, sem build, mantendo tambem o
overlay `docker-compose.mana.local.yml` usado pela imagem local anterior para
montar o mapa de colisao. Um novo build ja inclui esse mapa no backend.

Nao copie o override gerado para o servidor. `docker-compose.yml` permanece
inalterado. Ao informar `-f docker-compose.yml` manualmente no PC, inclua tambem
`-f docker-compose.override.yml`: um arquivo explicito pode ignorar a descoberta
automatica do override.

## Evidencias verificadas em 16/10/2026

- O `.env` e o backend em execucao apontam para o servico PostgreSQL `db`.
  O usuario, a senha e o nome do banco conferem com a configuracao local;
  seus valores nao foram registrados neste documento.
- O Compose original configura `cloudflared` com `restart: unless-stopped`.
  Contudo, o container local encontrado estava parado e sem token; nao foi
  possivel comprovar um tunel duplicado como causa do episodio anterior.
- O conector antigo foi mantido parado com politica `restart: no`, verificada
  pelo Docker depois da aplicacao do script.
- O Compose resolvido exclui o tunel por padrao e valida os bloqueios de rede,
  token, comando e reinicio quando o profile e selecionado para inspecao.
- O backend local esta em execucao, sem reinicios, com sincronizacao agendada e
  webhook Discord desativados. O volume `nimrod_pgdata` foi preservado.
- `GET http://127.0.0.1:8088/api/health` retornou HTTP 200 e `status: ok`.
- Com Docker Desktop aberto, o usuario confirmou que o site publico voltou a
  apresentar os dados corretos ao testar por outra rede.

O resultado confirma o funcionamento local e a validacao externa informada
pelo usuario. Nao houve comparacao entre tokens, acesso ao banco remoto ou
alteracao na configuracao do servidor. Se o problema reaparecer, investigar
outros conectores e os registros do tunel no servidor para confirmar a origem.
