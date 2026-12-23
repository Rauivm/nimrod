# Arena — lote automático de testes de 26/11/2026

Concluído. Solicitação do usuário: testar de forma isolada e na Arena pública, sem depender da participação dos jogadores; autorizou entrada 0 PO. Lote 190b0a47-b1c1-4a7d-bd76-537b1c39418a. GM responsável registrado: Raui (9bbdce77-ddff-4a3e-b4cd-27d883d07639). A captura de 26/11/2026, 23:04:13 identificou 49 aptas / 15 bloqueadas. Não houve commit ou push Git.

## Implementação e publicação

O único arquivo de runtime alterado no servidor foi backend/src/services/arena/regulation/profile.js. A nova entrada aceita um perfil padronizado de NPC somente após regeneração integral com validateRegulationProfile, conferindo nome e ID da origem NPC. Perfis Foundry usados diretamente, perfis adulterados e IDs/nomes divergentes são recusados. Os formatos anteriores continuam no adaptador original. O cadastro comum de NPCs e os validadores oficiais não foram relaxados.

A versão publicada é uma camada que substitui apenas o leitor de 643 bytes sobre a imagem já publicada com a correção de autenticação; não foi enviado o workspace completo. A implementação oficial local 3.1.0 continua pendente, o motor oficial ativo continua **arena-3.0.0**, e **045 não foi aplicada**. Nenhuma migration foi aplicada em produção por esta tarefa. As migrations vistas nos logs foram executadas somente no PostgreSQL novo e descartável do teste isolado, sem portas ou rede de produção.

- Imagem anterior: sha256:a2028fe760225b6d190e9e3b25dfe2dc2617ca0467ef3032919e95245b433507 (nimrod-backend:arena-504-auth-20261126-440oe3u4).
- Imagem atual: sha256:c01f2e2a525cc78f425ea2f49a7265edb79a6f704f7329f72812e57013e652ee (nimrod-backend:arena-autotest-20261126-7v7eg710).
- Fonte anterior SHA-256: a6f1558fddafdf65bbd2ad2bddd6bcf571fe82e0f230a21ab133419655caefc0.
- Fonte publicada SHA-256: 620afb8ac7faa81888830360a27b772e9c3f67bc7febd23a7115f1f6fce22735.
- Diretório privado de backup/evidências: /home/raui/.local/state/nimrod/arena-autotest-20261126-7v7eg710.
- Backup de fonte: profile-before.js; tag de reversão: nimrod-backend:before-autotest-clones-20261126. Não executar rollback ou filas antigas sem revisar dados novos e compatibilidade.
- Publicação do leitor concluída em 26/11/2026, 23:36:07; código 0, guardas de camadas, configuração, ambiente, origem e ausência de combates. Somente backend foi recriado; frontend/nginx receberam teste e reload. Foundry e demais serviços preservados.

A política de combate permanece 346462f6489ac2fec36aa1606b385ea4b0ca212f9154bf8d0d6c67e546a773e6. Nome, identidade de classe, níveis e classe inicial foram copiados, com origem substituída por um ID novo de NPC. As comparações locais e Linux confirmaram os mesmos atributos, CA, PV, bônus de guerreiro, magias e multiplicador de dano do pacote original. Nenhum ajuste de balanceamento foi feito.

## Execução

- 17 testes locais / dois arquivos passaram, incluindo os 12 casos anteriores e cinco casos novos (matriz de 12 classes × 20 níveis, multiclasses, limites de identidade e adulteração).
- 49 cópias e suas projeções mínimas de identidade passaram na imagem Linux Node 20.20.2, com hash do perfil conferido.
- Motor local: 38 duelos / 20 chaves / 49 cópias; sem erros e sem empates.
- Isolado: PostgreSQL 16 em namespace sem rede externa, dados em tmpfs, sem volumes/portas de produção; API real via Fastify e worker real. 28 chaves simples/duplas, 177 duelos, 21551 eventos. Todas as cópias de personagem e NPC participaram. Recursos, moeda, ranking, aprovação e consentimentos da Arena Livre permaneceram iguais dentro do teste. Contas sintéticas não foram criadas em produção.
- Público: 20 chaves pequenas, 38 duelos, 49 NPCs copiados e nove adversários padrão; somente um torneio de teste por vez, aguardando combates existentes antes de iniciar outro. Usou o worker normal; o executor de teste não chamou processNextMatch em produção.
- Os registros públicos têm nome TESTE AUTO e settings.automatedTest com o ID do lote. Não foram gravadas inscrições/aceites de jogadores: todas as entradas públicas são de NPCs pelo fluxo normal do mestre. As 15 bloqueadas não foram adaptadas silenciosamente.
- Ao terminar, os 58 NPCs do lote foram desativados, preservando chaves, snapshots, eventos e relatórios. Contêineres temporários removidos.

O campo productionTestMatches:0 em final-evidence.json descreve **somente a ativação do leitor, anterior ao lote público**. O lote público autorizado posteriormente criou 38 duelos de teste, todos explicitamente identificados e sem ranking. Use public-proof.json / final-readonly.json para os totais finais.

## Evidência final e limitações

Final: 20 chaves concluídas; 38 duelos concluídos sem erro, não ranqueados e com regras NIMROD-ARENA-1. Zero participantes PC, zero ledger e zero operações de moeda dos testes. Zero NPCs do lote ainda ativos. Entrada/prêmio globais 0/0; demais configurações preservadas (inclusive limite diário 5 e reputação oficial por vitória 1). Serviços/Foundry conferidos; saúde HTTP 200 no backend, frontend e nginx. Estas são verificações técnicas de execução; a amostra não demonstra uma taxa de vitória de 48–52% para cada classe.

Cache local: node_modules/.cache/arena-automated-tests-20261126/. Consulte state.json antes de retomar. Principais arquivos: capture.json, identity-capture.json, clone-plan.json, offline-duels.json, linux-clone-proof.json, isolated-proof.json, isolated-run.json, isolated-match-reports.json, public-proof.json, public-run.json, final-readonly.json, final-service-guard.json e final-evidence.json. Relatórios isolados SHA-256: 74440ace06ac30e3f9a29308d20fd7fbf54dcf733ef7b08fb5dfd354cee14ee7.

Executor reutilizável sob revisão: scripts/arena-automated-tests.mjs. Exige modo explícito; o modo isolado rejeita URL de banco de produção, e o modo público exige autorização do lote e GM existente, confere os hashes das identidades atuais e recusa repetição de journal. Não executar novamente o lote: journal, recibos, controller e provas já concluídos devem ser preservados.

As filas executadas desta tarefa foram ssh-02 e ssh-diagnostic-03. A tentativa ssh-01 foi encerrada porque o sandbox bloqueou a leitura normal de known_hosts, sem aceitar host não verificado. As conexões seguintes usaram verificação normal do host e autenticação na janela SSH; senhas não foram capturadas nem armazenadas. Não reiniciar helpers com logs existentes nem reproduzir filas antigas.

[Relatório para consulta](../verification/arena-automated-tests-20261126.md).
