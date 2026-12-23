# Regulamento da Arena — implementação e publicação de 26/11/2026

**Publicado e verificado às 16h28 (America/Sao_Paulo).** A montagem R2 isola o regulamento e mantém o motor oficial 3.0.0; somente migration 046 aplicada. O trabalho oficial 3.1.0 e a migration 045 continuam locais. [Registro final, imagens, backup e evidências](arena-regulation-publication-20261126.md). As seções abaixo documentam as etapas locais anteriores à publicação.

## Revisão mais recente: PV do guerreiro puro 5–10

A pedido do usuário, guerreiro com uma única classe e nível 5–10 recebe +5% dos PV base (arredondado para baixo). Qualquer multiclasse é excluída, inclusive com guerreiro dominante/inicial. A prévia e o relatório identificam base e bônus; os termos e o hash da política incluem a regra. Jogadores e NPCs seguem a mesma regra. O Foundry não é alterado. Nenhum coeficiente de dano mudou nesta etapa.

O primeiro teste de +10% foi descartado por levar a taxa pareada de 46,91% para 53,72%. O candidato final +5% foi fixado antes de outra amostra independente: **47,10% → 48,93%**, 9.504 duelos por versão, zero empates. **426 testes / 54 arquivos** passaram, incluindo 858 combinações de multiclasses sem bônus, replays históricos e persistência do bônus apenas no snapshot de torneio. Build/lint e interface real local desktop/mobile também passaram. [Regra e evidências](../verification/arena-regulation-fighter-hp-20261126.md).

Hash atual `346462f6489ac2fec36aa1606b385ea4b0ca212f9154bf8d0d6c67e546a773e6`; rascunho local 1.0.0, não publicado. Evidências e checkpoint desta revisão em `node_modules/.cache/arena-regulation-fighter-hp-20261126/`. O estado raiz da implementação aponta para esse checkpoint; os checkpoints anteriores estão preservados. Nenhum SSH, reinício ou alteração de produção foi executado.

## Revisão anterior: buffs e nerfs suaves

Atendendo ao novo pedido do usuário, 15 coeficientes receberam buff, 18 receberam nerf e 15 foram preservados. Os ajustes efetivos ficam abaixo de 6%, com proteção contra o salto de arredondamento do bruxo 17–20. Somente a tabela de dano mudou entre os arquivos executáveis. A versão continua um rascunho local 1.0.0, não publicado; hash atual `5dd79ab04b9043ff598aad194097ae994cb3455771f05bf63d74ab5fa60b5d29`.

Comparação pareada final: 21.120 duelos por tabela, faixa 35,89%–65,34% → 41,48%–56,63%, zero empates na tabela final. Ainda não são todas as combinações entre 48% e 52%. Os 424 testes / 54 arquivos passaram novamente após a tabela final, e a auditoria das 39 fichas manteve 34 válidas / 5 bloqueadas. [Critério, resultados e coeficientes](../verification/arena-regulation-tuning-20261126.md).

Evidências e checkpoint desta revisão em `node_modules/.cache/arena-regulation-tuning-20261126/`; o `state.json` da implementação original aponta para o checkpoint atual. Os checkpoints anteriores permanecem imutáveis. Nenhum documento Foundry, serviço público, economia ou histórico real foi alterado.

Os itens abaixo registram o escopo e as evidências da implementação inicial; o holdout e os hashes iniciais são históricos.

## Escopo autorizado

O usuário pediu adaptar/balancear as mecânicas como regras do torneio para que as classes pudessem participar. Escolheu explicitamente **“Padronizar por classe para equilibrar”**, preservando nome, classes e níveis oficiais, mostrando adaptações e sem alterar o Foundry. Isso autoriza um regulamento próprio e separado da admissão SRD estrita; não autoriza aprovar silenciosamente uma ficha oficial nem corrigir seus itens Plutonium.

O [trabalho SRD anterior](arena-all-classes-20261126.md), sua captura e seu checkpoint permanecem preservados. Este documento registra a nova solução local; não transforma a expansão SRD incompleta em cobertura oficial de todas as fichas.

## Entrega local

