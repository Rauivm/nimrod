# Identidade das três projeções antigas — 30/10/2026

Consulta por SSH autenticado, somente de leitura. O processo Foundry permaneceu com PID2166145 e caminho de dados `/home/raui/shared/foundry-demo-data`. O mundo em execução é `nimrod`. O leitor legado do backend aponta para um `packs/actors.db` que não existe e não possui o volume de dados montado; esse caminho não é uma fonte válida para recuperar os registros.

O armazenamento oficial `Data/worlds/nimrod/data/actors` foi copiado para um diretório privado de diagnóstico, verificando tamanho e mtime de todos os arquivos antes e depois da cópia. Somente a cópia foi aberta com a biblioteca ClassicLevel da instalação existente do Foundry. O banco original não foi aberto, bloqueado ou modificado pelo diagnóstico. O inventário da cópia continha54 Actors `character`.

| Registro Nimrod | ID de Actor registrado | Mundo registrado | Resultado no mundo atual |
|---|---|---|---|
| Nikandros Agripa · fe62bcb8-2e60-4eb8-9e59-0c9b2ac297ca | AROpDx6IDvFNrpmj | Ausente | ID não encontrado |
| Nyra · 2e2c9a57-25ff-4d4e-95fb-27ac42ac74a8 | WzrvXggXOTkrDrEM | nimrod | ID não encontrado |
| Veronica · 0c3e8165-2529-4423-96c6-938f86862ba9 | 2EW6DGeCemDxvUng | nimrod | ID não encontrado |

Nyra e Veronica antigas receberam suas últimas sincronizações em28/10; Nikandros em03/07. Os outros36 registros recebiam projeções atuais em30/10. A Veronica atual usa o ID diferente `z6BiPKZlCOcTpLQC`; não é uma atualização do mesmo documento e não foi usada para preencher a Veronica antiga. Os dois Sansão possuem IDs oficiais distintos e foram preservados.

A ausência dos três IDs explica por que o collector do mundo atual não envia projeções novas para eles. O diagnóstico não prova se os documentos foram excluídos, arquivados ou pertencem a outra cópia de mundo. Não há associação segura por nome. Permanecem bloqueados até o mestre disponibilizar o Actor oficial com identidade verificável; nenhuma ficha foi recriada, aposentada ou marcada como morta.

Também foram conferidos os oito Actors multiclasse atuais: todos registram `system.details.originalClass` no documento oficial. O collector4.2.1 omitia esse campo; o collector4.3.0 passa a lê-lo e transportá-lo sem escrever no Foundry. A correção adiciona revisões oficiais de Actor/itens/efeitos, ordenação de atualizações, quarentena de projeções incompletas e proteção contra sobrescrita por clientes antigos. Ressincronizar esses oito documentos poderá completar essa informação; não implementa, por si só, suas demais capacidades2024.

Evidências integrais, com metadados privados e logs, ficam no cache local ignorado e no diretório privado de diagnóstico do servidor. Nenhum dump ou documento integral foi publicado neste relatório.
