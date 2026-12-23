# Inventário da expansão da Arena — 29/10/2026

Esta é a relação dos arquivos centrais da expansão e dos testes relacionados, agrupados para revisão. O checkout já tinha alterações e arquivos não rastreados de entregas anteriores. **Não representa uma lista para `git add` nem atribui todas as diferenças existentes a este pedido.** Não houve staging, commit ou push Git. A publicação foi autorizada e executada posteriormente; consulte o [registro da publicação](arena-publication-20261029.md).

O motor legado (`engine.js`, `turnResolver.js`, `dice.js`, `strategy.js`, `catalog.js`) e o serviço de moeda são dependências anteriores preservadas; seus testes aparecem abaixo como regressão. Os arquivos do painel 4.1.1 já foram entregues anteriormente; o collector e a versão 4.2.0 listados aqui são a parte adicional desta expansão.

Incrementos de publicação: `frontend/nginx.conf` (404 para assets ausentes e limite específico do upload), `docs/arena-tutorial.md` e suas cópias públicas HTML/Markdown, além deste registro e `arena-publication-20261029.md`. A compatibilidade dos caminhos reais `tokenizer/*.webp?timestamp` foi acrescentada em `mediaService.js` e coberta por `arenaMedia.test.js`.

## Motor e adapter novos

- `backend/src/services/arena/v2/actions.js`
- `backend/src/services/arena/v2/capabilities.js`
- `backend/src/services/arena/v2/castingValidation.js`
- `backend/src/services/arena/v2/characterAdapter.js`
- `backend/src/services/arena/v2/classChoices.js`
- `backend/src/services/arena/v2/classes/barbarian.js`
- `backend/src/services/arena/v2/classes/bard.js`
- `backend/src/services/arena/v2/classes/cleric.js`
- `backend/src/services/arena/v2/classes/druid.js`
- `backend/src/services/arena/v2/classes/monk.js`
- `backend/src/services/arena/v2/classes/paladin.js`
- `backend/src/services/arena/v2/classes/ranger.js`
- `backend/src/services/arena/v2/classes/rogue.js`
- `backend/src/services/arena/v2/classes/sorcerer.js`
- `backend/src/services/arena/v2/classes/warlock.js`
- `backend/src/services/arena/v2/classes/wizard.js`
- `backend/src/services/arena/v2/combat.js`
- `backend/src/services/arena/v2/effects.js`
- `backend/src/services/arena/v2/engine.js`
- `backend/src/services/arena/v2/expandedSpells.js`
- `backend/src/services/arena/v2/geometry.js`
- `backend/src/services/arena/v2/hands.js`
- `backend/src/services/arena/v2/invocations.js`
- `backend/src/services/arena/v2/metamagic.js`
- `backend/src/services/arena/v2/rules.js`
- `backend/src/services/arena/v2/spellAdapter.js`
- `backend/src/services/arena/v2/spellAi.js`
- `backend/src/services/arena/v2/spellCatalog.js`
- `backend/src/services/arena/v2/spellProgression.js`
- `backend/src/services/arena/v2/spellState.js`
- `backend/src/services/arena/v2/spells.js`
- `backend/src/services/arena/v2/visibility.js`
- `backend/src/services/arena/v2/wildShapes.js`

## Dados revisados e atribuições

- `backend/src/services/arena/v2/data/FOUNDRY-DND5E-LICENSE.txt`
- `backend/src/services/arena/v2/data/SRD-5.1-ATTRIBUTION.md`
- `backend/src/services/arena/v2/data/srdBeasts.json`
- `backend/src/services/arena/v2/data/srdSpells.json`
- `docs/rules/FOUNDRY-DND5E-LICENSE.txt`
- `docs/rules/SRD-5.1-ATTRIBUTION.md`
- `scripts/arena/import-srd-beasts.cjs`
- `scripts/arena/import-srd-data.cjs`
- `scripts/arena/import-srd-features.cjs`

## Integração da Arena existente

