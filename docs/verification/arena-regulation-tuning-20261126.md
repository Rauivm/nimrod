# Ajuste suave do Regulamento Arena v1 — 26/11/2026

**Registro anterior ao bônus de PV do guerreiro puro 5–10.** Os coeficientes desta etapa foram mantidos. A regra e a comparação mais recentes estão em [PV do guerreiro puro](arena-regulation-fighter-hp-20261126.md); os números abaixo medem a etapa de dano, antes desse bônus.

Revisão do **rascunho local ainda não publicado**, solicitada pelo usuário após analisar as taxas por classe e faixa. Não houve alteração no Foundry nem publicação no servidor. As regras de atributos, PV, CA, cura, magias e recursos permanecem as mesmas; esta revisão altera apenas os coeficientes de dano.

## Critério definido antes da nova medição

Usou-se como referência o [holdout anterior de 21.120 duelos](arena-regulation-20261126.md). Para cada uma das 48 combinações de classe/faixa:

- Abaixo de 48%: pequeno aumento do coeficiente de dano.
- Acima de 52%: pequena redução do coeficiente de dano.
- De 48% a 52%, inclusive: coeficiente preservado.

O ajuste percentual é `(50 − taxa anterior) × 0,5`, limitado a ±6%. Aplica-se sobre o coeficiente existente, com arredondamento a três casas decimais. Não se normaliza a tabela inteira, para não mudar indiretamente as classes que estavam na margem aceita. O arredondamento deixa o maior ajuste efetivo abaixo de 6%.

Resultado do plano: **15 buffs, 18 nerfs e 15 coeficientes preservados**. O bardo de nível 1–4 permanece com seu coeficiente anterior, pois a referência era 51,14%. As multiclasses recebem o novo coeficiente pela mesma média ponderada dos níveis, sem alterações nas classes ou níveis oficiais.

O plano foi salvo antes de medir os novos resultados. Não se repetem ciclos de calibração em busca de uma taxa específica. A única exceção ao plano inicial é a proteção de arredondamento do bruxo descrita abaixo; depois dela, a tabela é congelada e medida com outro conjunto novo de sementes.

### Proteção contra nerf excessivo por arredondamento

Na primeira comparação pareada, o bruxo de nível 17–20 caiu de 53,27% para 40,06%, embora o coeficiente tivesse mudado apenas de 1,011 para 0,987. Como o motor arredonda cada parcela de dano para baixo, cruzar o valor 1 reduz sistematicamente parcelas inteiras de dano. Esse resultado não atende ao pedido de um nerf pequeno.

Para essa única combinação, o coeficiente final é **1,000**, redução de aproximadamente **1,09%** sobre o original, mantendo a regra de arredondamento existente. Todos os demais 47 coeficientes seguem o plano inicial. Isso evita o salto imediatamente abaixo de 1; pode preservar o dano de vários golpes individuais, pois um coeficiente menor não implica redução em cada valor inteiro de dano. Os buffs e nerfs dos adversários também influenciam a taxa final do bruxo.

O primeiro candidato e seus resultados permanecem no cache, separados da medição final. Nenhuma regra de magia, dado, cura ou ataque foi alterada para compensar esse resultado.

## Comparação controlada

A primeira comparação usa sementes `gentle-balance-paired-20261126`. A tabela final, já com a proteção de arredondamento, é medida com outro conjunto novo (`gentle-balance-final-20261126`), também diferente das sementes de calibração e do holdout anterior. O checkpoint imutável da tabela original executa as mesmas sementes finais para uma comparação pareada correta, sem reverter arquivos de trabalho.

Há 21.120 duelos por tabela em cada comparação: 12 classes, 66 pares, todos os níveis 1–20, oito sementes por par e posições espelhadas. Estratégias e demais regras são idênticas. As simulações rodam apenas em memória, sem banco, rede, partidas persistidas ou moeda. O checkpoint antigo é usado somente como motor puro de referência; nenhum script de publicação, SSH ou migration antiga é executado.

As taxas abaixo são agregadas por classe/faixa. Não equivalem à probabilidade exata de cada confronto ou a uma garantia de que toda classe ficará entre 48% e 52%. O pedido é de ajuste suave, preservando diferenças entre os pacotes.