- Regras `NIMROD-ARENA-1`, perfil formato 4, motor `arena-regulation-1.0.0`, versão 1.0.0. Modo opcional em **Torneios → Edição → Regulamento Arena v1 · padronizado**. A Arena Livre mantém os modos oficiais.
- Kits das 12 classes 1–20 e multiclasses, com identidade oficial, atributos/equipamentos padronizados, regras de PV/CA/dano/cura, catálogo fechado e controle limitado. [Regulamento](../rules/ARENA-REGULATION-V1.md).
- Prévia e relatório mostram o pacote. Há aceite específico do dono, quote/versionamento, rechecagem da identidade antes de cada duelo e retirada de autorização. Nenhuma aprovação SRD é criada a partir do pacote adaptado.
- Chave própria sem ranking oficial ou recompensas. Os campos de economia são zerados somente no snapshot deste novo torneio; a configuração global é preservada. O combinado de produção continua entrada **0 PO** e prêmio **0 PO**.
- Migration **046** aditiva aceita apenas a nova regra e seus termos completos, com custos/recompensas zerados. **045** continua a dependência local da expansão anterior. Ambas foram executadas somente em schemas descartáveis, nunca no servidor.
- Hooks opcionais de cura, dano, política de classe e movimentação são usados exclusivamente por atores do regulamento. Replays históricos oficiais permanecem exatos. O limite de geração em lote de NPCs foi alinhado ao catálogo local existente de 38 modelos/760 níveis.

## Evidências observadas

- **424 testes em 54 arquivos**, nenhum ignorado, execução final consolidada em 26/11/2026. Incluem testes do regulamento, API real, PostgreSQL, worker, torneios de eliminação simples/dupla, consentimento, adulteração, moeda, recompensa, projeção collector → bridge → backend e aprovação oficial.
- Replays exatos de **520 casos históricos 2014** e **66 casos 2024**, sem regenerar goldens. A matriz do regulamento cobre 12 classes × 20 níveis e os 66 pares multiclasse 10/10.
- Build do frontend e lint dos quatro componentes alterados passaram; lint dos três módulos novos de regras e dos três scripts de verificação também passou.
- Interface real com API/worker locais: jogador cuja fonte é bloqueada no modo oficial visualiza/aceita o pacote adaptado; mestre completa torneio de quatro participantes com repescagem até o campeão. Relatórios desktop/mobile, sem overflow ou violações axe na amostra. O fluxo oficial anterior também passou novamente.
- Auditoria da captura de **30/10/2026 às 18:11:37.717Z**: **34 pacotes adaptados válidos / 5 bloqueados**. Não é consulta atual à produção. 204 simulações puras repetidas, fonte SHA-256 conferida antes/depois. Os oito multiclasses da captura estão entre os pacotes válidos. [Detalhamento](../verification/arena-regulation-39-offline-20261126.md).
- Holdout independente: 21.120 simulações, sem DB/rede, seeds distintas da calibração, taxas agregadas 38,26–61,65%, média 7,64 rodadas. [Metodologia e tabela](../verification/arena-regulation-20261126.md).

## Estado e limites operacionais

**Implementado e validado localmente, não publicado.** Não houve SSH, build remoto, migration de produção, reinício de serviço, commit ou push. Nenhum Actor, item, recurso, efeito, saldo, histórico, ranking ou consentimento real foi modificado.

O único banco usado foi `nimrod-arena-test`, `arena_test`, em `127.0.0.1:55439`, com schemas descartáveis. As partidas/currency fixtures são sintéticas e locais. Não há senha ou URL de banco nos relatórios.

Evidências privadas em `node_modules/.cache/arena-regulation-20261126/`: `state.json`, `final-tests.log`, `build.log`, `official-ui.log`, `character-audit.json`, `holdout-final-rules.json`, `ui/results.json` e capturas. Coeficientes definitivos em `backend/src/services/arena/regulation/balance-v1.json`. Calibrações anteriores nesse cache são rascunhos, não instruções para reaplicar ajustes. Não executar `--apply-draft` sobre uma versão publicada.

Uma futura publicação precisa preparar pacote completo e verificável, backup, guardas de versão/migrations e ambiente Linux, respeitando combates ativos e janela acordada. Não reutilizar filas SSH antigas nem scripts de ativação de outubro; não reexecutar migrations 036–044 existentes. Congelar o motor completo da versão e suas dependências antes de aceitar torneios reais. Este checkpoint local não é um instalador nem um comando de publicação. Autenticação indisponível deve ser informada, sem contornar login ou armazenar senha.