- `backend/src/index.js`
- `backend/src/jobs/arenaWorker.js`
- `backend/src/routes/arena.js`
- `backend/src/services/arena/arenaService.js`
- `backend/src/services/arena/characterAdapter.js`
- `backend/src/services/arena/engineDispatcher.js`
- `backend/src/services/arena/matchmakingService.js`
- `backend/src/services/arena/profileValidation.js`
- `backend/src/services/arena/rankingService.js`
- `backend/src/services/arena/simulationThread.js`

## NPCs e mídia

- `.env.example`
- `backend/.dockerignore`
- `backend/migrations/038_arena_media.sql`
- `backend/migrations/039_arena_npc_templates.sql`
- `backend/migrations/040_arena_match_levels.sql`
- `backend/package-lock.json`
- `backend/package.json`
- `backend/src/lib/arenaMediaPolicy.js`
- `backend/src/services/arena/mediaService.js`
- `backend/src/services/arena/npcCasting.js`
- `backend/src/services/arena/npcTemplates.js`

## Interface

- `frontend/public/arena/gladiator-v1.svg`
- `frontend/src/modules/arena/ArenaAdmin.jsx`
- `frontend/src/modules/arena/ArenaAvatar.jsx`
- `frontend/src/modules/arena/ClassChoices.jsx`
- `frontend/src/modules/arena/CombatReport.jsx`
- `frontend/src/modules/arena/DruidChoices.jsx`
- `frontend/src/modules/arena/NpcGenerator.jsx`
- `frontend/src/modules/arena/TokenEditor.jsx`
- `frontend/src/modules/arena/WarlockChoices.jsx`
- `frontend/src/modules/arena/WizardChoices.jsx`
- `frontend/src/modules/arena/WizardSpellEditor.jsx`
- `frontend/src/pages/ArenaPage.jsx`
- `frontend/src/pages/ArenaRankingPage.jsx`
- `frontend/src/styles/arena.css`

## Foundry

- `foundry-module/nimrod-sync/collector.js`
- `foundry-module/nimrod-sync/module.json`

## Verificação

- `backend/tests/arenaAdapter.test.js`
- `backend/tests/arenaBarbarian.test.js`
- `backend/tests/arenaBard.test.js`
- `backend/tests/arenaCleric.test.js`
- `backend/tests/arenaCurrency.test.js`
- `backend/tests/arenaCurrencyIdentity.test.js`
- `backend/tests/arenaDruid.test.js`
- `backend/tests/arenaEngine.test.js`
- `backend/tests/arenaGeometry.test.js`
- `backend/tests/arenaIntegration.test.js`
- `backend/tests/arenaMedia.test.js`
- `backend/tests/arenaMediaIntegration.test.js`
- `backend/tests/arenaMonk.test.js`
- `backend/tests/arenaNativeAdapter.test.js`
- `backend/tests/arenaNpcTemplates.test.js`
- `backend/tests/arenaPaladin.test.js`
- `backend/tests/arenaRanger.test.js`
- `backend/tests/arenaRogue.test.js`
- `backend/tests/arenaSlow.test.js`
- `backend/tests/arenaSorcerer.test.js`
- `backend/tests/arenaSpellCasting.test.js`
- `backend/tests/arenaSpellInfrastructure.test.js`
- `backend/tests/arenaV2.test.js`
- `backend/tests/arenaV2Adapter.test.js`
- `backend/tests/arenaV2Fixtures.js`
- `backend/tests/arenaWarlock.test.js`
- `backend/tests/arenaWizard.test.js`
- `backend/tests/fixtures/arenaNativeFeatures.json`
- `backend/tests/foundryCollector.test.js`
- `backend/verification/arena-server.mjs`
- `backend/verification/arena-v2-matrix.mjs`
- `backend/vitest.arena.config.js`
- `docs/verification/arena-v2-matrix-20261029.json`
- `frontend/verification/arena.cjs`

O comportamento, a cobertura e os limites estão em [relatório da expansão](arena-expansion-20261029.md). Artefatos de execução e capturas temporários ficam no cache ignorado; não devem ser distribuídos nem incluídos em commit.
