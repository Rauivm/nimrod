# Arena: PO da ficha Foundry — 26/10/2026

Status: publicado no servidor em 26/10/2026 e conferido na interface da Arena. Configuração atual confirmada pelo usuário: **entrada gratuita e prêmio de 1 PO por vitória**. Arthur aprovado, saldo sincronizado de 1 PO. A associação do cliente GM ainda depende de atualizar a aba do Foundry e concluir o vínculo.

## Comportamento

A moeda da Arena passa a ser `system.currency.gp` da ficha do mundo Foundry. `cp`, `sp`, `ep` e `pp` são sincronizados para consulta e preservados; não há conversão automática. O campo `gold` local permanece intacto para compatibilidade com atividades e partidas antigas.

A projeção de moeda e o mundo de origem ficam fora de `arena_source`: pagamentos não invalidam a revisão de combate. O saldo sincronizado é informativo; a cobrança valida novamente as PO presentes no ator antes da alteração nativa.

Uma inscrição cria operações pendentes de moeda. O worker de combate só pode assumir a partida quando todas as cobranças foram confirmadas no Foundry. Uma rejeição cancela a partida sem pontuar. Cobranças de outros participantes que já foram aplicadas geram estornos pendentes; uma confirmação tardia após cancelamento também gera exatamente um estorno.

Vitórias e empates geram respectivamente prêmio ou estorno em PO, com estado pendente até confirmação. O relatório distingue valores confirmados no Foundry, valores não aplicados e lançamentos históricos do Nimrod. Não registra uma entrega apenas por ter enfileirado uma alteração.

## Integração e recuperação

O módulo Nimrod Sync 4.1.0 oferece o botão **Moeda da Arena · conectar mestre**. Ele reutiliza o protocolo de comprovante e confirmação humana já existente no backend, sem depender da instalação de Nimrod Bridge: o servidor usa Nimrod Launcher. A ponte encaminha a criação e o resgate do comprovante ao backend, mantendo sua chave de serviço somente no servidor. Criar um comprovante não concede acesso; uma conta Nimrod GM deve aprová-lo antes de o segredo poder ser resgatado por um JWT. O consumidor de moeda usa exclusivamente esse JWT, com verificação do vínculo vigente, papel GM e mundo. Não há autorização por nome de jogador, alegação de `isGM` do navegador ou chave genérica de sincronização.

O GM ativo processa as operações serialmente. Cada alteração usa um único `actor.update` para gravar a quantidade absoluta de gp e um comprovante em `flags.nimrod-sync.arenaCurrency`. Perda da resposta após a gravação é recuperada pelo comprovante; o delta não é reaplicado. Há concessão temporária por cliente no backend, sequência monotônica por operação e detecção de mudança de saldo antes da gravação. Não há transação distribuída com alterações arbitrárias feitas simultaneamente por módulos externos: divergências detectadas exigem revisão, e não autorizam sobrescrever saldos.

Requisitos operacionais: mundo aberto, Nimrod Sync atualizado, conta GM associada ao Nimrod com token vigente e ponte/backend acessíveis. Sem um consumidor ativo, novas inscrições pagas são bloqueadas. Operações que nunca foram assumidas expiram em dez minutos; operações assumidas com resultado incerto permanecem para reconciliação por comprovante. Prêmios/estornos não confirmados não liberam novas inscrições daquele personagem.

A migration 037 é aditiva e muda a configuração da Arena para `currencyMode=foundry-gp`; a mudança invalida autorizações de adversário dadas sob a carteira antiga. O histórico e as aprovações de combate não são descartados. Publicar backend, frontend, ponte e módulo juntos; recarregar o Foundry depois da publicação. Para reverter com novas operações já criadas, interromper novas inscrições e reconciliar as operações antes de retornar ao comportamento legado; não apagar tabelas, comprovantes ou volumes.

