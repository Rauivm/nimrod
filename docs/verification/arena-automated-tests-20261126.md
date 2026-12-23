# Testes automáticos da Arena — 26/11/2026

**Concluídos em 26/11/2026, 23:44:30 (America/Sao_Paulo).** Foram usadas as identidades sincronizadas de **49 fichas aptas**, com as regras padronizadas NIMROD-ARENA-1. Outras **15 fichas ficaram bloqueadas** pelos validadores. O usuário solicitou teste isolado e chaves públicas, autorizando entrada gratuita.

| Etapa | Fichas representadas | Chaves | Duelos | Resultado |
|---|---:|---:|---:|---|
| Motor local com cópias | 49 | 20 | 38 | Passou; sem empates |
| API, PostgreSQL e worker isolados | 49 | 28 | 177 | Passou; inscrição de cópias de personagens e chaves de NPCs, simples e dupla |
| Arena pública, somente NPCs de teste | 49 | 20 | 38 | Todos concluídos, sem erros e sem ranking oficial |

Há **12 multiclasses** e **3 guerreiros puros na faixa do bônus de PV** entre as fichas testadas. As cópias preservaram classes, níveis, classe inicial e edições; atributos, equipamento e capacidades seguem o pacote padronizado já publicado. Nenhuma alteração de balanceamento foi feita nesta etapa.

## Ver na Arena