<!-- paired-results:start -->
Na comparação final com **as mesmas sementes novas**, a faixa passou de **35,89%–65,34%** para **41,48%–56,63%**. O desvio absoluto médio em relação a 50%, nas 48 combinações de classe/faixa, caiu de **4,49 para 2,67 pontos percentuais**. As combinações dentro de 48%–52% passaram de 13 para 20.

A tabela final teve zero empates e média de **7,62 rodadas**. São **42.240 duelos** nessa comparação pareada final, além dos 42.240 do primeiro candidato. Os números da coluna “antes” abaixo são da referência reexecutada com as novas sementes; por isso podem diferir da primeira amostra apresentada ao usuário.

Cada célula mostra **antes → depois**, em porcentagem:

| Classe | Níveis 1–4 | Níveis 5–10 | Níveis 11–16 | Níveis 17–20 |
|---|---:|---:|---:|---:|
| Bárbaro | 55,54 → 53,55 | 44,22 → 46,50 | 45,93 → 47,06 | 55,26 → 53,41 |
| Bardo | 52,27 → 52,13 | 52,84 → 52,08 | 53,79 → 52,65 | 55,82 → 53,84 |
| Clérigo | 52,27 → 51,14 | 48,01 → 46,97 | 50,28 → 49,91 | 45,31 → 47,02 |
| Druida | 46,45 → 45,17 | 58,90 → 55,97 | 55,59 → 53,22 | 54,12 → 52,70 |
| Guerreiro | 55,11 → 52,98 | 35,89 → 44,41 | 49,81 → 49,62 | 46,16 → 50,57 |
| Monge | 51,28 → 50,43 | 48,96 → 48,20 | 51,04 → 50,85 | 40,48 → 45,17 |
| Paladino | 37,22 → 41,48 | 51,80 → 50,57 | 42,90 → 48,96 | 43,18 → 43,89 |
| Patrulheiro | 50,71 → 50,85 | 57,77 → 56,63 | 44,22 → 45,64 | 65,34 → 56,11 |
| Ladino | 54,12 → 50,28 | 58,14 → 54,83 | 48,96 → 49,53 | 44,46 → 46,59 |
| Feiticeiro | 44,89 → 50,71 | 41,86 → 43,37 | 54,17 → 52,37 | 47,44 → 47,59 |
| Bruxo | 47,87 → 49,86 | 51,80 → 51,42 | 52,37 → 50,19 | 54,12 → 53,13 |
| Mago | 52,27 → 51,42 | 49,81 → 49,05 | 50,95 → 50,00 | 48,30 → 50,00 |

Ainda há combinações fora de 48%–52%, especialmente paladino 1–4, guerreiro/feiticeiro 5–10 e patrulheiro 17–20. Não foram feitos novos ajustes após examinar essa amostra final. Os multiplicadores foram mantidos como intervenção pequena, conforme solicitado, sem perseguir 50% usando as sementes de validação.
<!-- paired-results:end -->

## Coeficientes alterados

<!-- coefficient-results:start -->
| Classe / níveis | Coeficiente anterior | Coeficiente final | Ajuste efetivo de dano |
|---|---:|---:|---:|
| Bárbaro 1–4 | 0,608 | 0,595 | -2,14% |
| Bárbaro 5–10 | 0,572 | 0,592 | +3,50% |
| Bárbaro 11–16 | 0,454 | 0,460 | +1,32% |
| Bárbaro 17–20 | 0,513 | 0,505 | -1,56% |
| Bardo 11–16 | 2,212 | 2,186 | -1,18% |
| Bardo 17–20 | 3,672 | 3,604 | -1,85% |
| Clérigo 1–4 | 1,182 | 1,158 | -2,03% |
| Clérigo 17–20 | 2,571 | 2,611 | +1,56% |
| Druida 5–10 | 1,962 | 1,880 | -4,18% |
| Druida 11–16 | 1,587 | 1,540 | -2,96% |
| Druida 17–20 | 2,044 | 1,971 | -3,57% |
| Guerreiro 5–10 | 0,589 | 0,624 | +5,94% |
| Guerreiro 17–20 | 0,488 | 0,504 | +3,28% |
| Monge 1–4 | 0,703 | 0,690 | -1,85% |
| Monge 17–20 | 0,401 | 0,417 | +3,99% |
| Paladino 1–4 | 0,449 | 0,468 | +4,23% |
| Paladino 11–16 | 0,542 | 0,564 | +4,06% |
| Paladino 17–20 | 0,527 | 0,534 | +1,33% |
| Patrulheiro 5–10 | 1,219 | 1,205 | -1,15% |
| Patrulheiro 11–16 | 1,069 | 1,101 | +2,99% |
| Patrulheiro 17–20 | 0,776 | 0,735 | -5,28% |
| Ladino 1–4 | 1,203 | 1,162 | -3,41% |
| Ladino 5–10 | 1,192 | 1,123 | -5,79% |
| Ladino 17–20 | 1,079 | 1,107 | +2,59% |
| Feiticeiro 1–4 | 0,830 | 0,870 | +4,82% |
| Feiticeiro 5–10 | 0,622 | 0,634 | +1,93% |
| Feiticeiro 11–16 | 0,848 | 0,830 | -2,12% |
| Bruxo 1–4 | 1,833 | 1,882 | +2,67% |
| Bruxo 11–16 | 1,178 | 1,156 | -1,87% |
| Bruxo 17–20 | 1,011 | 1,000 | -1,09% |
| Mago 1–4 | 1,450 | 1,433 | -1,17% |
| Mago 11–16 | 1,058 | 1,046 | -1,13% |
| Mago 17–20 | 1,146 | 1,162 | +1,40% |

