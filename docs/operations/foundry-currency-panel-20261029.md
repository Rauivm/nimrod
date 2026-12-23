# Painel da Moeda da Arena — 29/10/2026

Status: publicação da versão 4.1.1 autorizada pelo usuário, concluída e conferida na sessão GM em 29/10/2026. Os cinco arquivos foram conferidos por hash na origem e nos endereços públicos. Não houve commit, reinício do Foundry ou operação de teste em moedas reais nesta correção.

## Diagnóstico e escopo

O botão fixo `Moeda da Arena · conectar mestre` era criado por `foundry-module/nimrod-sync/currencyIdentity.js`, diretamente no body, com posição fixa e sem controles de movimentação, minimização ou ocultação. Cada clique abria um diálogo modal separado e descartava a solicitação de associação anterior.

O painel com nomes dos jogadores, latência e FPS é separado. Sua estrutura foi identificada no template nativo instalado `C:/Program Files/Foundry Virtual Tabletop/resources/app/templates/ui/players.hbs`, com `players-active` e `performance-stats`. Esse template e módulos externos não foram editados.

A página de entrada e a sessão GM do servidor exibiram **Version 14 Build 360** em 29/10; a sessão informou **dnd5e 5.3.2**. A árvore da interface confirmou `players-active` e `performance-stats` como área separada do botão do módulo. A instalação desktop local consultada é **13.351**. A correção usa DOM padrão e o registro de submenu com `ApplicationV2`, disponível nas gerações 13 e 14: [API ClientSettings v14](https://foundryvtt.com/api/v14/classes/foundry.helpers.ClientSettings.html#registermenu), [API v13](https://foundryvtt.com/api/v13/classes/foundry.helpers.ClientSettings.html#registermenu). Não depende de alterações nas regras do sistema dnd5e.

Esta entrega trata da reclamação de interface da imagem. As demais expansões descritas no texto anexado não foram misturadas à correção: elegibilidade, motor, NPCs, ranking e contratos de pagamento permanecem os existentes.

## Comportamento

- O Nimrod Sync 4.1.1 inicia compacto, com indicador de conexão e botão de ocultar.
- O painel expandido oferece minimizar, ocultar e opacidade do fundo entre 20% e 100%. Texto e controles continuam opacos.
- Cabeçalho/pegador permitem arrastar com mouse ou toque. No pegador, setas movem 10 px, Shift+seta move 40 px e Home retorna à posição inicial. Escape recolhe o painel.
- A posição é limitada à área visível, inclusive após redução de resolução. O conteúdo rola internamente em telas pequenas.
- As preferências ficam no localStorage, por mundo, usuário Foundry e painel. Não são configurações compartilhadas do mundo e não contêm token, comprovante ou segredo.
- Para reabrir, o GM usa **Configurações → Nimrod Sync → Painel da Moeda da Arena → Mostrar painel da Arena**. A abertura coloca o painel à frente das janelas de configuração existentes; recolher devolve sua camada discreta.
- Ocultar ou minimizar não interrompe o consumidor de moeda. O estado de conexão continua sendo atualizado, e um erro não força o painel a abrir.
- A associação acontece no próprio painel, sem modal que bloqueie o mapa. A solicitação em andamento sobrevive à ocultação e minimização.
- Reabertura e reinicialização não duplicam o painel. Usuários sem papel GM não recebem o painel de associação.

## Arquivos

- `foundry-module/nimrod-sync/currencyPanel.js`: interface, persistência, arraste, teclado, tamanho, opacidade e ciclo de vida.
- `foundry-module/nimrod-sync/currencyIdentity.js`: integração do painel e submenu nativo; mantém o protocolo de confirmação do vínculo.
- `foundry-module/nimrod-sync/currency.js`: comunica estado do consumidor à interface, sem mudar os cálculos, concessões ou comprovantes das operações.
- `foundry-module/nimrod-sync/nimrod-sync.js`: conecta os estados do consumidor ao painel.
- `foundry-module/nimrod-sync/module.json`: versão 4.1.1.
- `frontend/verification/foundry-currency-panel.cjs`: fixture e validação local com os módulos reais, transporte sintético e nenhuma conta ou ficha de produção.

## Validação

11 testes existentes de moeda e identidade passaram:

```
cd backend
npm exec vitest run --config vitest.arena.config.js tests/arenaCurrency.test.js tests/arenaCurrencyIdentity.test.js
```

A verificação de navegador é executada com:

```
node frontend/verification/foundry-currency-panel.cjs
```

Ela cobre nove grupos de cenários: estados compacto/aberto; posição após recarregar; opacidade apenas no fundo e isolamento dos gestos do mapa; processamento e erros com painel oculto; reabertura pelo submenu e reconexão; preferências separadas por usuário e ausência de duplicatas; associação preservada e confirmação obrigatória; redimensionamento até 240×260, teclado e axe; ausência do painel para jogadores sem GM.

O teste de reabertura também cria uma janela de configuração em camada superior e verifica que o painel reaberto fica acessível. O axe é executado no painel a 100% de opacidade no fundo da fixture; a transparência de 20% é verificada separadamente, mantendo a opacidade dos textos em 100%. Essa auditoria não garante contraste sobre qualquer mapa arbitrário.

Resultados e imagens: `node_modules/.cache/foundry-currency-panel-20261029/`. A prévia é identificada visualmente como local e usa apenas dados sintéticos. Não substitui validação posterior na sessão real do Foundry.

## Publicação

O texto fornecido pelo usuário determina: **“Não realizar commit nem deploy sem autorização explícita.”** O usuário autorizou a publicação com “Pode”. O pacote contém apenas os cinco arquivos alterados do módulo; não inclui collector, backend, dados de mundos, credenciais ou imagens.

Os hashes anteriores corresponderam à base 4.1.0, sem alterações concorrentes. O pacote `nimrod-sync-panel-4.1.1.tgz` tem SHA-256 `b4489f59c205959db34fc9320c241f3e2cd715c606ef6aa286e3006d6d456308`.

Backup privado efetivo: `/home/raui/.local/state/nimrod/panel-ui-20261029-DrWgSM`, incluindo arquivos anteriores, manifesto e `published.json`. O PID do Foundry permaneceu **2166145**, ativo. A instalação usou substituição de arquivo com permissões 644, sem reiniciar mundo ou serviços. Nenhuma configuração econômica foi modificada: permanece a última preferência de entrada gratuita e prêmio de 1 PO.

A tentativa inicial parou antes da cópia porque o Node não está no PATH do host. A checagem de sintaxe passou usando o Node do contêiner existente do backend. Após a cópia, o cliente HTTP Python recebeu 403 na consulta pública; a validação com curl conferiu os cinco arquivos na origem, nos endereços públicos com query e nos endereços canônicos, todos com os hashes esperados. Não houve alteração nas proteções de acesso.

O navegador GM ainda exibiu o botão antigo após uma recarga comum. Após o usuário atualizar com Ctrl+F5, a sessão real passou a exibir o painel novo. Foram conferidos minimizar, ocultar e reabrir pelo botão **Mostrar painel da Arena** do submenu nativo. A reabertura colocou o painel acima das configurações, e foi possível fechar a janela de configurações mantendo o painel no mapa. O movimento de 10 px pelo teclado e sua reversão foram conferidos. A opacidade escolhida pelo usuário (45% ao fim da conferência) foi preservada.

Registro da sessão publicada: `node_modules/.cache/foundry-currency-panel-20261029/published-foundry-panel.png`. A sessão GM permaneceu sem associação de moeda; não se criou vínculo, combate, cobrança ou prêmio para testar esta correção. A continuidade do consumidor quando oculto foi validada na fixture com os módulos reais. Clientes que já estavam abertos devem usar Ctrl+F5 para carregar os arquivos novos.
