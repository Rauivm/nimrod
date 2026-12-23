# Arena — ampliação das classes, desenvolvimento de 26/11/2026

## Retomada com Docker disponível — estado mais recente

O Docker Desktop voltou a responder. Foi iniciado apenas o contêiner descartável existente `nimrod-arena-test`, após conferir nome, banco `arena_test` e porta `127.0.0.1:55439`. Os serviços locais já existentes não foram reiniciados. Todas as migrations e partidas descritas nos testes abaixo ocorreram em schemas descartáveis desse banco; **nenhuma migration ou partida foi executada em produção**.

O núcleo local `arena-3.1.0` agora executa as 12 classes SRD 2024 nos níveis 1–20. Isso **não é cobertura integral de todas as características, subclasses, magias ou das 39 fichas oficiais**. Há pendências explícitas e não existe um pacote publicável desta expansão. O Foundry e os seus documentos continuam sem alterações, assim como o servidor público. Não houve SSH, commit ou push.

### Código acrescentado desde o checkpoint inicial

- Catálogo de 12 modelos NPC 2024: um por classe/subclasse SRD, total de 38 modelos junto aos 26 históricos. Os 11 novos usam standard array, ASIs e equipamento explícitos. Nenhum NPC foi criado em produção. A chave do Campeão existente foi conservada.
- Conjuração com catálogo independente de 57 magias, habilidade por origem, preparação máxima por classe, espaços ordinários/Pacto/Arcanum separados, componentes, reações e concentração. Não há fallback 2024 → 2014. Escolhas de origem, focos e opções de classe passaram a ser recebidas na rota e no formulário GM, apenas no Nimrod.
- Auras compartilhadas, Nature’s Sanctuary, criaturas auxiliares com PV, ações e iniciativa: coruja/Help, montaria celestial e espírito dracônico. As criaturas são estado interno do duelo, não Actors ou novos participantes do ranking. O resultado conserva os dois participantes oficiais. Há lacunas desses recursos listadas abaixo; seus itens de origem continuam bloqueados quando necessário.
- Forma Selvagem conserva PV corporais, concede PV temporários e usa armas naturais identificadas como `beast:*`, com ataque/dano do bloco revisado, inclusive em reações. Armas naturais não são tratadas como Ataque Desarmado para gatilhos de outras classes. Componentes custosos/consumidos continuam bloqueados em Beast Spells. Equipamento mesclado não é usado como consumível.
- `rules2024/context.js`, `combat.js` e `effects.js` isolam descritores dos hooks: um efeito de salvaguarda disparado por um acerto não herda o rótulo de ataque nem o alvo/acerto anterior. Os wrappers são exclusivos do motor novo; a cópia histórica não os importa.
- Correções semânticas cobertas: Holy Nimbus não atinge aliado; Turn Undead termina quando o clérigo fica incapacitado ou cai; Potent Spellcasting só concede PV temporários após causar dano; Overchannel exige espaço real, inclusive Pacto; Death Ward nega Power Word Kill; Blight não afeta mortos-vivos/construtos e maximiza contra plantas; Natural Recovery tem uso gratuito separado; Archdruid cria o círculo par solicitado; Quickened considera a ação bônus restante e impede outra magia de nível 1+ naquele turno; Horde Breaker não ataca aliados nem alvos já atacados.
- Identificadores PHB 2024 equivalentes aos IDs internos SRD agora são vinculados por classe/edição/livro, preservando `sourceSubclass`. A fonte continua intacta e os blueprints continuam obrigatórios. Ordens divina/primal e metamagias implementadas são reconhecidas sem aceitar escolhas desconhecidas. Terra, presa, defesa, afinidade e resistência de subclasse exigem confirmação explícita; não se criam defaults para uma escolha oficial ausente.
- Migration **045** local aditiva amplia a constraint de escolhas para `arena-3.0.0` e `arena-3.1.0`, preservando linhas antigas e recusando edição errada, versão inventada e valores JSON nulos. Não editar/reexecutar 036–044 em produção.
- O relatório passa a identificar criaturas auxiliares pelo nome e dono, além de descrever invocação, iniciativa, turno, Help, sopro e saída. Os controles novos receberam nomes acessíveis próprios.

### Evidência de validação

