# Arena automática — diagnóstico e contrato do MVP

## 1. Diagnóstico (antes da implementação)

- Frontend React 18/Vite, React Router, `lib/api.js`, AuthContext e componentes `ui.jsx`. Reutilizar Layout e os estados de carregamento/erro.
- Backend Fastify 4, PostgreSQL (`pg`), `transaction` com conexão única, autenticação Cloudflare e guards `requireGM` para GM/GM_PRINCIPAL. Vínculo canônico: `player_characters.user_id`; identidade Foundry: `foundry_actor_id`.
- Migrations SQL incrementais em backend/migrations; Vitest no backend, node:test e Playwright no frontend. O script `migrate` aponta atualmente para um arquivo inexistente; será corrigido com um entrypoint que usa o runner existente.
- `player_characters` já armazena nível, classe textual, atributos JSON, XP, gold local, resources/custom_data. Não há ranking competitivo implementado. O enum genérico ARENA e o resolver demonstrativo de atividades não implementam combate e não podem decidir o vencedor.
- Sync via nimrod-sync → bridge/Redis → POST /foundry/push-actors autenticado por chave, além de leitura JSONL opcional. Atualmente descarta itens, PV, efeitos e versões. A projeção de combate será aditiva, sem substituir os campos legados.
- O collector declara dnd5e v4; module.json permite dnd5e >=3 e Foundry 13–14. Nenhum manifesto do mundo instalado está neste repositório: não é possível afirmar a versão efetivamente em produção. v4 pode conter fichas 2014 e 2024. A Arena exigirá revisão explícita do GM de uma projeção 2014 e invalidará essa aprovação quando os dados sincronizados mudarem.
- A implementação inicial reutilizava o gold local das atividades. A atualização de moeda da Arena passa a usar as PO/gp da ficha Foundry, com cobrança confirmada antes da simulação e comprovantes idempotentes. O gold local anterior e os snapshots históricos são preservados; partidas antigas continuam sendo liquidadas na carteira de sua criação. XP e itens continuam pendentes de entrega.
- Filas Redis existentes pertencem ao bridge; notificações têm recuperação própria. A Arena terá fila durável PostgreSQL com leases, SKIP LOCKED e worker_threads, sem nova biblioteca ou dependência do bridge para simular.

Arquivos afetados: novos módulos backend/src/services/arena, routes/arena.js, jobs/arenaWorker.js, migration 036, testes Arena e páginas/styles Arena; integração aditiva em index.js, foundrySync.js, collector.js, App.jsx e Layout.jsx. Alterações locais prévias não pertencem à entrega.

## 2. Regras e limites

Referência: SRD 5.1 (2014), páginas 24–25 (Fighter), 63–66 (equipamento), 90–98 (combate), 192–195 (condições), https://media.wizards.com/2023/downloads/dnd/SRD_CC_v5.1.pdf.

This work includes material taken from the System Reference Document 5.1 (“SRD 5.1”) by Wizards of the Coast LLC and available at https://dnd.wizards.com/resources/systems-reference-document. The SRD 5.1 is licensed under the Creative Commons Attribution 4.0 International License available at https://creativecommons.org/licenses/by/4.0/legalcode.

Duelo esportivo corpo a corpo, combatentes adjacentes, em terreno plano, iluminado, sem surpresa/cobertura, começando com PV e recursos de uma ficha descansada. Não há alteração de PV ou recursos reais. Nocaute encerra o duelo; não se resolve morte. Empates de iniciativa são resolvidos por rolagem entre empatados (regra de desempate permitida ao GM). Dados de dano são dobrados no crítico, modificadores uma vez; resistência antes de vulnerabilidade, arredondando para baixo.

