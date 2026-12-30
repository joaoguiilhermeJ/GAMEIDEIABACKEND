# Comentários e curtidas — etapa 3.7

Base `/api/v1`. A identidade vem exclusivamente do JWT. Contas `PLAYER` e `DEVELOPER` podem comentar e gerenciar suas próprias curtidas.

| Método e rota               | Acesso                | Resultado                                           |
| --------------------------- | --------------------- | --------------------------------------------------- |
| `GET /posts/:id/comments`   | Público, JWT opcional | Comentários paginados (`200`).                      |
| `POST /posts/:id/comments`  | JWT obrigatório       | Cria comentário como a conta autenticada (`201`).   |
| `GET /posts/:id/like`       | Público, JWT opcional | Contagem e estado da curtida da publicação (`200`). |
| `PUT /posts/:id/like`       | JWT obrigatório       | Garante a própria curtida (`200`).                  |
| `DELETE /posts/:id/like`    | JWT obrigatório       | Remove somente a própria curtida (`200`).           |
| `GET /comments/:id/like`    | Público, JWT opcional | Contagem e estado da curtida do comentário (`200`). |
| `PUT /comments/:id/like`    | JWT obrigatório       | Garante a própria curtida (`200`).                  |
| `DELETE /comments/:id/like` | JWT obrigatório       | Remove somente a própria curtida (`200`).           |

Todos os IDs são UUID v4. As consultas com JWT opcional retornam `liked: false` para visitantes e personalizam esse campo com o JWT válido. Token informado inválido, vazio, expirado ou pertencente a conta removida gera `401`; não há fallback silencioso para visitante. Respostas dessas consultas usam `Cache-Control: no-store` para evitar compartilhamento de estado entre contas.

## Comentários

O cadastro aceita somente `{ "content": "Texto do comentário" }`. O texto recebe trim, exige conteúdo além de espaços e aceita até 4.000 caracteres. Quebras de linha e tabulações são permitidas; demais controles e substitutos Unicode isolados são rejeitados. Autor, publicação, curtidas e data são definidos pelo servidor.

A listagem aceita `page` (1–10.000, padrão 1), `pageSize` (1–50, padrão 10) e `sort`:

- `recent` (padrão): data e UUID decrescentes.
- `popular`: quantidade de curtidas decrescente, depois data e UUID decrescentes.

Resposta de criação e itens da listagem:

```json
{
  "id": "11111111-1111-4111-8111-111111111111",
  "postId": "22222222-2222-4222-8222-222222222222",
  "content": "Texto do comentário",
  "createdAt": "2026-12-30T12:00:00.000Z",
  "author": {
    "id": "33333333-3333-4333-8333-333333333333",
    "name": "Ana",
    "avatarUrl": null
  },
  "likes": 2,
  "liked": true
}
```

A listagem envolve os itens com `items` e `pagination: { page, pageSize, totalItems, totalPages }`. Uma publicação sem comentários retorna lista vazia e totais zero. Página além do total retorna itens vazios; publicação inexistente retorna `404`. Contagem, itens e estado do observador usam um snapshot `RepeatableRead`. A paginação por offset pode se deslocar quando há novos comentários ou curtidas entre requisições.

## Curtidas e telas

`PUT`, `DELETE` e consultas de estado retornam `{ "likes": 2, "liked": true }`, com contagem real das relações e estado da conta autenticada. Envie corpo vazio ou `{}` nas mutações. Campos extras, inclusive `userId` ou `liked`, são rejeitados. Consultas de estado não aceitam parâmetros para escolher outra conta.

Para inicializar os botões de uma publicação, consulte `GET /posts/:id/like` com o JWT. Os comentários já incluem `liked` e `likes` na listagem autenticada. Use a resposta de `PUT`/`DELETE` para atualizar botão e contador. Os contratos públicos de publicações da etapa 3.6 continuam fornecendo `likes` e `commentsCount`; as contagens acompanham novas interações nas próximas consultas. Autor público inclui nome e URL do avatar. E-mail, hash de senha e listas de usuários que curtiram não são expostos.

## Concorrência e persistência

As chaves primárias compostas existentes impedem duplicação de curtidas por conta/alvo. `PUT` usa inserção com conflitos ignorados e `DELETE` filtra pelo mesmo par da sessão. As duas operações são idempotentes e não alternam estado implicitamente.

A transação bloqueia a linha da publicação ou comentário com `SELECT ... FOR UPDATE` antes de inserir/remover a curtida. Todas as mutações da API para aquele alvo seguem a mesma ordem, inclusive `DELETE` quando ainda não há curtida. A resposta lê contagem e vínculo antes do commit. Uma requisição posterior pode mudar o estado novamente. A estratégia e seus limites estão no [ADR 004](architecture/decisions/004-curtidas-concorrentes.md).

O módulo reutiliza `comments`, `post_likes` e `comment_likes`, sem alterar schema, DER ou migrations. A dependência de `User.avatarUrl` já está versionada pelo PR #7. Excluir publicação mantém a cascata existente de comentários e curtidas.

## Erros

Formato global `{ "statusCode": 400, "message": "Bad Request" }`, com `details` somente para validação de DTO. `400`: UUID, conteúdo, paginação, ordenação ou campo extra inválido; `401`: falha de autenticação; `404`: alvo inexistente ou removido, incluindo perda de referência durante uma escrita; `429`: limite local excedido. Erros internos não expõem SQL, credenciais ou detalhes Prisma.