- A execução final consolidada com PostgreSQL descartável passou **408 testes / 52 arquivos**, após todas as correções de contexto, Quickened, Horde Breaker, identificação PHB e escolhas obrigatórias. Inclui aprovação automática, pipeline real collector/ponte/backend no ambiente sintético, worker, repescagem, economia, constraints e replays. Não houve falha nem teste ignorado nessa execução.
- Matriz sintética: 12 classes × 20 níveis, reprodução determinística e inputs imutáveis; 66 pares de classes no nível 1/1 e 66 no nível 10/10. Não equivale a testar todas as combinações possíveis de opções ou níveis.
- Matriz de modelos NPC: 12 classes × 20 níveis, execução real com os seus atributos/equipamentos e inputs imutáveis. Companheiros: 36 duelos adicionais com três estratégias e quatro sementes para cada tipo. Uma criatura pode morrer antes de ter turno; a política não força uma invocação depois da derrota.
- Replays de 2014: **520 fingerprints exatos**, sem regenerar referências. Replays da versão 3.0: **66 resultados/eventos exatos**, gerados a partir do pacote R2 original com hashes conferidos, não do motor novo. A referência está em `backend/tests/fixtures/arena-2024-v3-replays.json`; gerador em `backend/verification/arena-2024-legacy-baseline.mjs` recusa sobrescrita.
- Frontend: typecheck/build e lint dos três componentes alterados passaram. `verification/arena-class-choices.cjs` passou serialização de escolhas explícitas/IDs oficiais e acessibilidade desktop/celular, sem chamadas de API. Artefatos em `node_modules/.cache/arena-all-classes-20261126/ui/`.
- `frontend/verification/arena.cjs` passou fluxo real API/worker/banco descartável: inscrição, relatório persistido, consentimento, ranking, aprovação 2024 com seis simulações puras, revalidação somente de leitura, mídia e torneio de dupla eliminação até campeão. Acessibilidade sem violações nas telas auditadas desktop/celular. Evidências em `node_modules/.cache/arena-ui/`. Essa QA não certifica campos de classe em produção.

### Cobertura que ainda impede afirmar suporte integral

1. O conjunto de **65 blueprints de origem permanece estrito e inalterado**. A maioria das fichas reais tem estruturas ainda não revisadas. Não aceitar itens do corpus apenas por identificador, não gerar uma whitelist automática e não substituir o relatório histórico das 39 fichas por uma afirmação de aprovação atual. As opções de classe/origem/foco estão integradas, mas faltam blueprints revisados e testes positivos/negativos de fonte para as novas classes.
2. `PENDING_FEATURES_2024` bloqueia Wild Companion completo (sentidos/entrega de magias/outras formas), Faithful Steed completo (montado e variantes), Dragon Companion na adaptação oficial, Greater Divine Intervention/Wish, Blessed Warrior/Druidic Warrior, Abjure Foes, Fast Hands, Use Magic Device e Sculpt Spells. Não remover esses bloqueios com base apenas na matriz de execução.
3. Fora do catálogo de 57 magias, das cinco metamagias e das cinco invocações implementadas, permanece o bloqueio explícito. Faltam opções adicionais de Brutal Strike, Withdraw e outras decisões opcionais. As subclasses SRD são as únicas aceitas pelo driver; conteúdo de outros livros e combinações de edições exigem handlers próprios. A tabela de classes não aprova capacidades ausentes.
4. Componentes custosos ainda não têm vínculo de inventário/seleção GM no adaptador oficial. O campo finito de componentes existe nos perfis de regras; não preenchê-lo por nome, preço presumido ou moeda. Não editar a ficha para contornar esse bloqueio.
5. Reavaliar a política completa de multiclasse/Forma Selvagem, opções de magia/alvos e atributos/fórmulas de origem antes de qualquer expansão de aprovação. Os testes de execução não substituem essa revisão semântica.

O relatório individual desta revisão local está em [arena-all-classes-offline-20261126.md](../verification/arena-all-classes-offline-20261126.md). Ele usa a captura oficial de **30/10/2026 às 18:11:37.717 UTC**, sem nova consulta ao servidor: **3 aptas nos testes locais, 31 com mecânicas pendentes, 3 aguardando sincronização e 2 incompletas**. O documento enumera também cada estrutura de origem ainda não revisada, mesmo quando o nome já tem handler. Nenhuma nova ficha foi aprovada em produção.

As seções abaixo preservam o checkpoint histórico anterior à volta do Docker. Os itens desatualizados ali não substituem este bloco. O backup inicial `checkpoint/` não é um release. Um novo snapshot de desenvolvimento pode ser guardado com outro nome; nenhuma fila SSH antiga deve ser retomada.

## Situação ao reiniciar o PC

O usuário pediu: “Faça o motor para funcionar para todas as classes”. Durante a implementação informou que precisará reiniciar o PC porque o Docker não abre. O trabalho está salvo em disco, mas **está em desenvolvimento, não foi concluído nem publicado**. Não preparar uma publicação com o estado deste checkpoint.

