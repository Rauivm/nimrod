# Foundry do servidor: redução de módulos e perfil leve — 26/10/2026

Status: **publicado e verificado no servidor em 26/10/2026 às 09:30:47 (São Paulo)**. O mundo Nimrod completou a inicialização às 09:30:40; a ponte Nimrod respondeu HTTP 200. Backup final: `/home/raui/.local/state/nimrod/foundry-performance-20261026-vnSnGT`.

## Alvo e autorização

Manutenção solicitada pelo usuário no Foundry do servidor `raui@192.168.0.160`, serviço `foundry`, dados em `/home/raui/shared/foundry-demo-data`, mundo `nimrod`. A instalação local do Foundry não faz parte da operação. O usuário pediu preservar automação de combate e macros.

O inventário de 26/10 confirmou que a execução preparada em 24/10 não havia começado: não havia marcador de ativação e o serviço continuava com o PID 775. A retomada usa novo backup privado: `/home/raui/.local/state/nimrod/foundry-performance-20261026-SJyRYY`.

A primeira aplicação autenticada falhou antes da instalação porque `plan.json` não havia sido copiado para o host. A validação em Docker recebeu o stdin do script de preparação e consumiu as instruções seguintes, incluindo a cópia do plano. O controlador reverteu e reiniciou o serviço; nenhum banco de mundo ou pasta de módulo chegou a ser substituído nessa tentativa. O mundo ficou na seleção de mundos porque a opção de lançamento automático anterior era nula.

A tentativa corrigida usa `/home/raui/.local/state/nimrod/foundry-performance-20261026-JrtX10`, com caminhos temporários separados. O stdin dos comandos Node executados a partir de arquivo foi isolado com `/dev/null`, todos os arquivos do host foram conferidos após a cópia, e o controlador agora verifica o plano antes de autenticar/parar o serviço. A execução tem log privado após a autenticação. A reversão também relança o mundo Nimrod, que estava aberto antes da manutenção.

Nessa segunda tentativa, a instalação e os hashes das coleções preservadas passaram. O limite de inicialização de 120 segundos era insuficiente: o serviço ainda carregava compêndios quando o controlador reverteu. A inicialização posterior completou normalmente às 09:23:47 (São Paulo), sem erro de dados, após cerca de quatro minutos. A execução final usa `/home/raui/.local/state/nimrod/foundry-performance-20261026-vnSnGT`, cópias temporárias novas e espera de até 30 minutos, com mensagens de progresso. A reversão só substitui bancos após confirmar que o serviço realmente parou; se a autorização administrativa expirar, é adiada e os bancos ativos permanecem intactos.

## Diagnóstico

- Foundry 14.360, D&D 5e 5.3.2; 101 módulos instalados e 61 selecionados para execução.
- 45 macros de mundo, todos usando chamadas nativas do sistema D&D. Nenhum desses macros depende dos módulos que serão desativados ou removidos.
- A cena ativa tem 21 tokens, 28 luzes animadas, 89 paredes e dimensões de 6000 × 6000.
- Há vários painéis de combate simultâneos e módulos visuais, importadores e ferramentas de edição carregados para todos os jogadores.
- Os dados de mapas, fichas e configurações referenciam arquivos em módulos inativos, inclusive bibliotecas 3D e imagens importadas. Esses módulos e arquivos são preservados.
- Midi-QOL 14.0.15 e DAE 14.0.16 já estavam inativos e exigem Foundry 14.368, superior à versão instalada. Não fazem parte desta ativação; não são removidos, habilitados ou atualizados. A automação nativa e os módulos de automação já ativos são preservados.

A medição de 24/10 também encontrou espera de disco no servidor (61% de iowait em uma amostra e cerca de 756 ms de latência média no volume lógico em outra). São amostras daquele diagnóstico, sob carga, e não provam que os módulos sejam a única causa da lentidão. Nenhum serviço alheio ao Foundry é alterado nesta operação.

## Plano validado

| Medida | Antes | Depois verificado |
|---|---:|---:|
| Módulos instalados | 101 | 77 |
| Módulos ativos | 61 | 38 |
| Bytes dos arquivos de entrada JS/CSS dos ativos | 27.006.659 | 12.107.226 |
| Macros preservados | 45 | 45 |

O tamanho dos arquivos de entrada não representa tráfego total, memória, FPS ou tempo de carregamento medido no navegador.

Desativar, preservando arquivos e configurações: `animation-preview`, `enhancedcombathud`, `enhancedcombathud-dnd5e`, `autoanimations`, `combat-tracker-dock`, `combat-music-master`, `dice-so-nice`, `fxmaster`, `hurry-up`, `illandril-inventory-sorter`, `module-credits`, `moulinette`, `omniscient-die`, `plutonium`, `fateroll`, `snoot`, `splatter`, `spotlight-omnisearch`, `foundryvtt-simple-calendar`, `tokenmagic`, `vtta-tokenizer`, `dd-import`, `weatherfx`.