<!-- coefficient-results:end -->

## Validação e estado

<!-- validation-results:start -->
- **424 testes em 54 arquivos**, sem falhas ou testes ignorados, executados novamente após fixar a tabela final. Incluem as 12 classes × 20 níveis, multiclasses, API real/worker local, consentimento, proteções da economia e os replays exatos de 520 casos 2014 e 66 casos 2024.
- Auditoria repetida com a tabela final sobre a captura antiga: **34 pacotes válidos / 5 bloqueados**, 204 simulações puras e fonte inalterada. [Relatório](arena-regulation-39-offline-20261126.md). Não houve nova consulta ou aprovação em produção.
- Nenhuma alteração no código de combate ou no frontend; só a tabela JSON de coeficientes mudou entre os arquivos executáveis do checkpoint anterior. As verificações anteriores de build, lint e interface ficam preservadas como evidência da mesma implementação de interface; não foram repetidas nesta revisão de dados.
- Mesma versão de rascunho 1.0.0, ainda nunca publicada, com hash de política novo: `5dd79ab04b9043ff598aad194097ae994cb3455771f05bf63d74ab5fa60b5d29`. O checkpoint anterior e o hash antigo `89db1b4e31e6b2118f63b4a86a73f67f2296ffcc6a20a77d270d40c70f5b9bce` foram preservados. Uma versão já publicada não deve ser alterada dessa forma.
- Dados, plano, proteção de arredondamento, comparação e logs: `node_modules/.cache/arena-regulation-tuning-20261126/`. Nenhuma conexão SSH, publicação, reinício, migration de produção, commit ou push.

Hashes SHA-256 das evidências:

| Arquivo no cache desta revisão | SHA-256 |
|---|---|
| plan.json | `c3d3002e5f0a40f71984d8985b5448b1a02ed78df0b650672ebcdd0ac1ebf777` |
| rounding-guard.json | `0abee37866b564de2348dc374f7b570b958b91db04bbc715a5fda32b58147d9d` |
| final-before.json | `c16a379dff24ac8d13c99cf967fcf98e1e2482e06c77405b36c8e2fe1dcc928c` |
| final.json | `19462d497d7870436b978da8d98318260d562dcbad67bde8356b3685f0578e4a` |
| final-weights.json | `4b235c5f60aa2c06c025576668a3884b7b1970be83feb827caae7d2f60cc3e0f` |
| final-tests.log | `99e59cd7bf7b9f6c5606f68dcd1a9b777474cf9fb22c122996a11a94d8e2129f` |
| character-audit-final.json | `a5159eda5c044089ea405c34ef1ce7283e4efaad9c45aab7a588c71b3b50b048` |

<!-- validation-results:end -->

O regulamento continua opcional, somente em torneios, com aceite específico, classificação própria e sem recompensas ou ranking oficial. A economia global de entrada 0 PO/prêmio 0 PO permanece preservada. A revisão muda o hash de política e, por isso, perfis/termos antigos não passam silenciosamente como se pertencessem à nova tabela.