Foundry continua sendo a fonte oficial, somente de leitura. Não escrever em Actors, itens, recursos, PV, efeitos ou moeda. Não houve conexão SSH, execução de fila antiga, migration, partida de produção, commit ou push nesta etapa. Preservar entrada/prêmio 0 PO / 0 PO e todos os dados existentes.

O estado de produção anterior está documentado no bloco final de `arena-compatibility-20261030.md`. Não executar novamente scripts de ativação, migrations 036–044 ou filas SSH daquela publicação. As filas antigas foram encerradas e arquivadas.

## Alterações locais feitas

- Cópia integral da pasta original `backend/src/services/arena/rules2024` em `rules2024v3`, antes de alterá-la. Essa cópia conserva o driver `arena-3.0.0`. `engineDispatcher.js` mantém despacho explícito para a versão antiga. A pasta atual passa a anunciar `arena-3.1.0`.
- Novos módulos na pasta atual: `classCatalog.js`, `classOptions.js`, `composeCapabilities.js`, `casting.js`, `spellCatalog.js`, `spellGrants.js`, `rest.js`, `classes/barbarian.js`, `classes/rogue.js`, `classes/divine.js`, `classes/arcane.js`, `classes/druid.js`.
- Ampliação do Monge existente e integração das 12 fábricas de classe em `capabilities.js`. Composição por operação, recursos separados, espaços ordinários e de Pacto separados, origem da magia por classe. Nova validação de opções, magias, fórmulas de CA e treinamento em `profile.js` / `equipment.js`.
- Catálogo independente com 54 magias 2024. Metadados oficiais de nível, lista de classes e componentes em `rules2024/data/spellMetadata.json`. Não há fallback para magias de 2014. Os números e efeitos ainda precisam de mais revisão/testes; metadados corretos não provam execução completa.
- `manifest.js` foi integrado ao catálogo novo, com bloqueios explícitos para capacidades ainda sem execução. **Isso não significa suporte completo de todas as características ou de todas as fichas.**
- Pontos opcionais adicionados ao núcleo compartilhado: reação do driver, beforeAttackAction, informações dos pacotes em before/afterDamage, composição de salvaguardas, imunidade de concentração a dano, supressão explícita de vantagem, restrição de ação/movimento, rerrolagem de salvaguarda, encerramento de condições por dano. Verificar que novos campos não alteram os replays antigos.
- Testes novos: `arena2024AllClassFixtures.js`, `arena2024AllClasses.test.js`, `arena2024Casting.test.js`.

## Evidências já obtidas

- Antes dos últimos ajustes, passaram os 14 testes da matriz nova: as 12 classes em níveis 1–20 e as 66 combinações de duas classes, com perfis sintéticos, determinismo e preservação dos inputs. Essa matriz testa execução; não comprova a implementação de cada característica de cada classe.
- Passaram os 7 testes novos de conjuração: metadados oficiais, Healing Word 2024/Life, habilidades e pagamentos multiclasse, Counterspell/CON/retenção do espaço, Divine Smite/ação bônus/desarmado/crítico, Hunter’s Mark/Force/concentração, rejeições de payloads.
- Uma execução anterior passou `arena2024Engine`, `arena2024Attacks` e os 520 fingerprints históricos de 2014. **Reexecutar após os últimos ajustes do núcleo**, que aconteceram depois dessa evidência.
- Os arquivos novos e últimas alterações posteriores a esses testes ainda não passaram por validação consolidada.
- Docker não estava disponível (pipe dockerDesktopLinuxEngine inexistente). Foi executado `docker desktop start --detach`, que retornou “Starting Docker Desktop”. Nenhum comando de criação, start ou alteração de contêiner de teste foi executado depois disso. O usuário informou que o Docker não abre e reiniciará o PC. Não insistir em inicializações enquanto ele reinicia.

## Fontes consultadas

SRD oficial: https://www.dndbeyond.com/srd e https://media.dndbeyond.com/compendium-images/srd/5.2/SRD_CC_v5.2.1.pdf. Atribuição já existente em `docs/rules/SRD-5.2.1-ATTRIBUTION.md` deve ser mantida.

Cache local privado: `node_modules/.cache/arena-all-classes-20261126/`. Contém PDF oficial, texto extraído das classes, metadados de magias e blocos de animais. Python `pypdf` foi instalado para extração textual; não houve mudança de dependências do projeto. A extração não foi uma edição de PDF nem dependeu de layout visual.

## Trabalho necessário para concluir

