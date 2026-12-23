# Regulamento Arena v1

Versão **1.0.0**, regulamento próprio **NIMROD-ARENA-1**, publicado em 26/11/2026 às 16h28 (America/Sao_Paulo). Inclui os ajustes suaves de dano por faixa e o bônus de PV do guerreiro puro. [Critério e comparação](../verification/arena-regulation-tuning-20261126.md). [Publicação e verificações](../operations/arena-regulation-publication-20261126.md).

O mestre escolhe **Regulamento Arena v1 · padronizado** no campo Edição ao criar um torneio. O jogador vê o pacote resultante e precisa aceitar sua participação. A Arena Livre e os torneios das edições oficiais mantêm suas próprias regras e validações. Participar deste regulamento não equivale a aprovar a ficha nas regras oficiais.

## Ficha oficial e identidade

O Foundry é a fonte oficial. O Nimrod consulta nome, IDs do personagem/Actor/mundo, classes, níveis de cada classe, edição e classe inicial quando registrada. Não escreve nos documentos do Foundry. Plutonium, inventário, atributos, recursos, efeitos, moeda e escolhas originais continuam na ficha oficial.

São aceitas as 12 classes da tabela abaixo, níveis totais 1–20, inclusive multiclasses e combinações de fontes 2014/2024. Cada classe e seu nível são preservados como identidade. Subclasses, espécie, talentos, magias, equipamentos e efeitos originais são substituídos explicitamente pelo pacote de torneio. Classes adicionais ou dados de identidade/nível inconsistentes não recebem uma classe fictícia como substituta.

É necessária uma projeção oficial v2 com identidade válida. O personagem deve estar ativo, vivo e não aposentado. O nível do torneio deve ser exatamente igual ao nível total do personagem. Dados ainda não sincronizados ou fichas sem nível válido continuam bloqueados.

## Atributos, equipamento e recursos

- Compra padronizada com orçamento de 27 pontos: valores de 8 a 15 custam respectivamente 0, 1, 2, 3, 4, 5, 7 e 9 pontos. Em multiclasses, os requisitos mínimos das classes são atendidos primeiro. Depois o orçamento prioriza atributo principal, Constituição, atributo secundário e os demais na ordem FOR/DES/CON/INT/SAB/CAR.
- Bônus comum de +2 no principal e +1 em Constituição. Aumentos de atributo nos níveis 4/8/12/16/19 de cada classe, mais 6/14 de guerreiro e 10 de ladino: dois pontos por ocorrência, seguindo a mesma prioridade, com limite 20. Não se importam bônus de atributos da ficha original.
- A classe dominante é a de maior nível individual. Em empate, prevalece a classe inicial oficial quando presente; depois, a ordem alfabética dos identificadores. Ela define arma, CA, prioridades dos atributos e pacote base. A classe inicial oficial define as proficiências iniciais; se ausente, usa-se a dominante.
- **PV base = 26 + 8 × (nível total − 1)** para todos. Guerreiro **puro** dos níveis **5–10** recebe **+5% desses PV base**, arredondados para baixo. Multiclasse não recebe o bônus, mesmo com guerreiro dominante ou inicial. Exemplos: guerreiro 5 tem 60 PV; guerreiro 10 tem 102 PV; guerreiro 5 / mago 1 tem 66 PV. [Tabela completa e medição](../verification/arena-regulation-fighter-hp-20261126.md).
- A CA base vem da tabela abaixo; efeitos temporários implementados, como Shield, ainda podem modificá-la.
- Armas e focos são do pacote, sem bônus mágicos. Arcos recebem 60 flechas por duelo. Ladino também recebe arco curto como alternativa. Sem poções ou outros consumíveis do inventário oficial.
- Todos começam cada duelo descansados, com recursos do pacote restaurados. Não há cobrança nem consumo de recurso ou munição no Foundry.
- Os pacotes usam uma base técnica comum de espécie humana e talentos Tough, Alert e Lucky. A fórmula comum de PV prevalece sobre bônus corporais internos. Esses nomes descrevem o pacote da Arena, sem atribuí-los à ficha oficial.

| Classe | Principal / secundário | CA base | Arma principal | Base adaptada de capacidades |
|---|---|---|---|---|
| Bárbaro | FOR / DES | 16 | Machado grande | Berserker: fúria, ataques e resistência; recuperação limitada |
| Bardo | CAR / DES | 16 | Adaga | Conhecimento: conjuração, inspiração e defesa |
| Clérigo | SAB / DES | 17 | Maça | Vida: conjuração e cura limitada |
| Druida | SAB / DES | 17 | Bordão | Terra árida: conjuração; sem formas ou criaturas auxiliares |
| Guerreiro | FOR / DES | 18 | Espada grande | Campeão: ataques, surto de ação e recuperação limitada |
| Monge | DES / SAB | 16 | Desarmado | Mão Aberta: artes marciais, foco e mobilidade; sem atordoamento |
| Paladino | FOR / CAR | 18 | Espada longa | Devoção: ataques, smite, aura e cura limitada |
| Patrulheiro | DES / SAB | 16 | Arco longo | Caçador: marca, tiro e defesas |
| Ladino | DES / SAB | 16 | Rapieira | Ladrão: ataque furtivo, mobilidade e evasão |
| Feiticeiro | CAR / DES | 15 | Adaga | Dracônico: conjuração e metamagias do pacote |
| Bruxo | CAR / DES | 16 | Adaga | Corruptor: Pacto, rajadas e invocações do pacote |
| Mago | INT / DES | 15 | Adaga | Evocador: conjuração; sem magia ilimitada de maestria/assinatura |

