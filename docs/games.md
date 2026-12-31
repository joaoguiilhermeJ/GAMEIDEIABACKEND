# Jogos

O módulo mantém o catálogo de jogos próprios separado das referências externas RAWG. Prefixo: `/api/v1/games`.

| Método e rota         | Acesso e resultado                                                                                            |
| --------------------- | ------------------------------------------------------------------------------------------------------------- |
| `GET /`               | Público. Lista jogos próprios com busca e paginação (`200`).                                                  |
| `GET /:id`            | Público. Detalhes do jogo próprio (`200` ou `404`). UUID v4 obrigatório.                                      |
| `GET /mine`           | JWT e papel `DEVELOPER`. Lista somente jogos da conta atual (`200`).                                          |
| `POST /`              | JWT e papel `DEVELOPER`. Cria jogo vinculado ao perfil autenticado (`201`).                                   |
| `PATCH /:id`          | JWT, papel `DEVELOPER` e propriedade. Atualiza jogo próprio (`200`).                                          |
| `DELETE /:id`         | JWT, papel `DEVELOPER` e propriedade. Exclui jogo sem publicações (`204`); vínculos impedem exclusão (`409`). |
| `GET /search?q=termo` | Preserva a [busca RAWG](rawg.md), pública e sem gravação.                                                     |

As listagens locais aceitam `q` (trecho literal do nome, até 120 caracteres), `genre` (gênero exato, até 60), `page` (1–10.000, padrão 1) e `pageSize` (1–50, padrão 10). As comparações ignoram maiúsculas/minúsculas; `%`, `_` e `\` são literais. A ordenação é por nome e UUID. A resposta contém `items` e `pagination: { page, pageSize, totalItems, totalPages }`; páginas além do total retornam lista vazia. Uma transação `RepeatableRead` mantém itens e contagem no mesmo snapshot.

A listagem pública `GET /api/v1/games` também aceita `developerId` (UUID v4) para consultar os jogos de um perfil público. `/mine` usa exclusivamente a identidade autenticada e rejeita esse parâmetro extra com `400`. Os demais filtros e a paginação permanecem iguais.

O cadastro exige `name` (1–120 caracteres) e `genre` (1–60), após trim. Aceita `description` (até 4.000 caracteres) e `linkUrl` (HTTPS sem credenciais, até 2.048). O PATCH exige ao menos um campo; omissão mantém o valor e `null` limpa apenas os opcionais. Imagem, proprietário e identificadores externos não são editáveis por essas rotas. Entradas inválidas ou extras geram `400`; JWT ausente, inválido ou expirado gera `401`; papel insuficiente ou jogo alheio gera `403`. Referências externas e jogos ausentes retornam `404` no CRUD local. Perfil indisponível no cadastro gera `409`.

As respostas selecionam apenas `id`, `name`, `genre`, `description`, `imageUrl`, `linkUrl`, `developerId`, nome público em `developer` e contagem de publicações em `posts`. E-mail e dados de autenticação não integram o contrato.

## Exclusão

O predicado da exclusão inclui UUID, proprietário autenticado e ausência de origem externa. A FK `posts.game_id → games.id ON DELETE RESTRICT` impede remover jogos com qualquer publicação vinculada, inclusive quando uma publicação concorre com a exclusão. O serviço traduz a violação em `409`, preservando jogo e publicações. Não há exclusão em cascata de conteúdo.

## Reutilização externa

`GamesModule` exporta `RawgResolver`, cujo método `resolve(externalId)` retorna `RawgReference`. O consumidor informa somente o identificador RAWG inteiro positivo em texto; o resolvedor consulta primeiro a chave composta `(externalSource, externalId)`. Se ausente, busca os detalhes no destino fixo da RAWG e persiste somente aquela referência, sem proprietário. Nome, gênero e imagem vêm do servidor RAWG; gênero ausente usa `Não informado` para atender ao campo obrigatório existente.

Chamadas simultâneas na mesma instância compartilham a consulta. Entre instâncias, a chave única e `createMany(skipDuplicates)` preservam uma única referência sem sobrescrever a vencedora. Uma referência já existente pode ser reutilizada sem rede. A resposta inclui o UUID local, `externalSource: RAWG`, `externalId` e `attributionUrl: https://rawg.io/`; os consumidores devem exibir a atribuição. Não há rota pública de importação em massa ou alteração de referências externas. A pesquisa `/search` permanece sem gravações.
