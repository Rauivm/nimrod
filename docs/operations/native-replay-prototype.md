# Replay nativo: prova de conceito (02/01/2027)

## Estado
Experimento local, não publicado. O modo anterior (SVG) permanece o padrão. O painel aceita `?nimrodReplayNative=1` na página /game, somente GM e PIXI 7 disponível. O motor usa PIXI 7.4.3 fornecido pela instalação do Foundry, em um canvas independente; não instancia objetos TokenDocument reais, não usa o canvas global, não altera a cena ativa, não executa macros, não recalcula dados ou combate. Não é ainda uma reconstrução integral de todos os efeitos Foundry; a separação é deliberada para segurança.

- Texturas originais de mapa, tiles e tokens quando existentes; posição, tamanho, rotação e visibilidade capturados.
- Movimento passa pelos waypoints já percorridos (não pela parte planejada); respeita duração de animação registrada, com limites. Sem dados históricos de caminho, usa os extremos.
- Controle de reprodução, pausa, avanço/retorno, câmera livre (zoom e arraste). Renderiza sob demanda quando parado, até cerca de 30 quadros/s em movimento, resolução até 1600 × 1000, texturas redimensionadas se necessário e orçamento de 96 MiB de pixels de textura locais (não equivale à memória total do navegador).
- Captura/projeção de caminho apenas para narrador, sem ampliar acesso de participantes. O fluxo anterior segue disponível.
- Relações exatas de ataque, alvo, item/magia, efeitos Sequencer, luz, portas, fog-of-war, áudio, animações de módulos e versões de assets ainda não são reproduzidas. Não simular efeitos desconhecidos como se tivessem ocorrido.

## Medições iniciais
`node frontend/verification/session-replay-native.cjs`: runtime real PIXI 7.4.3 baixado do Foundry local, Edge headless com SwiftShader, mapa e tokens de QA fictícios. Validou trajetória (100,100) -> ponto intermediário com y=100 -> (350,300), pausa, retomada, resultado de dado, destruição do canvas e somente GET. ~2 MB em pixels de textura do conjunto pequeno, 29 renderizações durante movimento de 1,2 s, zero novas renderizações em repouso. Isso não representa o custo de uma mesa real com todos os módulos.
`node backend/verification/replay-archive-benchmark.mjs`: 20.000 eventos sintéticos repetitivos de movimento, 80 blocos de 250 eventos, 6.463.424 bytes JSON -> 635.233 bytes gzip nível 3 (aprox. 10,17x). Compactação ~55 ms e descompactação ~50 ms no computador de desenvolvimento, não no servidor. Dez sessões equivalentes ~6,35 MB; sessões reais podem variar muito. Política de retenção testada com 13 artefatos: mantém dez e seleciona três antigos; teto 1 GiB validado por limite reduzido; recusa sessões não encerradas.

## Próxima etapa antes da produção
1. Criar armazenamento de blocos de replay separado da auditoria, com manifestos de sessão, worldId, versão e tamanho comprimido. Integrar captura visual e atualização de contexto autenticado. A auditoria de sessão e os deltas de recursos continuam independentes e não devem ser apagados.
2. Adicionar snapshots de estado visual (portas, luzes, condições, token/tile updates, níveis/câmera) em pontos de captura específicos; efeitos externos somente por adaptadores declarativos explicitamente autorizados, sem reproduzir macros/scripts.
3. Indexar chunks por tempo e usar checkpoints para busca e streaming; a UI anterior tem limite de leitura, ainda não é um player ilimitado de sessões longas. Manter somente as dez últimas sessões encerradas por mundo e no máximo 1 GiB global de arquivos de replay, com expurgo transacional dos artefatos completos mais antigos; não apagar sessão aberta/pausada, não apagar histórico da auditoria. A função `planReplayRetention` é apenas política pura, ainda não executa exclusões nem impõe teto no banco. Nenhuma exclusão de produção foi aplicada neste protótipo.
4. Capturar sessão nova de QA em mundo real com participantes fictícios. Comparar CPU/RSS do Foundry e backend, FPS do browser e total de bytes, com e sem captura (mesma cena, carga e número de participantes). Verificar ausência de efeitos em cena original e de revelação de dados ocultos ao participante. Só então decidir estratégia de lançamento.
5. O horário habitual de publicação é 04h BRT, sem exceção automática para este experimento.
