# Publicação do Regulamento Arena v1 — 26/11/2026

**Publicado e verificado em 26/11/2026 às 16h28min44s (America/Sao_Paulo; 19h28min44s UTC).** Autorização: “Pode subir as modificações”. Ativação terminou com código 0 e marcador REGULATION_PUBLISHED. Sem commit ou push Git.

## Escopo entregue

Regulamento NIMROD-ARENA-1, versão 1.0.0, motor arena-regulation-1.0.0, política 346462f6489ac2fec36aa1606b385ea4b0ca212f9154bf8d0d6c67e546a773e6. Abrange as 12 classes, níveis 1–20 e multiclasses, com atributos/equipamentos próprios, ajustes suaves de dano por faixa e +5% dos PV base apenas para guerreiro puro 5–10, arredondados para baixo. Nenhuma multiclasse recebe esse bônus. Participação exige aceite específico; a chave não concede moeda, XP, itens, reputação ou pontos no ranking oficial.

Na Arena, o mestre escolhe **Torneios → Edição → Regulamento Arena v1 · padronizado**. O jogador confere e aceita o pacote da Arena. Isso não equivale a aprovação nas regras oficiais.

A montagem R2 conserva **o motor oficial 2024 arena-3.0.0 e as aprovações existentes**. O núcleo local 3.1.0 permanece não publicado. O motor próprio fica isolado em backend/src/services/arena/regulationv1/, com suas dependências fechadas. Dispatch e validação encaminham perfis oficiais aos dois módulos originais preservados byte a byte. As alterações dos serviços acrescentam somente o fluxo do regulamento; escolhas oficiais e seus validadores permanecem preservados.

Somente a migration **046** foi aplicada. **045 não foi aplicada**; nenhuma migration anterior foi reaplicada. Assets novos em /arena-release-20261126/, com assets anteriores preservados. As fontes exatas publicadas estão nos espelhos backend-r2, frontend-r2 e payload-r2 do cache desta publicação; o workspace completo contém trabalho oficial pendente e não deve ser publicado integralmente.

## Backup, imagens e ativação

- Servidor: raui@192.168.0.160, /opt/nimrod, HEAD 37c25ee preservado.
- Backup privado: /home/raui/.local/state/nimrod/arena-regulation-20261126-UwLZo4; evidências finais no subdiretório r2. Dump validado com pg_restore --list; nenhuma restauração executada.
- Pacote release-r2.tgz: SHA-256 329435dbc20b3fcb4bec764e2b6c7d70edeaa02ac573250bdf8478ff7b49acd2.
- Backend: nimrod-backend:arena-regulation-r2-20261126-UwLZo4; sha256:4958ece43f4ccfd820ee3c245689aaa20e00c96401495d1c7524eaf9e395f416.
- Frontend: nimrod-frontend:arena-regulation-r2-20261126-UwLZo4; sha256:47b0622c3d17e22bb6c1819c2ecbd6fc7e026df7f25086c5a7092f4d0ecadf5d.
- Imagens anteriores preservadas sob as tags before-arena-regulation-20261126-UwLZo4 de cada serviço. Não reutilizar scripts ou filas de ativação para rollback; verificar primeiro compatibilidade e dados novos do regulamento.
- Às 19:23:52 UTC, guarda confirmou ausência de combates ativos e manteve lock de matchmaking durante a troca. Aplicação de 046 concluída às 19:25:16; backend saudável às 19:27:08; publicação concluída às 19:28:44 UTC.
- Somente backend e frontend foram recriados. Nginx recebeu validação e reload. Foundry manteve PID 2166145; IDs/restarts de DB, Redis, bridge, worker, nginx e túnel foram preservados.

## Evidências

Evidência consolidada: node_modules/.cache/arena-regulation-publication-20261126/final-verification.json. Os hashes individuais estão em fileHashes nesse arquivo. Estado de retomada: state.json no mesmo diretório. Não executar novamente filas antigas ou helpers com logs existentes.

- Release Linux Node 20.20.2: **103 testes em 14 arquivos passaram**, incluindo integração de regulamento, torneios, aprovação automática, sincronização v2, moeda, mídia e histórico. PostgreSQL temporário isolado; nenhum teste criou partidas, consentimentos, inscrições ou moeda em produção.
- Probes puros: 240 perfis (12 classes × 20 níveis), 858 exclusões de bônus em multiclasses, 520 replays 2014 e 66 replays 2024 exatos.
- Dez históricos reais reproduzidos exatamente em ambiente isolado sem rede/banco; três aprovações existentes mantiveram equivalência de elegibilidade e hash.
- 190 arquivos oficiais preservados; dois delegados originais byte a byte; 141 fontes instaladas conferidas pelo manifesto.
- **99 assets conferidos**; saúde HTTP aprovada, autenticação exigida e script inexistente retorna 404.
- Hashes e contagens de **17 tabelas protegidas** idênticos antes/depois. Incluem histórico, eventos, rankings, mídia, escolhas, consentimentos e recompensas. Onze registros de partidas e 23 de ledger estavam presentes no snapshot de ativação; isso difere da consulta inicial de dez históricos/21 recompensas e foi preservado como estado mais recente, sem reset.
- Economia confirmada: entrada **0 PO**, prêmio **0 PO**. Configuração de reputação oficial preservada. O regulamento próprio não dá recompensas oficiais.
- Nenhum documento, recurso, item, efeito ou moeda do Foundry alterado. Nenhum serviço alheio reiniciado.

## Consulta final das fichas

Consulta somente leitura de 62 personagens atuais: **47 elegíveis para adaptação**, 15 bloqueados. Motivos: oito sem classe/nível oficial válido; três aguardando projeção v2; quatro com classes, níveis ou edições inconsistentes. Onze multiclasses identificadas; três guerreiros puros na faixa de bônus. Os dois NPCs ativos de torneio são elegíveis para adaptação.

Essa consulta não aprova fichas nem cria aceites, partidas ou inscrições. Personagens bloqueados continuam exigindo dados oficiais válidos; o regulamento não inventa identidade ou níveis nem enfraquece os validadores oficiais. A captura antiga de 39 personagens é evidência histórica, não o retrato atual.

## Encerramento

Publicação concluída; nenhum trabalho obrigatório de ativação pendente. A conexão nova ssh-02 foi encerrada após as verificações; filas e backups ficam preservados para auditoria, sem reprodução. O pacote R1 e os scripts antigos não devem ser ativados. A implementação local original teve 426 testes/54 arquivos; a evidência da montagem efetivamente publicada é a suíte Linux de 103 testes descrita acima.

## Correção posterior de autenticação

Às 17h56 de 26/11, foi publicada uma camada que altera somente a autenticação, reduzindo as gravações de contas inalteradas durante consultas. Regras e dados desta publicação foram preservados. A imagem atual e os resultados estão no [registro da correção de 504](arena-504-auth-20261126.md). As imagens e evidências acima descrevem a ativação original das 16h28.

## Lote automático de teste posterior

Em 26/11 às 23h36 foi publicado o leitor estrito de cópias NPC do regulamento. Às 23h44 terminou o lote público autorizado: 49 cópias, 20 chaves e 38 duelos não ranqueados. O teste isolado também passou em 177 duelos; fichas e Foundry preservados. [Registro completo](arena-automated-tests-20261126.md). A imagem atual é registrada no estado deste lote, sem alteração da política de combate.
