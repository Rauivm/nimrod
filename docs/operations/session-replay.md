# Replay de sessões (v1.3.0)

- Hub: sessões encerradas → Assistir replay; também nas missões dos participantes.
- Foundry: controle Replay Nimrod → Assistir replay → selecionar uma sessão encerrada do próprio mundo. Requer vínculo da conta Nimrod.
- Foundry: modo espectador em tela cheia. Escolha a sessão e clique em Reproduzir. O mapa permanece visível; os tokens percorrem as posições gravadas, os resultados de dados e recursos aparecem sobre o personagem quando identificado. Pausa congela a animação, busca reconstrói o estado, e Fechar retorna à partida atual. A velocidade vale no próximo evento; intervalos longos são abreviados.
- A visualização é uma camada isolada dentro do Foundry, não ativa cenas, não reposiciona tokens reais e não reexecuta dados. Não é captura de vídeo: ainda não reproduz animações de módulos de terceiros, áudio, neblina, iluminação ou trajetórias intermediárias não capturadas.
- O narrador vê o mapa, as texturas, tiles e dimensões registradas. Participantes têm visão limitada de seu próprio movimento e eventos permitidos; nenhum mapa ou informação oculta é liberado. Uma sessão antiga sem snapshot/movimento exibe somente os registros existentes.
- O mapa e a textura são referências locais capturadas na sessão. Se o arquivo não existir mais, o replay exibe as posições esquemáticas. A primeira versão não grava vídeo, áudio, névoa de guerra ou estado completo de todos os módulos.
- Sessões anteriores têm apenas a auditoria existente; jamais inventar movimentos, resultados de dados nem timestamps ausentes.
- Novas sessões: captura após commit do movimento (hook moveToken), rolagens públicas com dados estruturados (createChatMessage), posições de até 100 tokens ao confirmar a mesa/ativar cena. Mais tokens são marcados como parciais.
- Narrador: detalhes da cena; participante da escalação: próprios recursos e deslocamentos não ocultos, eventos gerais e rolagens explicitamente públicas. Nenhum detalhe dos mapas ocultos é liberado ao participante.
- A ponte usa bearer vinculado ao mundo, sem entregar chave de serviço. Não é necessário abrir sessão ativa para assistir.
- Implantação: hub pela pipeline regular de 04h. É necessário atualizar também a imagem foundry-bridge e a pasta nimrod-session (manifest 1.3.0) no servidor com rollback da versão antiga. Não reiniciar ou trocar mapas em uso. O atual updater de nimrod-sync não distribui o módulo nimrod-session nem atualiza a bridge.

## Validação
- `npm --prefix backend run test:http` inclui testes de permissão, projeção, captura e regressão.
- `node --test foundry-module/foundry-bridge/tests/missionRoutes.test.js` a partir da raiz com dependências da bridge instaladas.
- `npm --prefix frontend run build`, `npm --prefix frontend run test:contracts`.
- `node frontend/verification/session-replay.cjs` e `node frontend/verification/session-replay-foundry.cjs`: navegador local com API simulada, nenhum acesso a dados reais.
- Suite integrada de PostgreSQL roda no CI descartável. Reteste real com um GM e um participante fictício exige servidor publicado, contas vinculadas e uma nova sessão QA.