As capacidades aparecem apenas nos níveis em que o pacote as concede. Essa tabela descreve a identidade de combate adaptada, não uma promessa de implementar todas as habilidades das subclasses originais. A lista exata de magias, atributos, empunhadura e ajustes é exibida antes do aceite e no relatório.

## Dano e multiclasses

O dano contra o adversário recebe um coeficiente por classe e faixa de nível. Cada parcela de dano é multiplicada e arredondada para baixo antes das resistências e demais reduções usuais. Dano contra si mesmo não recebe esse ajuste. O relatório identifica o multiplicador utilizado.

Em multiclasses, usa-se a média dos coeficientes das classes ponderada por seus níveis individuais, na faixa do **nível total**, arredondada para três casas decimais. Exemplo: guerreiro 5 / mago 1 usa `(5 × 0,624 + 1 × 1,010) / 6 = 0,688`. Recursos e progressão continuam respeitando os níveis de cada classe. A automação escolhe entre ações do pacote; ela não recebe decisões humanas durante o duelo.

<!-- balance-table:start -->
| Classe | Níveis 1–4 | Níveis 5–10 | Níveis 11–16 | Níveis 17–20 |
|---|---:|---:|---:|---:|
| Bárbaro | 0,595 | 0,592 | 0,460 | 0,505 |
| Bardo | 1,335 | 1,482 | 2,186 | 3,604 |
| Clérigo | 1,158 | 2,101 | 2,726 | 2,611 |
| Druida | 2,096 | 1,880 | 1,540 | 1,971 |
| Guerreiro | 0,467 | 0,624 | 0,514 | 0,504 |
| Monge | 0,690 | 0,590 | 0,588 | 0,417 |
| Paladino | 0,468 | 0,542 | 0,564 | 0,534 |
| Patrulheiro | 1,271 | 1,205 | 1,101 | 0,735 |
| Ladino | 1,162 | 1,123 | 1,243 | 1,107 |
| Feiticeiro | 0,870 | 0,634 | 0,830 | 1,009 |
| Bruxo | 1,882 | 1,664 | 1,156 | 1,000 |
| Mago | 1,433 | 1,010 | 1,046 | 1,162 |
<!-- balance-table:end -->

## Cura, controle e duração

A cura efetiva acumulada de cada participante é limitada a **75% dos seus PV iniciais**, arredondados para baixo, por duelo. Tentativas de cura que não recuperam PV não consomem esse orçamento. PV temporários continuam seguindo as capacidades do pacote e não são cura.

Fúria Implacável do bárbaro: no máximo uma tentativa por duelo, enquanto em fúria e a partir do nível apropriado. Exige salvaguarda de Constituição CD 10, recupera até 10% dos PV iniciais (arredondados para cima) e consome o mesmo orçamento de cura. Não há cadeia indefinida de retornos.

Esta versão exclui controle incapacitante deliberado, morte instantânea, banimento, criaturas auxiliares e Forma Selvagem. Não usa Hold Person, Hold Monster, Power Word Kill, Power Word Heal, Meteor Swarm ou Mage Armor. Os gatilhos de atordoamento/Quivering Palm do monge e remoção planar do bruxo são desativados. Medo e outras condições leves implementadas continuam possíveis: medo impede aproximação voluntária, mas permite atacar se já estiver ao alcance, com suas penalidades.

O catálogo de magias é fechado e separado das escolhas oficiais. Bardo recebe Thunderwave/Shatter; clérigo pode receber Fire Storm; druida, Cone of Cold/Sunburst; mago, Cone of Cold/Chain Lightning, nos níveis do pacote. Outras magias são as dos kits publicados, sem importar magias desconhecidas da ficha.

O duelo dura no máximo **50 rodadas**, ou um limite menor já configurado no torneio. Um empate não inventa um vencedor: a chave espera outra tentativa. Cada tentativa começa com o pacote restaurado. Os relatórios conservam as rolagens e os perfis usados.

## Participação, classificação e recompensas

Há classificação na própria chave, inclusive repescagem quando escolhida. Esses duelos **não** entram no ranking oficial da Arena e não concedem PO, XP, itens ou reputação. A entrada é gratuita. Essas condições pertencem ao novo torneio; não reconfiguram a economia global nem os torneios oficiais.

O dono do personagem confirma estratégia e aceite do pacote. Não se reaproveita autorização de pareamento da Arena Livre. Mudanças nas classes/níveis/identidade exigem atualização da inscrição; retirada de consentimento impede novos duelos. NPCs inscritos recebem cópias adaptadas; seus cadastros originais não são reescritos.

## Limites do equilíbrio e versionamento

O objetivo é permitir participação com regras comparáveis, preservando diferenças entre classes. Não existe garantia de 50% em todo confronto ou combinação multiclasse. A faixa 48%–52% orienta os ajustes, mas ainda não foi atingida em todas as classes/faixas. A revisão mais recente de PV levou o guerreiro puro 5–10 de **47,10% para 48,93%**, em comparação pareada com 9.504 duelos por versão. Não é medição de todas as builds nem de decisões humanas. Veja [a medição atual de PV](../verification/arena-regulation-fighter-hp-20261126.md) e [a etapa anterior de ajuste de dano](../verification/arena-regulation-tuning-20261126.md).

O perfil contém versão, identidade, coeficientes e hash da política. O servidor reconstrói o pacote e recusa alterações arbitrárias em atributos ou termos. Uma revisão de regras exige nova versão e novo aceite; não deve modificar silenciosamente perfis de torneios existentes. A reprodução histórica depende também de preservar a implementação do motor e seus módulos compartilhados da versão publicada.