Fighter puro 1–2, armas corpo a corpo SRD do catálogo, armaduras SRD, escudo, estilos Defense/Dueling/Great Weapon Fighting/Two-Weapon Fighting; Archery e Protection são aceitos mas não têm gatilho nesse duelo. Second Wind 1/descanso e Action Surge 1/descanso no nível 2. Ação Attack/Dodge e bônus de cura/segunda arma compartilham seus respectivos orçamentos. Nenhuma estratégia abandona alcance: não ocorrem ataques de oportunidade; Protection exige outro alvo e não dispara em 1v1. Condições aceitas na entrada: poisoned e frightened (inimigo visível); nocaute é produzido pelo motor. Outras condições, efeitos ativos, talentos, magias, traços raciais de combate não suportados, armas mágicas e versões desconhecidas são bloqueados, nunca ignorados silenciosamente.

Revisão de ficha: o GM seleciona IDs reais dos itens sincronizados, estilo e empunhadura, certificando 2014. O adapter compara equipamento com catálogo, valida classe/nível/atributos/PV, rejeita mecânicas não suportadas e guarda hash da projeção. Revalidar após alteração relevante; mudança de XP/moedas/retrato não invalida a aprovação. NPC pode ser cadastrado com perfil canônico validado ou importado do mesmo adapter. Não são gerados NPCs automaticamente.

Consentimento pode ser retirado; impede novos pareamentos, sem cancelar um duelo já confirmado. A autorização guarda hash das condições aceitas e precisa ser renovada se o GM mudar configurações. A confirmação da inscrição também exige o hash da taxa e recompensas exibidas: uma mudança de preço nunca é cobrada silenciosamente. A janela móvel de 24h considera inscrições válidas, incluindo partidas em execução, para impedir reserva concorrente acima do limite. Cada participante real usa sua própria cota. Partidas casuais são gratuitas, sem pontos/recompensas/penalidade. Histórico e ranking permanecem por personagem/nível/temporada. Temporada inicial não expira automaticamente.

Gold representa a carteira **local Nimrod**, não moedas do Foundry. XP e itens ficam `pending` no ledger. Reputação é local à Arena e independente dos pontos. Taxa, resultado, ranking e ledger são confirmados na mesma transação de finalização; taxa é reservada na inscrição e estornada em empate/falha. Configurações são congeladas na partida. Repetir a chave de inscrição devolve a partida existente; reutilizá-la com outro personagem/estratégia é conflito.

## 3. Operação e validação

Executar `npm run migrate` em backend antes de usar. O servidor inicia o worker, recuperando leases expirados. Consultar partidas pelo endpoint autenticado; somente participantes e GMs veem snapshots/semente/eventos/ledger. O público autenticado vê apenas ranking.

Na validação inicial, não foi alterado o banco da aplicação em execução: todas as migrations e os testes reais foram executados em PostgreSQL 16 descartável na porta 127.0.0.1:55439, sem volumes de produção e com schema independente por execução. Posteriormente o usuário autorizou a publicação, concluída em 24/10/2026 com a migration 036 no servidor; os resultados, backups e verificações estão em [operations/arena-release.md](operations/arena-release.md). Nenhum commit ou push foi realizado.

Comandos (PowerShell, para o banco **descartável** criado pelo comando abaixo):

```powershell
docker run --name nimrod-arena-test --label nimrod.purpose=arena-mvp-test -e POSTGRES_PASSWORD=arena_test_only -e POSTGRES_USER=arena_test -e POSTGRES_DB=arena_test -p 127.0.0.1:55439:5432 -d postgres:16-alpine
# Se já existir, usar docker start nimrod-arena-test em vez de criar novamente.
$env:ARENA_TEST_DATABASE_URL='postgresql://arena_test:arena_test_only@127.0.0.1:55439/arena_test'
cd C:\Foundry\nimrod\backend
# Evitar que o bypass de login do .env de desenvolvimento interfira no teste de socket sem autenticação.
$env:DEV_USER_EMAIL=' '
npm test
npm run test:arena
npm run test:arena:balance
cd C:\Foundry\nimrod\frontend
npm run lint
npm run build
npm test
npm run test:arena:ui
```

`npm run migrate` usa DATABASE_URL e foi executado somente com a conexão descartável explicitamente configurada. O runner reconheceu todas as migrations em uma segunda execução, sem reaplicá-las. As suítes também aplicam a cadeia completa em schemas novos. Para uso no ambiente real, aplicar 036 pelo processo habitual de atualização e atualizar os componentes nimrod-sync e bridge juntos.