Remover da instalação, movendo as pastas completas para o backup privado: `CautiousGamemastersPack`, `Dnd5eItemGenerator`, `about-face`, `autocomplete-whisper`, `betterroofs`, `camera-dock`, `chat-images`, `dice-calculator`, `dragupload`, `emojify`, `find-the-culprit`, `foundrytodiscord`, `fuzzy-foundry`, `hero-mancer`, `lobowerewolf-hub`, `metric-ruler-labels`, `monks-sound-enhancements`, `monks-wall-enhancement`, `popout-resizer`, `potato-or-not`, `theripper-premium-hub`, `token-info-icons`, `token-z`, `what-the-flag`. Estavam inativos, sem referências identificadas a seus arquivos/flags/macros, sem compêndios e sem dependências obrigatórias dos ativos.

Preservar as bibliotecas e os módulos necessários para Nimrod, condições, invocações, macros de tiles, detalhes de combate, Token Action HUD, fichas Tidy, mapas e suas dependências. Manter Combat Booster, desativando apenas seu HUD adicional (`combatbooster.enableHud=false`).

## Perfil dos jogadores

O módulo já instalado Monk's Player Settings oferece uma fila de configurações de cliente definida pelo mestre. A operação prepara, para as 15 contas existentes de jogador/confiável, somente as opções de núcleo:

- `performanceMode=0` (baixo), `maxFPS=30`.
- `pixelRatioResolutionScaling=false`.
- `lightAnimation=false`, `visionAnimation=false`.

As opções foram enfileiradas nas 15 contas e são aplicadas pelo próprio módulo ao próximo acesso do jogador. Pode aparecer uma solicitação para recarregar o navegador. O canvas, a iluminação estática, a visão e as regras de combate permanecem disponíveis. As opções gráficas são ajustáveis novamente pelo usuário; novas contas não são configuradas automaticamente por esta manutenção.

O plano preserva configurações pendentes anteriores de outros namespaces, atribuição de personagem, permissões, senha, hotbar e demais preferências. Não há alteração dos personagens ou inventários.

## Aplicação e reversão

Scripts da operação ficam no backup privado, juntamente com inventário, uso, plano, cópias de validação e cópias limpas anteriores de `settings` e `users`.

A aplicação exige autenticação humana para parar e iniciar `foundry` pelo systemd. O serviço é parado antes da cópia final e da substituição dos dois bancos. As alterações são feitas em cópias fechadas de LevelDB, com validação da configuração ativa revisada e dos vínculos dos usuários. Nenhum banco ativo é aberto diretamente pelo script.

Hashes das coleções `actors`, `macros`, `scenes`, `items` e `journal` são comparados antes e depois da instalação, ainda com o serviço parado. As pastas dos módulos removidos permanecem em `removed-modules/` para recuperação. A configuração `world=nimrod` garante que o mundo volte automaticamente com o serviço.

Em caso de erro, o controlador tenta parar o serviço e confirma PID zero antes de restaurar os bancos, pastas e opções anteriores, mantendo o lançamento do mesmo mundo Nimrod. Se não conseguir parar o serviço, não substitui os bancos ativos e registra a necessidade de intervenção administrativa. A reversão manual deve ocorrer com o serviço parado, usando `restore.py` do backup e depois iniciando `foundry`. Preservar antes qualquer alteração legítima realizada após a manutenção.

Nenhum commit ou push faz parte da operação. Nenhuma atualização de Foundry, sistema D&D ou módulos, modificação de regras, partida ou recompensa da Arena é criada.

## Verificação disponível

- Inventário e dependências revalidados em 26/10.
- Ensaio completo em cópias passou: duas configurações de mundo e perfil gráfico de 15 contas; verificação de preservação dos demais campos de usuário.
- Publicação confirmada: 38 módulos selecionados, 77 instalados, dependências obrigatórias presentes, HUD extra do Combat Booster desativado e 24 pastas removidas preservadas no backup privado.
- As coleções `actors`, `macros`, `scenes`, `items` e `journal` passaram na comparação de hashes durante a instalação, com o serviço parado.
- Identidade, nome, papel, personagem atribuído, propriedade, permissões, senha e hotbar das 15 contas foram comparados sem alteração; as 15 configurações gráficas continuavam pendentes do próximo login no momento da conferência.
- Foundry concluiu `Launching World | Complete` e abriu a porta 30001 às 09:30:40. Verificação dos dados publicados concluída às 09:30:47 (12:30:47 UTC), registrada em `verified.json` do backup.
- `http://127.0.0.1:8081/bridge/health` respondeu HTTP 200 após a publicação. Os links simbólicos de `nimrod-sync` e `nimrod-session` continuam apontando para os módulos do projeto em `/opt/nimrod/foundry-module/`.
- Medição de FPS e execução de combate no navegador de um jogador: não realizada.

Referências de configuração: [escopos e opções do Foundry](https://foundryvtt.com/article/settings/), [gerenciamento de módulos](https://foundryvtt.com/article/modules/), [configuração da aplicação e mundo automático](https://foundryvtt.com/article/configuration/).
