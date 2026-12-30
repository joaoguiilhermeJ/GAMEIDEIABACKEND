# Publicações — etapa 3.6

Prefixo `/api/v1/posts`. O feed e os detalhes são públicos. Qualquer conta autenticada (`PLAYER` ou `DEVELOPER`) pode criar publicações de qualquer categoria e modificar apenas as próprias.

| Método e rota | Resultado                                                              |
| ------------- | ---------------------------------------------------------------------- |
| `POST /`      | JWT. Cria publicação (`201`).                                          |
| `GET /`       | Feed público paginado (`200`).                                         |
| `GET /mine`   | JWT. Feed da conta autenticada (`200`), com `Cache-Control: no-store`. |
| `GET /:id`    | Consulta pública por UUID v4 (`200` ou `404`).                         |
| `PATCH /:id`  | JWT e autoria. Edita campos informados (`200`).                        |
| `DELETE /:id` | JWT e autoria. Exclui publicação e suas interações (`204`).            |

## Cadastro e edição

O cadastro exige `category` (`IDEA`, `UPDATE` ou `COMPLAINT`), `title` (1–200 caracteres) e `content` (1–10.000). Os textos recebem trim. Título e gênero não aceitam caracteres de controle; conteúdo permite quebras de linha e tabulações, com texto além de espaços. Campos extras são rejeitados, inclusive autor, data, contagens e metadados de jogo.

Ideia sem jogo:

```json
{
  "category": "IDEA",
  "title": "Novo modo cooperativo",
  "content": "Permitir que duas pessoas resolvam desafios juntas.",
  "genre": "Puzzle"
}
```

Publicação com jogo interno (UUID ilustrativo):

```json
{
  "category": "UPDATE",
  "title": "Feedback sobre a atualização",
  "content": "O novo modo melhorou a experiência.",
  "gameId": "11111111-1111-4111-8111-111111111111"
}
```

Publicação com jogo externo:

```json
{
  "category": "COMPLAINT",
  "title": "Problema de desempenho",
  "content": "O desempenho cai ao abrir o inventário.",
  "externalGame": { "source": "RAWG", "externalId": "22511" }
}
```

`gameId` identifica um jogo interno; `externalGame` informa somente a origem RAWG e seu ID inteiro positivo em texto, dentro do intervalo seguro de inteiros JavaScript. São alternativas mutuamente exclusivas. `externalGame: null` é inválido. UUIDs de referências externas não podem ser enviados como `gameId` na escrita: use `externalGame` para que o resolvedor reutilize a referência.

O `RawgResolver` existente consulta o armazenamento antes da rede e usa a chave única de origem/identificador para impedir duplicatas entre instâncias concorrentes. Somente o jogo solicitado é persistido. A busca `GET /games/search` continua sem gravações. Metadados RAWG vêm do servidor; o cliente não escolhe nome, imagem ou gênero externos. A referência pode permanecer reutilizável se uma operação posterior de publicação falhar; não há importação em massa nem exclusão automática de jogos externos.

Os CHECKs SQL permanecem inalterados:

- `UPDATE` e `COMPLAINT` exigem jogo.
- `IDEA` sem jogo exige `genre` não vazio, até 60 caracteres.
- Com jogo de qualquer origem, `posts.genre` fica `null`; a resposta e os filtros usam o gênero atual do jogo. Omita `genre` ou envie `null` nessa situação.

O PATCH exige ao menos um campo e valida o estado final junto aos valores existentes. Campos omitidos são preservados. Para converter uma publicação vinculada em ideia sem jogo, envie `category: IDEA`, `gameId: null` e `genre`. Para vincular uma ideia que tinha gênero próprio, envie o jogo: o gênero armazenado da publicação será limpo. Categoria e vínculo observados integram o predicado de atualização; mudanças concorrentes nesses campos retornam `409`, evitando sobrescrever uma associação com estado obsoleto. Edições apenas textuais preservam a associação.

## Feed

As rotas de listagem aceitam os mesmos parâmetros:

| Parâmetro  | Regra                                                                                                                      |
| ---------- | -------------------------------------------------------------------------------------------------------------------------- |
| `page`     | Inteiro de 1 a 10.000; padrão 1.                                                                                           |
| `pageSize` | Inteiro de 1 a 50; padrão 10.                                                                                              |
| `category` | `IDEA`, `UPDATE` ou `COMPLAINT`.                                                                                           |
| `genre`    | Gênero exato, sem diferenciar maiúsculas/minúsculas, até 60 caracteres. `%`, `_` e `\` são literais.                       |
| `gameId`   | UUID do jogo interno ou da referência externa já resolvida.                                                                |
| `sort`     | `recent` (padrão): data decrescente; `popular`: curtidas decrescentes, depois data. Ambas desempatam por UUID decrescente. |

Os filtros se combinam. O gênero é o efetivo: próprio da ideia isolada ou herdado do jogo. `/mine` acrescenta o autor autenticado e não aceita selecionar outra conta. A resposta contém `items` e `pagination: { page, pageSize, totalItems, totalPages }`. Páginas além do total retornam lista vazia; sem resultados, `totalPages` é zero. Itens e contagem usam o mesmo snapshot `RepeatableRead`. Como a paginação usa offset, mudanças no feed entre requisições podem deslocar páginas.

## Dados para as telas

Cadastro, edição, detalhes e itens do feed compartilham o DTO `PostResponseDto`, documentado no Swagger:

- Publicação: `id`, `title`, `content`, `category`, `genre` efetivo, `createdAt` ISO 8601 e `gameId`.
- `author`: `id`, `name`, `avatarUrl`. O front-end pode comparar `author.id` à identidade autenticada para exibir controles de edição.
- `game`: `null` ou `{ id, name, genre, imageUrl, developerId, externalSource, externalId, attributionUrl }`.
- `likes` e `commentsCount`: contagens derivadas das relações, incluindo zero.

Contas não expõem e-mail ou hash de senha. Referências RAWG incluem `attributionUrl: https://rawg.io/`, para crédito e link ativo nas telas que exibem seus dados. As imagens não são editadas por estas rotas. O estado de curtida individual não faz parte deste contrato público.

## Erros e exclusão

Os erros seguem o filtro global: `{ "statusCode": 400, "message": "Bad Request" }`, com `details` apenas para validação de DTO. Códigos: `400` para entradas/combinações inválidas; `401` para JWT ausente, inválido, expirado ou conta removida; `403` para publicação alheia; `404` para publicação/jogo inexistente; `409` para alteração concorrente do vínculo, exclusão concorrente durante edição ou perda de referência por FK; `429` para limite local. Falhas do provedor preservam `502`, `503` e `504` conforme o [contrato RAWG](rawg.md), sem divulgar a chave.

A exclusão filtra por UUID e autor autenticado. As FKs existentes removem comentários, curtidas da publicação e curtidas dos comentários em cascata. O jogo e outras publicações permanecem. Publicação já ausente retorna `404`. O módulo de jogos continua impedindo excluir qualquer jogo que ainda tenha publicações (`409`).