1. Fazer revisão crítica das implementações novas; não tomar a matriz de execução como prova de cobertura integral. Completar as características e opções que faltam, com testes independentes das regras. `PENDING_FEATURES_2024` lista familiar, Summon Dragon, Find Steed, Nature’s Sanctuary e Greater Divine Intervention/Wish, mas não é garantia de que sejam as únicas lacunas.
2. Pontos concretos a revisar/corrigir: Holy Nimbus/cobertura; duração e encerramento de Turn Undead quando o clérigo fica incapacitado; restrições de movimento quando incapacitado (a checagem ao final de moveActor ainda usa o caminho antigo); Fleet Step/Perfect Focus; opção Withdraw do Ladino; todas as opções de Brutal Strike; metamagias ainda não listadas e interações de Arcane Apotheosis; invocações (Repelling Blast atualmente só emite evento de disponibilidade, Armor of Shadows ainda sem conjuração gratuita); Hurl Through Hell/recuperação com Pacto; contagem máxima/preparação de magias e escolhas obrigatórias; emissão de vitalidade de Potent Spellcasting só quando causa dano; Overchannel com espaços de Pacto e damage roll correto; Wild Shape/proficiências/armas naturais/Extra Attack; restauração de recursos e recuperação de espaços. Conferir uso de variáveis/imports, payloads fechados e imutabilidade em erros.
3. Não apresentar as subclasses do catálogo como totalmente implementadas enquanto houver qualquer característica necessária pendente. O manifest novo precisa refletir exatamente a cobertura real; capacidade conhecida por nome não concede suporte.
4. **Adaptação de fichas reais ainda não integrada à ampliação**: `characterAdapter.js` atual ainda produz `spells:[]` e não lê as opções/focos novos. A rota `choices2024` e o formulário GM ainda aceitam somente armas/maestrias. Implementar origem inequívoca de magia e escolhas/focos, sem inventar preparação, pactos ou maestrias. Preservar a fonte; guardar escolhas somente no Nimrod.
5. `sourceValidation.js` e os 65 blueprints originais continuam estritos e não foram ampliados. Não gerar/aceitar automaticamente todos os itens do corpus. Revisar cada estrutura antes de adicioná-la. Foi observado um problema real: tabelas sincronizadas de Rages de Bárbaro colocam 6 usos no nível 16, enquanto o SRD concede no 17. Não certificar nem corrigir a ficha silenciosamente. Monge tem escala de Focus no nível 1, mas o recurso só é concedido no 2; respeitar o nível ativo. A inspeção de classes teve output truncado; não considerar todos os documentos revisados.
6. Ainda não foram acrescentados modelos NPC para as outras 11 classes 2024. O único template 2024 publicado/local continua o Campeão. Se acrescentar templates, conservar os 26 modelos antigos e suas chaves e não criar NPCs/partidas em produção para teste.
7. Atualizar testes de integrações que fixam `arena-3.0.0` para a nova versão, mantendo testes explícitos da reprodução antiga. Arquivos com strings antigas: `arena2024ApprovalIntegration.test.js`, `arenaTournamentIntegration.test.js`; em `arena2024SourceAdapter.test.js` há um replay explícito antigo que pode ser mantido como teste de compatibilidade. Criar baseline da versão 3.0 a partir do pacote original R2, não a partir do código novo; comparação de regras antigas deve ser exata.
8. Rodar testes unitários de semântica por classe, matriz, todos os replays antigos, suite completa com PostgreSQL descartável, transporte/collector se afetados, lint e build/QA se houver UI nova. Docker precisa voltar após o reboot. Não usar banco de produção. Não imprimir/gravar credenciais do contêiner de teste.
9. Documentar cobertura e limitações honestamente; reavaliar o corpus somente de leitura, sem sobrescrever o relatório histórico de produção como se fosse auditoria atual. Não afirmar que as 39 fichas estão aprovadas.
10. Publicar apenas pacote completo/testado, respeitando janela de manutenção, backup, guardas de versão e ausência de combates. Nenhuma publicação está preparada neste checkpoint e nenhuma autorização de acesso deve ser contornada. Autenticação futura precisa de conexão/fila novas.

## Localizações e retomada

Workspace: `C:/Foundry/nimrod`. O Git contém muitas mudanças antigas do usuário e arquivos não rastreados; não fazer reset, commit ou push. Não remover a cópia de compatibilidade `rules2024v3` sem providenciar outra reprodução fiel do engine antigo.

Estado de retomada: `node_modules/.cache/arena-all-classes-20261126/state.json`. Snapshot local de código próprio, se concluído: `checkpoint/` no mesmo cache, com hashes; é backup de desenvolvimento, **não pacote publicável**.