Abra [Arena → Torneios](https://nimrod.raui.uk/arena/), procure **TESTE AUTO** e use **Ver relatório** com a conta de mestre. As chaves continuam disponíveis para consulta. Foram criados 49 NPCs representando as fichas e nove adversários padrão para completar as chaves. **Os 58 NPCs estão inativos após o teste** e não participam da Arena Livre.

Não houve inscrição real dos jogadores nem criação de aceite em nome deles. Os aceites usados na execução de API isolada pertencem exclusivamente às contas sintéticas do banco temporário; na Arena pública, as inscrições são de NPCs, autorizadas pelo mestre.

## Cobertura pública por nível

| Nível | Cópias de fichas | Chaves | Duelos |
|---:|---:|---:|---:|
| 1 | 1 | 1 | 1 |
| 2 | 2 | 1 | 1 |
| 3 | 5 | 2 | 4 |
| 4 | 11 | 3 | 9 |
| 5 | 5 | 2 | 4 |
| 6 | 9 | 3 | 7 |
| 7 | 1 | 1 | 1 |
| 8 | 4 | 1 | 3 |
| 10 | 2 | 1 | 1 |
| 11 | 2 | 1 | 1 |
| 13 | 2 | 1 | 1 |
| 14 | 1 | 1 | 1 |
| 15 | 1 | 1 | 1 |
| 16 | 3 | 1 | 3 |

## Fichas que participaram por cópia

| Ficha oficial | Classes e níveis | Resultado do teste |
|---|---|---|
| "Grilo" | Bardo 4 (2024) | Cópia participou; sem erro |
| "Grilo" (Copy) | Bardo 4 (2024) | Cópia participou; sem erro |
| Ablon the red | Ladino 11 (2024) / Feiticeiro 5 (2024) | Cópia participou; sem erro |
| Aizan Persival | Guerreiro 4 (2024) / Ladino 4 (2024) | Cópia participou; sem erro |
| Aizan Persival (Copy) | Guerreiro 4 (2024) / Ladino 4 (2024) | Cópia participou; sem erro |
| Alistar Vance | Bruxo 1 (2024) | Cópia participou; sem erro |
| Apfel Morninggraw | Mago 5 (2024) | Cópia participou; sem erro |
| Arthur Dent | Guerreiro 2 (2014) | Cópia participou; sem erro |
| Ben Wolfgar | Bárbaro 2 (2024) / Guerreiro 8 (2024) | Cópia participou; sem erro |
| Bjorn Frostvarg | Mago 4 (2024) | Cópia participou; sem erro |
| Bloom Ali Maylive | Bruxo 4 (2024) | Cópia participou; sem erro |
| Bram Bloomberg | Guerreiro 3 (2024) | Cópia participou; sem erro |
| Cedric Frostmind | Patrulheiro 5 (2024) | Cópia participou; sem erro |
| Daiana | Paladino 3 (2024) | Cópia participou; sem erro |
| Deimos | Clérigo 6 (2024) | Cópia participou; sem erro |
| eddy | Monge 2 (2024) | Cópia participou; sem erro |
| Einar 16 | Bárbaro 3 (2024) / Guerreiro 13 (2024) | Cópia participou; sem erro |
| Einar Galhund (Spirit Guardian) | Bárbaro 3 (2024) / Guerreiro 10 (2024) | Cópia participou; sem erro |
| Eloise | Clérigo 8 (2024) | Cópia participou; sem erro |
| Gulliver Edrick Harrow | Bruxo 5 (2024) | Cópia participou; sem erro |
| Indecente | Bruxo 4 (2024) | Cópia participou; sem erro |
| Inuk, Presas do Inverno | Bárbaro 3 (2024) / Ladino 4 (2024) | Cópia participou; sem erro |
| Javert Lumière | Mago 4 (2024) | Cópia participou; sem erro |
| Joana Cruz dos Anjos | Feiticeiro 4 (2024) | Cópia participou; sem erro |
| Kael Moonshine | Guerreiro 10 (2024) | Cópia participou; sem erro |
| Kammir | Druida 4 (2024) | Cópia participou; sem erro |
| Kitsune (Yuki) | Monge 3 (2024) / Patrulheiro 1 (2024) | Cópia participou; sem erro |
| Kong | Guerreiro 3 (2024) | Cópia participou; sem erro |
| Kurogane  Masanori | Guerreiro 8 (2024) | Cópia participou; sem erro |
| Kytara | Bárbaro 6 (2024) | Cópia participou; sem erro |
| Light | Clérigo 5 (2024) | Cópia participou; sem erro |
| Midas, o Dragão | Feiticeiro 13 (2024) | Cópia participou; sem erro |
| Nyra Morn | Mago 3 (2024) | Cópia participou; sem erro |
| Pacificador | Clérigo 6 (2024) | Cópia participou; sem erro |
| Player Character (10) | Druida 4 (2024) | Cópia participou; sem erro |
| Rhovak Presas do Inverno | Bárbaro 6 (2024) / Guerreiro 10 (2024) | Cópia participou; sem erro |
| Ricardo Minos | Mago 6 (2024) | Cópia participou; sem erro |
| Sansão | Druida 6 (2024) | Cópia participou; sem erro |
| Sansão | Druida 6 (2024) | Cópia participou; sem erro |
| Selene Kafka | Clérigo 14 (2024) | Cópia participou; sem erro |
| Sindorak Stormdiver | Druida 4 (2024) | Cópia participou; sem erro |
| Sir Zé | Guerreiro 6 (2024) | Cópia participou; sem erro |
| Thorkkir Trovamarte | Clérigo 6 (2024) | Cópia participou; sem erro |
| Tom Potter | Guerreiro 1 (2024) / Ladino 14 (2024) | Cópia participou; sem erro |
| Ulisses Agrippa | Guerreiro 3 (2024) | Cópia participou; sem erro |
| Valerian Vhalor | Paladino 5 (2024) | Cópia participou; sem erro |
| velegar | Patrulheiro 5 (2024) / Bruxo 1 (2024) | Cópia participou; sem erro |
| Veronica | Bruxo 11 (2024) | Cópia participou; sem erro |
| Zukroi De Dispater | Bárbaro 3 (2024) / Bruxo 8 (2024) | Cópia participou; sem erro |

## Fichas excluídas sem alteração

| Ficha | Diagnóstico |
|---|---|
| Guliver | Classe e nível oficiais válidos são necessários ao regulamento. |
| Mini Uanderson | Classes, níveis ou edições oficiais inconsistentes. |
| Nikandros Agripa | Aguardando projeção oficial v2 para identificar classes e níveis. |
| Nyra | Aguardando projeção oficial v2 para identificar classes e níveis. |
| Player Character (11) | Classe e nível oficiais válidos são necessários ao regulamento. |
| Player Character (3) (Copy) | Classe e nível oficiais válidos são necessários ao regulamento. |
| Player Character (5) | Classe e nível oficiais válidos são necessários ao regulamento. |
| Player Character (6) | Classe e nível oficiais válidos são necessários ao regulamento. |
| Player Character (6) | Classe e nível oficiais válidos são necessários ao regulamento. |
| Player Character (7) | Classe e nível oficiais válidos são necessários ao regulamento. |
| Player Character (8) | Classe e nível oficiais válidos são necessários ao regulamento. |
| Sairon Namaris | Classes, níveis ou edições oficiais inconsistentes. |
| V | Classes, níveis ou edições oficiais inconsistentes. |
| Veronica | Aguardando projeção oficial v2 para identificar classes e níveis. |
| Viviane Le Fay | Classes, níveis ou edições oficiais inconsistentes. |

Essas exclusões não foram contornadas. Participar do regulamento adaptado não equivale a aprovar uma ficha nas regras oficiais.

## Conferência final

- Entrada e prêmio globais: **0 PO / 0 PO**, preservados. Os testes não criaram operações econômicas, XP, itens ou reputação.
- Zero participantes ligados a personagens reais nos 38 duelos públicos; todos os duelos são não ranqueados e usam arena-regulation-1.0.0.
- Zero registros de recompensa ou operações de moeda ligados aos duelos do lote.
- Fichas, itens, recursos, moeda e efeitos do Foundry não foram modificados. Seus serviços e os demais serviços existentes mantiveram identidade e reinícios.
- Saúde respondeu HTTP 200 no backend e nos dois proxies. Leitura final em 26/11/2026, 23:46:28.
- Os testes isolados exportaram 177 relatórios e 21551 eventos antes de remover os contêineres temporários.

Os duelos verificam execução e integração; esta amostra não é uma medição estatística de equilíbrio entre classes nem substitui a experiência de jogadores na interface.

[Registro operacional e artefatos](../operations/arena-automated-tests-20261126.md).
