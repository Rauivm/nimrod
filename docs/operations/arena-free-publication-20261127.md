# Publicação da Arena Livre adaptada — 27/11/2026

**Publicada e verificada em 27/11/2026 às 10:35:01 (America/Sao_Paulo).** Autorização: “Pode subir”. O usuário depois escolheu “Só publicar; deixar o ranking para depois”. A publicação não criou aceites pessoais nem partidas públicas de teste. Sem commit ou push Git.

O Regulamento Arena v1 está disponível também na Arena Livre, com pacote explícito, aceite por personagem, autorização própria como adversário e pareamento no mesmo nível e regulamento. A tabela do mestre distingue suporte adaptado das pendências oficiais. Duelo adaptado gratuito, sem moeda, XP, reputação, cota ou pontos oficiais.

Consulta final somente leitura: **49 personagens aptos e 15 bloqueados por dados oficiais ausentes, inconsistentes ou não sincronizados**. Não se inventaram classes, níveis ou identidades. Motor oficial preservado: **arena-3.0.0**. Regulamento congelado 1.0.0 preservado. A expansão oficial 3.1.0 do workspace não foi publicada.

## Evidências

- **116 testes / 16 arquivos no Linux**, com código e dependências de runtime da imagem candidata, Vitest já validado em tmpfs e PostgreSQL descartável sem rede de produção. Fontes do coletor usadas nos testes conferidas contra 736 hashes do pacote anterior; nenhuma alteração da ponte publicada.
- Probes Linux: **240 perfis / 480 simulações**, determinismo e inputs preservados. Os 49 pacotes também conservaram os fingerprints das 294 simulações locais.
- **324 arquivos protegidos do backend idênticos**; apenas os cinco arquivos previstos mudaram ou foram adicionados: serviço novo, integração, duas rotas e migration.
- Montagem da interface aprovada em desktop/celular, com API e worker reais em banco descartável. **150 arquivos** conferidos por SHA-256 antes/depois; entrada usa /arena-release-20261127/. Assets anteriores preservados.
- Saúde **200** no backend e pelos proxies frontend/nginx. As duas rotas novas exigem autenticação; nenhuma identidade foi forjada nas verificações HTTP.
- Contagens e hashes das **17 tabelas protegidas idênticos** antes/depois. Incluem personagens, economia, aprovações, consentimentos oficiais, históricos e ranking. A nova tabela de consentimentos adaptados estava vazia na consulta final.
- Somente a migration **047** aplicada; **045 ausente**. Nenhuma migration anterior reaplicada.
- Foundry conservou PID 2166145. IDs/imagens/reinícios dos demais serviços preservados. Apenas backend/frontend recriados, com validação e reload dos proxies.
- Entrada/prêmio globais **0/0 PO**; demais configurações preservadas. **Zero partidas públicas de teste, zero aceites pessoais gravados e ranking inalterado** por esta publicação.

## Imagens e evidências

- Backend anterior: sha256:c01f2e2a525cc78f425ea2f49a7265edb79a6f704f7329f72812e57013e652ee.
- Backend publicado: sha256:5d68dabc232d4e0bf03fcb2a8cccf96188e1374670bf98bc148a0c60763c1d69 — nimrod-backend:arena-free-20261127-868006c8-r2.
- Frontend anterior: sha256:47b0622c3d17e22bb6c1819c2ecbd6fc7e026df7f25086c5a7092f4d0ecadf5d.
- Frontend publicado: sha256:33a0c2d9e14266451788dbee74617d565928a4823c8a1dab836437736a79bbdf — nimrod-frontend:arena-free-20261127-868006c8-r2-public.
- Tags anteriores: nimrod-backend:before-arena-free-20261127-868006c8-r2 e nimrod-frontend:before-arena-free-20261127-868006c8-r2.
- Backup privado, dump validado, fontes, provas e logs: /home/raui/.local/state/nimrod/arena-free-20261127-868006c8-r2. Nenhuma restauração executada.
- Cache local: node_modules/.cache/arena-free-publication-20261127/; evidência final: final-proof.json.

A geração das imagens teve espera elevada de disco. A distribuição corrigida reaproveitou 94 arquivos públicos idênticos da raiz e incluiu duas cópias na pasta versionada; a raiz pública foi preservada. Tentativas anteriores de preparação pararam antes de alterar produção. Apenas a montagem com todas as conferências aprovadas foi ativada.

Não repetir filas antigas, helpers, migrations ou scripts de ativação. Qualquer futura reversão deve considerar o estado atual e preservar dados e consentimentos novos.

Após esta publicação, o mestre reiterou a autorização para a rodada real. Às 10:49, as 49 fichas válidas haviam participado exatamente uma vez em 29 partidas concluídas, preservando o ranking. Detalhes e resultados: [rodada real de 27/11/2026](../verification/arena-real-round-20261127.md). Esse lote posterior não alterou os fatos nem as evidências da publicação acima.
