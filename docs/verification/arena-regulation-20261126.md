# Verificação inicial do Regulamento Arena v1 — 26/11/2026

**Registro histórico da primeira tabela local.** A tabela foi revisada a pedido do usuário; os resultados atuais e a comparação com sementes novas estão em [Ajuste suave](arena-regulation-tuning-20261126.md). Os números abaixo continuam sendo evidências da tabela anterior, preservada no checkpoint inicial.

Implementação local; **não publicada nem verificada no servidor público**. Motor `arena-regulation-1.0.0`, política `89db1b4e31e6b2118f63b4a86a73f67f2296ffcc6a20a77d270d40c70f5b9bce`. A [auditoria das 39 fichas](arena-regulation-39-offline-20261126.md) usa uma captura antiga identificada por data e hash, não uma consulta atual. O regulamento é separado das validações oficiais.

## Equilíbrio medido

A calibração usou cinco rodadas de 6.336 duelos de desenvolvimento. Os coeficientes finais são a média geométrica dos pesos das iterações 1–4, arredondada a três casas decimais. A amostra final usa um namespace de sementes independente (`final-rules-holdout-20261126`), sem reutilizar os seeds de calibração. Os coeficientes não foram alterados após examinar esta amostra final.

São **21.120 duelos puramente em memória**: 66 pares das 12 classes, nos 20 níveis, oito sementes por par e dois espelhamentos de posição. As três estratégias do motor alternam ciclicamente; os oponentes sempre têm exatamente o mesmo nível. Não se acessa DB, fila, Foundry ou produção. Nenhuma partida é persistida.

A medição final inclui a regra de medo que permite ataque estacionário ao alcance e impede aproximação voluntária. A heurística específica de multiclasses não se aplica aos perfis monoclasse desta medição.

**Zero empates**, média **7,64 rodadas**. Taxas agregadas por classe/faixa, em porcentagem:

| Classe | Níveis 1–4 | Níveis 5–10 | Níveis 11–16 | Níveis 17–20 |
|---|---:|---:|---:|---:|
| Bárbaro | 54,40% | 43,09% | 47,54% | 53,13% |
| Bardo | 51,14% | 51,99% | 52,37% | 53,69% |
| Clérigo | 53,98% | 51,80% | 49,53% | 46,88% |
| Druida | 49,86% | 58,33% | 55,97% | 57,10% |
| Guerreiro | 50,00% | 38,26% | 48,30% | 43,61% |
| Monge | 53,69% | 49,91% | 49,53% | 42,19% |
| Paladino | 41,62% | 48,86% | 42,05% | 47,30% |
| Patrulheiro | 50,99% | 52,37% | 44,03% | 60,65% |
| Ladino | 56,82% | 61,65% | 50,66% | 44,89% |
| Feiticeiro | 40,48% | 46,02% | 54,17% | 48,72% |
| Bruxo | 44,60% | 48,01% | 53,69% | 54,69% |
| Mago | 52,41% | 49,72% | 52,18% | 47,16% |

A faixa de **38,26% a 61,65%** é uma agregação por classe/faixa. Não significa que cada nível individual ou confronto esteja nesse intervalo, nem mede todas as combinações multiclasse, escolhas humanas ou probabilidades exatas. O propósito é evitar diferenças extremas na competição automática; não há garantia de 50/50. Os dados completos por nível estão no cache privado de evidências.

## Cobertura funcional

- Execução consolidada: **424 testes / 54 arquivos**, sem falhas ou testes ignorados. PostgreSQL exclusivo `nimrod-arena-test` / `arena_test`, porta local 55439, schemas descartáveis. Inclui pipeline real de projeção em ambiente sintético, aprovação oficial, seleção/identidade, owner, consentimento, quotes, worker, relatórios, torneios e economia.
- 12 classes × 20 níveis, simulação repetível e sem mutação; 66 combinações multiclasse 10/10, inclusive fontes mistas. Compra de atributos conferida independentemente; adulteração de perfis recusada. Há verificações específicas de cura limitada, retorno do bárbaro, movimentação com medo e escolha de arma em multiclasse marcial/conjurador. Não se enfraquecem os validadores SRD.
- Regressão: **520 casos históricos 2014 e 66 casos 2024 reproduzidos exatamente**, sem atualizar goldens. APIs oficiais continuam recusando o pacote formato 4 onde exigem ficha oficial.
- Integração do regulamento: torneios de quatro participantes, eliminação simples e dupla, identidade reavaliada por duelo, mudança de classe e retirada do consentimento bloqueiam novas partidas. Nenhum saldo, ledger, ranking oficial, XP, item ou reputação é alterado por esses duelos, mesmo com configurações globais positivas nas fixtures.
- Captura de 39 fichas: 34 pacotes adaptados válidos, incluindo os oito multiclasses; três aguardam projeção oficial v2, dois têm classe/nível inválidos. Cada pacote válido passou em seis execuções puras repetidas, total de **204 execuções**. Isso não representa novas aprovações nem sincronizações em produção.
- Frontend: build de produção e lint dos quatro componentes alterados passaram; módulos/scripts novos também passaram no lint. Não foi preparado build Linux ou imagem de publicação nesta etapa.

## Interface com backend real local

Dois contextos de navegador representam GM e dono. Um feiticeiro 12 cuja fonte é bloqueada no modo oficial visualiza 114 PV, CA 15, atributos, coeficiente, magias e capacidades adaptadas. O aceite começa desmarcado e a inscrição desabilitada. Após aceite, o jogador entra; o GM adiciona três NPCs originais adaptados por cópia e a chave com repescagem termina em campeão.

Os relatórios mostram o pacote utilizado. Foram conferidos desktop 1440×1100 e celular 390×844, sem overflow da página, erros JavaScript ou violações axe WCAG A/AA na amostra. Também passou novamente a verificação anterior da Arena oficial, ranking, catálogo, moedas sintéticas e torneio oficial. Testes locais não equivalem a uma sessão de usuários em produção.

Evidências locais: `node_modules/.cache/arena-regulation-20261126/ui/results.json`, `ui/player-package-desktop.png`, `ui/report-1440.png`, `ui/report-390.png`, `official-ui.log`, `final-tests.log`, `build.log`, `character-audit.json` e `holdout-final-rules.json`. O checkpoint e seu manifesto registram os arquivos exatos desta implementação.

Holdout SHA-256: `b440fa99b8411948a9523601ad2c13feb029a8b2e00fd8a804388d8960094445`. Consulte o [regulamento](../rules/ARENA-REGULATION-V1.md) e o [estado operacional](../operations/arena-regulation-20261126.md).