### Resultado dos testes

- Backend geral após a conferência do servidor: **287 passaram, 18 ignorados**, em 20 arquivos aprovados e 1 arquivo condicionado ao banco de teste de missões. Os 18 testes existentes de missionBoard.integration dependem de MISSION_TEST_DATABASE_URL; não foram apresentados como aprovados.
- Arena: **45 testes**, sendo 16 de motor, 8 de adapter e 21 de integração real. Incluem replay do worker no processo principal, snapshots/eventos imutáveis, iniciativa/AC/críticos/dano/resistências/condições/recursos, falha/estorno, consentimento e renovação de condições, transações, saldo insuficiente, duplicidade, leases vencidos, ranking por nível e seus desempates/paginação, casual sem pontos, subida de nível e permissão de GM.
- O primeiro `npm test` herdou o bypass DEV_USER_EMAIL do .env e produziu timeout no teste de socket não autenticado. Reproduzido isoladamente e resolvido na execução com a variável explicitamente vazia (whitespace que o middleware normaliza para vazio), sem alterar o teste ou o middleware. A suíte geral inteira passou nessa configuração.
- Frontend: lint sem erros/avisos, typecheck/build aprovados, **59 testes node:test aprovados**.
- Playwright/Edge: Arena real → inscrição → worker → relatório persistido; consentimento; ranking com 24 participantes reais de teste, pódio, posição pessoal, duas páginas, nível vazio e indisponível; cadastro de NPC pelo painel do GM. Viewports 1440×1100 e 390×844, sem overflow da página. Axe WCAG 2 A/AA + 2.1 AA: **zero violações** nos quatro cenários auditados (ranking desktop, ranking móvel, Arena móvel, administração). Evidências em node_modules/.cache/arena-ui. São dados sintéticos exclusivos dos testes, sem fixture na aplicação de produção.
- Não há scripts de lint/build no backend; os módulos são JavaScript ESM e foram carregados/exercitados pelas suítes e workers reais.

### Balanceamento

18.000 duelos, 1.000 sementes independentes por combinação de nível/estratégia (3×3×2), limite 50 rodadas, armas/armadura/atributos equivalentes. Sementes SHA-256 do identificador documentado em verification/arena-balance.mjs; resultados completos em arena-balance.json.

| Nível | Estratégias iguais | Vitória do slot 0 | Rodadas médias | Dano total médio | Críticos por ataque | Vitória de quem inicia |
|---|---|---|---|---|---|---|
| 1 | Agressivo | 49,6% | 4,34 | 23,23 | 4,98% | 52,2% |
| 1 | Equilibrado | 48,1% | 4,89 | 26,46 | 4,94% | 54,6% |
| 1 | Defensivo | 49,0% | 6,49 | 27,66 | 3,90% | 54,2% |
| 2 | Agressivo | 51,9% | 5,98 | 38,40 | 5,04% | 50,8% |
| 2 | Equilibrado | 50,1% | 7,25 | 45,04 | 4,95% | 51,9% |
| 2 | Defensivo | 50,2% | 8,66 | 44,10 | 4,27% | 56,5% |

Não houve empates nessa amostra. Dano total é a soma do dano calculado nos ataques, incluindo excedente ao PV final. Não foi detectado favorecimento sistemático do slot 0 em estratégias iguais (48,1–51,9%; incerteza amostral aproximada de ±3,1 pontos percentuais para cada amostra de mil duelos). Isso não prova equilíbrio de todos os equipamentos/fichas.

Recuperação mais cedo foi relevante: no nível 1, o agressivo venceu 42,6% contra defensivo e 47,5% contra equilibrado. Dodge aumentou a duração e reduziu a frequência efetiva de críticos, pois desvantagem exige dois d20 naturais 20. A iniciativa ofereceu vantagem mensurável, coerente com o sistema de turnos. Second Wind foi usado em média 0,69–1,93 vezes por duelo, e Action Surge 1,85–1,98 no nível 2; o JSON também registra a cura efetiva e o dano das ações adicionais. Comparar níveis não isola causalmente essas habilidades, pois PV também mudam. Nenhuma regra oficial foi alterada para forçar taxa de 50%.