Referência da API nativa: [Actor.update — Foundry 14](https://foundryvtt.com/api/v14/classes/foundry.documents.Actor.html#update).

## Validação

- Backend completo: 321 testes passaram, incluindo 30 integrações reais da Arena em PostgreSQL descartável. Os 18 testes condicionais de missões não foram executados. O teste de WebSocket inicialmente recebeu a identidade de desenvolvimento do `.env`; reexecutado com `DEV_USER_EMAIL` vazio, confirmou a recusa de acesso anônimo e a suíte passou.
- Frontend: build/TypeScript, lint e 59 testes passaram. Edge/Playwright validou inscrição, confirmação de moeda pelo consumidor sintético, combate, relatório, consentimento, ranking e administração. Desktop e celular passaram nas verificações axe sem violações.
- Ponte: 6 testes HTTP passaram, cobrindo preservação de moeda/mundo, rejeição de saldos inválidos, exigência do JWT, encaminhamento de autorização e falha de transporte.
- O complemento de associação autônoma passou em 65 testes da Arena e 6 testes HTTP da ponte, incluindo confirmação humana obrigatória e operação sem o módulo Nimrod Bridge instalado.
- Testes de falha cobrem perda da resposta após alteração nativa, repetição de confirmação, débito recusado em pareamento entre jogadores, estorno tardio, concessão vencida, recibo forjado e operação de outro mundo.
- A retomada por outro cliente de uma operação já preparada só reconcilia um comprovante existente. Sem comprovante, bloqueia para revisão do mestre, em vez de competir com uma gravação cujo resultado ainda é incerto.
- Foi corrigida a colisão entre o diretório do tutorial e a rota React `/arena`, com duas localizações exatas no Nginx do frontend. Os arquivos do tutorial continuam acessíveis normalmente.

Nenhuma cobrança ou recompensa de teste foi criada em fichas reais.

## Publicação no servidor

Backup privado: `/home/raui/.local/state/nimrod/arena-currency-20261026-XHeBWc`. Preservados dump PostgreSQL, fontes e imagens anteriores; há um segundo dump imediatamente antes da migration. Foram substituídos somente backend, frontend e ponte. O PID do serviço Foundry permaneceu igual.

A migration 037 foi aplicada e registrada. A conferência preservou 16 usuários, 36 personagens, uma partida histórica e dois lançamentos históricos, com zero operações novas de moeda. As rotas `/arena`, `/arena/` e os tutoriais responderam 200. A rota de moeda recusou acesso sem JWT com 401.

A primeira imagem do frontend herdou permissões restritas dos diretórios de preparação e entregou o fallback HTML ao tentar ler JavaScript. As permissões dos arquivos públicos foram corrigidas para diretórios 755 e arquivos 644, e as respostas dos 52 arquivos foram conferidas por hash e tipo. O Nginx agora retorna 404 para scripts inexistentes. O empacotador de preparação foi corrigido para normalizar as permissões após extrair as fontes. O diretório privado de backup continua restrito.

Como alguns scripts incorretos ficaram em cache, o frontend foi compilado novamente com base de arquivos `/arena-release-20261026/`; os caminhos de navegação da aplicação continuam iguais. Os 52 arquivos dessa versão passaram novamente em hash e tipo, e a interface carregou com Arthur, 1 PO, entrada 0 PO e prêmio 1 PO. A imagem final foi persistida como `nimrod-frontend:currency-published-20261026`, digest `sha256:3fe23fa791ed37c201e06b72f7eeeb5aa262b2ee4d1a741ef4c5a358c68cf437`, também na tag padrão. O código da aplicação nessa compilação é o mesmo validado anteriormente; a alteração foi a base dos arquivos estáticos. O endereço do script inicial com query foi uma tentativa intermediária e foi substituído pela versão completa dos arquivos.

A entrada foi inicialmente configurada em 1 PO na publicação. O painel registrou alteração para 0 PO posteriormente, e o usuário confirmou manter **entrada gratuita / prêmio 1 PO**. Essa alteração foi preservada.

O saldo sincronizado do Arthur na conferência foi 1 PO; as outras moedas permaneceram em 50 peças de cobre (`cp`), 5 de prata (`sp`), 10 de electro (`ep`) e 1 de platina (`pp`). Esse saldo foi lido da ficha, sem ajustes nesta publicação. O perfil segue Guerreiro 2, PV máximos 16, cota de malha, escudo, espada longa e Proteção, resultando em CA 18. A revisão anterior foi comparada com o perfil validado antes da renovação da aprovação.

As respostas HTML de /arena, /arena/ e /index.html receberam Cache-Control: no-store, verificado por HTTP. Um cliente que já guardou a resposta anterior ainda pode precisar de atualização completa; a aba de conferência foi deixada no endereço com query de versão. A associação de moeda não foi concluída enquanto o cliente Foundry permaneceu com o script anterior em cache.
