# Arena: ativação, tutorial e conversão de Arthur Dent — 24/10/2026

## Publicado e verificado

- Guardiões oficiais do MVP cadastrados e ativos nos níveis 1 e 2. O NPC anterior `Teste` foi preservado.
- Tutorial para jogadores e mestres: https://nimrod.raui.uk/arena/tutorial.html. Versão Markdown: https://nimrod.raui.uk/arena/tutorial.md.
- Tutorial responsivo validado em Edge/Playwright, 1280 e 390 px, sem transbordamento, sem erros JavaScript e com zero violações axe nas duas larguras. Os valores econômicos são consultados da API ao abrir a página.
- Backend passou a emitir `CHARACTER_UPDATED` para cada proprietário afetado após a sincronização. O evento já é consumido pelo perfil; o cartão volta a carregar a ficha nova. Notificações são agrupadas por proprietário no lote e não incluem o conteúdo da ficha.
- Validação: 278 testes backend passaram; 39 testes condicionais de banco não foram executados nesta rodada. O runtime publicado verificou o evento após nível 20 e após correção para nível 3 em processo isolado com banco substituído por mock, sem inserir dados de teste.
- Fonte publicada, tutorial HTTP 200 nos proxies, Nginx validado/recarregado, demais containers e volumes preservados. Zero reinícios inesperados.

Imagens ativas desta publicação:

| Serviço | Imagem |
|---|---|
| backend | `sha256:f64e67426f41eca3770fc93bc0fc70227770413da6a02d919f546dc0771272b7` |
| frontend | `sha256:9f839d7ea4420ba61106307f5a64b435bcb853e19dea034ac74621fc147344c0` |

Backup privado da operação: `/home/raui/.local/state/nimrod/arena-enable-20261024-z5MaRQ`. Contém configurações/NPCs/aprovações anteriores, cópias de dados Foundry, fontes, manifestos e logs. Tags para reversão: `nimrod-backend:arthur-before-20261024` e `nimrod-frontend:guide-before-20261024`. Nenhum commit ou push.

## Arthur Dent

A pedido do usuário, foi escolhido Guerreiro, pois Monge não é suportado pelo MVP. A classe foi adicionada pelo compêndio oficial **SRD 5.1 / 2014**, pelo fluxo próprio de avanços do Foundry, e concluída no nível 2.

Confirmado no Foundry e no PostgreSQL:

- Actor ID: `CbBjV2MNddJElmq5`; UUID Nimrod preservado: `1268a1ff-509e-44ff-8051-19505160fcd9`.
- Guerreiro 2; 300 XP, próximo nível 900; 16 PV máximos.
- Second Wind e Action Surge, estilo Protection; salvaguardas de Força/Constituição e perícias Atletismo/Percepção pelo fluxo de classe.
- Atributos existentes preservados, assim como vínculo e identidade.

A classe e os recursos de Guerreiro foram gravados. A Arena **ainda não foi liberada para Arthur**, pois seus 13 itens antigos continuam com regras 2024.

Foi preparada uma atualização de inventário usando os equivalentes oficiais SRD 2014, preservando todos os objetos e quantidades e acrescentando espada longa, cota de malha e escudo. A pré-validação do motor passou: Guerreiro 2, PV 16, CA 18, estilo Protection. Alguns itens mudam de tipo de documento entre as edições e precisam de novos IDs; o mapa de substituições foi salvo. Também foi detectada uma atividade de óleo que muda de tipo entre as edições.

A primeira importação não gravou o inventário: o Foundry retornou `err.getFailure is not a function` ao tentar alterar o tipo de um documento embutido. A falha foi diagnosticada e o arquivo foi corrigido com IDs de substituição. A auditoria após a tentativa confirmou os mesmos 18 itens anteriores, CA 10, mistura 2024/2014 e nenhuma aprovação da Arena; nenhuma conversão parcial foi anunciada como concluída.

O arquivo corrigido está em `node_modules/.cache/nimrod-sync-repair/arthur-arena-import.json`. Cópia exportada pelo próprio Foundry: `C:/Users/rauiv/Downloads/fvtt-Actor-arthur-dent-CbBjV2MNddJElmq5.json`, também copiada no cache da operação.

A continuação pela interface foi bloqueada porque a permissão do navegador para `foundry.raui.uk` foi recusada. Foi solicitado ao usuário autorizar novamente o acesso ou concluir o equipamento manualmente. Não foram usadas outras superfícies ou comandos indiretos para contornar essa recusa.