## Limitações reais e evolução

- Somente o catálogo explicitamente suportado; equipamento mágico, ataques à distância, movimento, talentos, magias, subclasses e traços raciais de combate não implementados impedem inscrição. NPCs importados devem usar uma ficha de personagem Fighter compatível, não um bloco de monstro com CR.
- Fichas dnd5e 3/4/5.3 precisam de projeção sincronizada e certificação 2014 pelo GM. Outros identificadores/localizações ou campos customizados não reconhecidos são bloqueados. Na publicação foram encontradas instalações 5.3.0 e 5.3.2; o adapter foi conferido contra os schemas oficiais dessas versões (arma, armadura e atributos) e ampliado para essa família, inclusive valores FormulaField literalmente zero. Fórmulas customizadas e regras 2024 continuam bloqueadas. A conferência dos manifestos no servidor não substitui uma sessão humana de ponta a ponta: o GM deve recarregar o módulo, sincronizar e revisar as fichas antes de liberar jogadores.
- Gold é da carteira local Nimrod. XP e itens ficam pendentes; não existe entrega ao Foundry nesta entrega. Não há botão que finja concluir essa entrega.
- A tela do GM carrega fichas para revisão manual; para catálogos muito grandes, deverá ganhar busca e paginação. A fila executa dois workers por processo e evita execuções duplicadas por leases. Claims e cobranças usam transações curtas, e nenhum lock é mantido durante a simulação.
- Próximas classes: adicionar handlers de ações/recursos e condições com testes SRD; expandir o catálogo e adapters por versão; versionar novas regras preservando replay dos motores antigos. Entrega Foundry exige outbox/ack idempotente antes de marcar XP/itens como entregues.
- Torneios: criar domínio próprio de inscrições/brackets/rodadas para 4/8/16/32, double elimination/repescagem/reset/suíço, reutilizando snapshots, NPCs, partidas e ledger. Temporadas já são uma dimensão do ranking, sem reset automático. Não foram criadas telas ou ações de torneio incompletas.

## Inventário da entrega

Novos arquivos:

- backend/migrations/036_arena.sql; backend/src/db/migrate.js; backend/src/routes/arena.js; backend/src/jobs/arenaWorker.js.
- backend/src/services/arena/{catalog,characterAdapter,dice,engine,matchmakingService,arenaService,rankingService,rewardService,strategy,turnResolver,simulationThread}.js.
- backend/tests/arena{Engine,Adapter,Integration}.test.js; backend/tests/arenaFixtures.js; backend/vitest.arena.config.js; backend/verification/{arena-balance,arena-server}.mjs.
- frontend/src/pages/{ArenaPage,ArenaRankingPage}.jsx; frontend/src/modules/arena/{ArenaAdmin,CombatReport}.jsx; frontend/src/styles/arena.css; frontend/verification/arena.cjs.
- docs/arena-mvp.md; docs/arena-balance.json.

Modificados nesta entrega: backend/package.json, backend/src/index.js, backend/src/services/foundrySync.js, frontend/package.json, frontend/src/App.jsx, frontend/src/components/Layout.jsx, foundry-module/nimrod-sync/{collector,nimrod-sync}.js, foundry-module/foundry-bridge/index.js. Nenhuma dependência nova ou alteração de lockfile.

Referências de formato conferidas: repositório oficial foundryvtt/dnd5e, tag release-4.4.4, `module/data/item/weapon.mjs`, `module/data/shared/damage-field.mjs`, `module/data/item/equipment.mjs`, `module/data/item/fields/item-type-field.mjs`, `packs/_source/items/weapon/longsword.yml` e `packs/_source/items/armor/{chain-mail,plate-armor}.yml`. O ambiente de teste usa Edge instalado, sem baixar outro navegador. O container descartável foi parado ao finalizar, preservando o banco de teste para inspeção.
