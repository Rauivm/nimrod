# PV do guerreiro puro 5–10 — 26/11/2026

Revisão do rascunho local do Regulamento Arena v1, ainda **não publicado**. O usuário sugeriu aumentar os PV do guerreiro nesta faixa e excluir multiclasses. Nenhuma ficha ou recurso do Foundry foi alterado.

## Regra final

Somente personagens com **uma única classe, guerreiro**, e nível total de **5 a 10**, recebem **+5% dos PV base**, arredondados para baixo. Vale igualmente para jogadores e NPCs adaptados do torneio. Nenhuma multiclasse recebe o bônus, mesmo que guerreiro seja a classe inicial, dominante ou tenha cinco ou mais níveis.

| Nível de guerreiro puro | PV base | Bônus | PV iniciais na Arena |
|---|---:|---:|---:|
| 5 | 58 | +2 | 60 |
| 6 | 66 | +3 | 69 |
| 7 | 74 | +3 | 77 |
| 8 | 82 | +4 | 86 |
| 9 | 90 | +4 | 94 |
| 10 | 98 | +4 | 102 |

Guerreiro 4 continua com 50 PV; guerreiro 11, com 106 PV. Ao passar de 10 para 11, os PV continuam aumentando mesmo com o término do bônus. Um guerreiro 5 / mago 1 permanece com os 66 PV comuns do nível total 6.

A fórmula comum de PV é preservada como `baseMaxHp`. O bônus aparece separadamente como `hpBonus`; o motor inicia o combate com a soma em `maxHp`. A prévia e o relatório mostram o bônus e sua exclusão de multiclasses. O orçamento de cura continua em 75% dos PV iniciais finais, com arredondamento para baixo, conforme a regra já existente; não houve mudança nas fórmulas de cura individuais, dano, CA ou capacidades de classe.

## Escolha do valor e amostra independente

Foi testado primeiro +10% de PV: numa comparação pareada, o guerreiro passou de 46,91% para 53,72%. Esse valor foi descartado em favor de +5%, para manter a intervenção pequena e mais próxima da margem 48%–52% usada na revisão anterior.

A escolha de +5% foi registrada antes da amostra final. A comparação final usa outro conjunto de sementes, `fighter-hp-final-20261126`: 66 pares das 12 classes, todos os níveis 5–10, 12 sementes por par e posições espelhadas, com as mesmas estratégias e sementes em ambas as versões. São **9.504 duelos por versão / 19.008 na comparação final**, puramente em memória, sem banco, rede ou partidas persistidas. O motor de referência vem do checkpoint imutável anterior; nenhum script de publicação ou SSH antigo foi executado.

<!-- hp-results:start -->
**Guerreiro puro 5–10: 47,10% → 48,93%**, aumento de 1,83 pontos percentuais. Na amostra final não houve empates; a média de duração foi de 6,09 → 6,11 rodadas. A tabela não foi alterada após examinar estes resultados.

| Classe / faixa 5–10 | Antes | Depois |
|---|---:|---:|
| Bárbaro | 44,26% | 44,07% |
| Bardo | 52,27% | 52,59% |
| Clérigo | 48,42% | 48,30% |
| Druida | 56,06% | 55,74% |
| Guerreiro | 47,10% | 48,93% |
| Monge | 48,36% | 47,66% |
| Paladino | 46,78% | 46,53% |
| Patrulheiro | 53,72% | 53,54% |
| Ladino | 57,45% | 57,26% |
| Feiticeiro | 46,53% | 46,40% |
| Bruxo | 50,69% | 50,76% |
| Mago | 48,36% | 48,23% |

Os resultados das outras classes podem mudar porque enfrentam o guerreiro com mais PV; seus próprios perfis não recebem o bônus. As sementes desta comparação diferem das amostras anteriores, portanto as taxas de referência não devem ser confundidas com os 44,41% apresentados na revisão anterior.
<!-- hp-results:end -->

O resultado é agregado para a classe/faixa e não garante 50% em cada nível ou confronto. As outras faixas não foram medidas novamente nesta revisão; os testes verificam que o bônus não se aplica fora dos níveis 5–10. A [revisão dos coeficientes de dano](arena-regulation-tuning-20261126.md) permanece registrada separadamente. Nenhum coeficiente de dano mudou aqui.

## Validação

- **426 testes / 54 arquivos**, sem falhas ou testes ignorados. Inclui início efetivo do combate com os PV corretos, cura limitada, limites 4/5/10/11 e os seis valores da tabela acima.
- **858 combinações de multiclasses** com guerreiro, nível total 5–10, todas as divisões possíveis com as outras 11 classes e ambas as classes iniciais: bônus sempre zero. Perfis forjados com PV extras são recusados pelo validador.
- Torneios reais em PostgreSQL descartável e worker local confirmam o bônus no snapshot do NPC guerreiro 6 (69 PV), sem reescrever seu cadastro original nem alterar moeda/ranking oficial.
- Interface com API local real: guerreiro puro 6 mostra 69 PV e bônus de +3; guerreiro 5 / mago 1 mostra 66 PV, sem bônus. Trocar o personagem desmarca o consentimento. Conferência desktop 1440×1100 e celular 390×844, sem overflow ou violações axe A/AA na amostra. As fontes sintéticas foram conferidas antes/depois.
- Build do frontend, lint do componente alterado e dos módulos de regras/script novo passaram. Os 520 replays históricos 2014 e 66 replays 2024 continuam exatos.
- A captura antiga das 39 fichas foi auditada novamente: 34 pacotes válidos, cinco bloqueados; 204 execuções puras e fonte inalterada. Não é uma consulta atual à produção.

Evidências em `node_modules/.cache/arena-regulation-fighter-hp-20261126/`: planos do primeiro teste e da regra final, resultados pareados, logs de testes/build, auditoria, `ui/results.json` e capturas. O checkpoint anterior está preservado. Não houve SSH, publicação, migration de produção, reinício, commit, push ou alteração em documentos Foundry.

<!-- hp-hashes:start -->
Política atual: `346462f6489ac2fec36aa1606b385ea4b0ca212f9154bf8d0d6c67e546a773e6`. Política anterior preservada: `5dd79ab04b9043ff598aad194097ae994cb3455771f05bf63d74ab5fa60b5d29`. Mesma versão de rascunho 1.0.0, ainda nunca publicada.

| Evidência no cache desta revisão | SHA-256 |
|---|---|
| plan.json | `3f4b98a8ad8a7f5657b2a3b01e5632b3b24e369bb5044f5eff1ca389d917fd8e` |
| final-plan.json | `7740e94f08d5c0a9b07bd0ff2dd091eae736dcbb94d2cabed91714823377c67d` |
| final-before.json | `eff628659f792da3f96eba80cb9125deb122e312ce954a3361988c6198c68dcc` |
| final.json | `3d09789287f5278d241e8b84970378f18d5916478c79da5714482022e68c0125` |
| final-tests.log | `7741cb31e659d10d394e8149b68720150aa0c510b4a52fddc4347b2b52df3d19` |
| build.log | `d743d5e67f2ca84ff677937738934acbb62438f4996c4e71a992f0d94d1644ed` |
| ui/results.json | `bb30b4df4e0a2bc97ec826350b525cc8ae86115b404ddbd536ca12d31e17fb3f` |
| character-audit-final.json | `e914fc7acd72c7c76f56ba4b61eaa692f2aec447e5d77f427f148531f36ffa91` |

<!-- hp-hashes:end -->