Após autorização: importar o arquivo corrigido pela própria ficha, conferir CA/itens, sincronizar, validar o snapshot real e aprovar pelo endpoint normal de GM. Ainda não foi registrada nenhuma partida, autorização de adversário, taxa ou recompensa de teste para Arthur.

## Condições e pendências

- Configuração econômica preservada: inscrição 1 Gold, vitória 1 Gold, reputação +1, limite 3 partidas/24h móveis, casual desativado. Arthur tem 0 Gold local; será necessário saldo para a primeira inscrição, ou o mestre pode optar por uma taxa gratuita. Nenhuma moeda foi criada artificialmente.
- O MVP continua limitado a Guerreiro puro 1–2 em 2014; outras fichas não foram aprovadas ou reinterpretadas.
- `foundry-dev.raui.uk/bridge/health` responde 200 e recebe os envios. O caminho `/bridge` de `foundry.raui.uk` ainda aponta para o Foundry, pois falta a regra específica no túnel antes do encaminhamento geral. A configuração `/etc/cloudflared/config.yml` é de root e o usuário SSH exige autenticação administrativa para modificá-la; não houve tentativa de contornar essa exigência.

## Conclusão da ficha de Arthur — 26/10/2026

**Arthur Dent foi aprovado e a elegibilidade foi verificada na visão do jogador.** Esta atualização substitui as pendências de inventário e aprovação descritas acima; elas registram o estado de 24/10.

- Após a conclusão da manutenção do Foundry em outro chat, a sessão GM foi retomada pelo navegador integrado. Um novo backup foi exportado pelo próprio Foundry antes da importação.
- O arquivo revisado foi importado pelo menu nativo do ator. O Foundry confirmou Guerreiro 2, 16/16 PV e CA 18, com espada longa, cota de malha e escudo equipados; estilo Protection.
- A importação manteve dois efeitos embutidos antigos de Unarmed Strike, mesmo ausentes no arquivo preparado. O adapter bloqueou corretamente a primeira aprovação por `efeito Unarmed Strike`. Grappled e Prone foram suspensos pela interface de edição de efeitos, sem excluir o item ou os efeitos.
- Uma recarga do Foundry executou a sincronização completa. No painel do mestre, a projeção recebida tinha 21 itens, todos com origem 2014, PV máximo 16, CA 18 e os dois efeitos suspensos. A aprovação pelo botão normal retornou `Ficha 2014 validada e aprovada para a Arena.`
- Em uma nova montagem da página pela navegação da aplicação, Arthur apareceu sem o bloqueio de revisão, com os botões de disputa e autorização habilitados. Nenhuma disputa ou autorização de pareamento foi executada.
- A exportação final foi comparada com o backup atual: os 18 objetos anteriores e suas quantidades foram preservados; foram acrescentados três equipamentos. Sistema completo do ator, atributos, moedas Foundry, token, efeitos do ator, flags e UUID permaneceram iguais. A propriedade de Raui foi conferida pela interface antes da importação.
- O saldo continua em **0 Gold Nimrod**, com inscrição de **1 Gold** e cota de 3/3. A ficha está aprovada, mas a primeira inscrição requer saldo. Nenhuma moeda foi criada, taxa alterada ou recompensa lançada.

Arquivos privados em `node_modules/.cache/nimrod-sync-repair/`: `arthur-before-import-20261026.json`, `arthur-approved-export-20261026.json`, `arthur-approved-20261026.png` e `arthur-arena-ready-20261026.png`. O estado da operação também foi atualizado em `arena-enable-state.json`. Nenhum commit, push ou publicação de código foi necessário nesta conclusão.

Observações técnicas encontradas, sem correção de código nesta operação:

- Os hooks de efeitos embutidos em itens só conferem o pai imediato; por isso, as suspensões precisaram de sincronização completa para chegar à Arena.
- Ao voltar do painel GM, a visão do jogador ainda conserva os dados carregados antes da aprovação até uma nova montagem da página.
- O acesso direto com recarga em `/arena` foi redirecionado para `/arena/` e retornou HTTP 403 do Nginx. A entrada pela raiz do Nimrod e pelo menu Arena Livre funcionou. A configuração atual usa `try_files $uri $uri/ /index.html`, e existe o diretório público `arena/` do tutorial; essa colisão precisa de correção separada nas rotas do proxy.
