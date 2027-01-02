# Requisitos

## Fontes e escopo

A seção 3 de _Spaw Ideias.pdf_, consultada na pasta vizinha `Arquivos Spaw Ideias`, apresenta os objetivos acadêmicos. A [visão de arquitetura](architecture/overview.md), o [guia de banco](database.md) e o [guia de armazenamento](storage.md) detalham o escopo técnico registrado no repositório. O PDF é uma referência externa ao Git.

## Capacidades previstas

| Capacidade             | Escopo registrado                                                                                                                                                                                                    | Evidência no checkout                                                                                                                                               |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Contas e papéis        | Cadastro e login, identidade e acesso por papel `PLAYER` ou `DEVELOPER`.                                                                                                                                             | Cadastro de `PLAYER` com e-mail único normalizado e Argon2id. Login com JWT de 15 minutos e `/auth/me`. Promoção pelo perfil.                                       |
| Perfis e jogos         | Perfil de desenvolvedor, cadastro de jogo independente por seu proprietário e pesquisa por nome de jogos externos na RAWG.                                                                                           | Perfil próprio e descoberta pública de desenvolvedores; [CRUD e catálogo público de jogos](games.md), filtro por desenvolvedor, busca RAWG e resolução sob demanda. |
| Publicações            | Organizar ideias, atualizações e reclamações por jogo e categoria, com filtros e ordenação. Ideias sem jogo exigem gênero. Atualizações e reclamações exigem jogo. Publicações vinculadas usam o gênero do catálogo. | [CRUD, feed e consultas próprias](posts.md), com filtros, ordenação, autorização e vínculos internos/RAWG sob demanda.                                              |
| Discussão e interação  | Comentários em publicações, curtidas de publicações e comentários e contagens derivadas.                                                                                                                             | [Comentários e curtidas](interactions.md), com JWT, paginação, estado por conta e concorrência validada.                                                            |
| Exportação             | CSV de publicações públicas para desenvolvedores, com seleção explícita de campos e tratamento de fórmulas.                                                                                                          | Requisito registrado no guia de banco e na arquitetura.                                                                                                             |
| Imagens                | Foto da própria conta, imagem do perfil de desenvolvedor e capa do próprio jogo independente.                                                                                                                        | [Foto pessoal](storage.md) implementada. Edição da logo e upload de capa permanecem planejados.                                                                     |
| Seguir desenvolvedores | Seguir e deixar de seguir perfis de desenvolvedores, consultar seguidores e desenvolvedores seguidos.                                                                                                                | Etapa 3.8: rotas autenticadas, operações idempotentes, paginação e contagens derivadas.                                                                             |
| Recomendação           | Recomendar conteúdo por preferências declaradas no perfil, conforme o objetivo acadêmico.                                                                                                                            | Objetivo do PDF. Preferências e contratos ainda precisam ser definidos.                                                                                             |
| Ideias repetidas       | Testar o envio de ideias repetidas e verificar o redirecionamento previsto no PDF.                                                                                                                                   | Objetivo do PDF. Critério de similaridade e fluxo de redirecionamento ainda precisam ser definidos.                                                                 |

## Recuperação de senha — etapa 1

`POST /api/v1/auth/forgot-password` recebe apenas `email`; `POST /api/v1/auth/reset-password` recebe apenas `token` e `newPassword` (15–128 caracteres). Tokens de 256 bits são armazenados somente como hash, expiram em 15 minutos, têm uso único e são substituídos por nova solicitação aceita. O reset troca a senha com Argon2id e revoga os JWTs anteriores atomicamente. Há limites por IP e por e-mail, respostas genéricas e proteção de logs. Sem provedor real, a solicitação retorna `503` consistente antes de consultar a conta; a simulação existe apenas nos testes. A integração Resend pertence à próxima etapa. Consulte os [contratos e limites](password-recovery.md).

## Perfil de desenvolvedor

As três rotas exigem JWT Bearer válido (`401` em caso de falha). A identidade autenticada determina a propriedade. O desenvolvedor mantém acesso às funções de jogador e não recebe privilégios administrativos.

| Rota                              | Resultado                                                                                                             |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `POST /api/v1/developers/profile` | Cria o perfil e promove o jogador a `DEVELOPER` atomicamente (`201`). Aceita `{}`. Duplicidade gera `409`.            |
| `GET /api/v1/developers/me`       | Retorna o próprio perfil (`200`) ou `404` se ainda não existir.                                                       |
| `PATCH /api/v1/developers/me`     | Atualiza ao menos um campo (`200`). Perfil ausente gera `404`. Campos omitidos mantêm o valor e `null` limpa o campo. |

Somente `bio` (até 1.000 caracteres, sem controles e com conteúdo além de espaços) e `websiteUrl` (HTTPS sem credenciais, até 2.048 caracteres) são editáveis. Campos inválidos ou extras, inclusive identificadores e `role`, e edição vazia geram `400`. A resposta de sucesso contém apenas `bio`, `websiteUrl` e `avatarUrl`. Esse `avatarUrl` representa a imagem/logo do perfil de desenvolvedor e permanece somente leitura; a foto pessoal da conta usa o contrato separado da etapa 3.9.

## Descoberta pública de desenvolvedores

`GET /api/v1/developers` e `GET /api/v1/developers/:id` são públicas. O detalhe exige UUID v4 (`400` se inválido; `404` se não houver perfil). A listagem aceita `q` (trecho literal do nome, 1–120 caracteres, sem distinção de maiúsculas/minúsculas), `page` (1–10.000, padrão 1), `pageSize` (1–50, padrão 10) e `sort` (`popular`, padrão, ou `recent`). Campos extras geram `400`. A resposta paginada usa `items` e `pagination: { page, pageSize, totalItems, totalPages }`; páginas além do total ficam vazias.

Cada item e o detalhe retornam somente `id`, `name`, `avatarUrl` pessoal, `studioLogoUrl`, `bio`, `websiteUrl`, contagens `followers` e `games`, e `createdAt` da conta em ISO 8601. `popular` ordena por seguidores decrescentes, depois data da conta e ID decrescentes; `recent` usa data da conta e ID decrescentes. Não existe data própria de criação do perfil no modelo atual. Contagens são derivadas; itens e total são lidos no mesmo snapshot. E-mail, hash, identificadores de limpeza e estado individual `following` não integram o contrato público. Para o estado individual, use a lista autenticada de desenvolvedores seguidos.

A criação/edição e as consultas `/developers/me`, `/developers/me/following` e `/:id/followers` mantêm as exigências de autenticação já documentadas. Os jogos de um perfil são consultados pelo filtro público `GET /api/v1/games?developerId=UUID`.

## Seguir desenvolvedores — etapa 3.8

Todas as rotas exigem JWT válido, aceitando `PLAYER` e `DEVELOPER`. A conta de origem vem exclusivamente da sessão.

| Rota                                   | Resultado `200`                                                                                       |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `PUT /api/v1/developers/:id/follow`    | Segue o perfil de desenvolvedor. Retorna `{ following: true, followers }`.                            |
| `DELETE /api/v1/developers/:id/follow` | Deixa de seguir. Retorna `{ following: false, followers }`.                                           |
| `GET /api/v1/developers/:id/followers` | Lista seguidores com `id`, `name`, `avatarUrl`, `role` e `since`.                                     |
| `GET /api/v1/developers/me/following`  | Lista desenvolvedores seguidos com `id`, `name`, `avatarUrl`, `studioLogoUrl`, `followers` e `since`. |

As mutações aceitam corpo ausente ou `{}`, rejeitam campos extras e são idempotentes. Auto-follow, UUID inválido e entrada inválida geram `400`; perfil alvo inexistente gera `404`; JWT inválido/ausente gera `401`. Listas recebem `page` (padrão 1, máximo 10.000) e `pageSize` (padrão 10, máximo 50), retornando `{ items, pagination: { page, pageSize, totalItems, totalPages } }`, ordenadas por `since` decrescente com desempate por ID decrescente. E-mail, hash e identificadores de limpeza não são expostos.

## Foto pessoal — etapa 3.9

`GET`, `PUT` e `DELETE /api/v1/users/me/avatar` exigem JWT de qualquer conta e retornam `{ avatarUrl }`. `PUT` recebe exatamente um arquivo multipart `photo`, JPEG/PNG/WebP de até 2 MiB, com limite de dez uploads por minuto por IP. `DELETE` aceita corpo ausente ou `{}` e limpa a referência; `GET` usa `Cache-Control: no-store`. A identidade autenticada determina a conta alterada. A foto pessoal não altera a logo do desenvolvedor. Erros, substituição concorrente e limites operacionais estão no [guia de armazenamento](storage.md).

## Jogos

O [contrato de jogos](games.md) define CRUD de jogos próprios com JWT, papel `DEVELOPER` e verificação de propriedade. Listagem, busca local por nome/gênero e detalhes são públicos. Jogos com publicações vinculadas não podem ser excluídos (`409`), preservando o conteúdo associado. A busca RAWG existente continua sem persistência; referências externas são resolvidas individualmente e reutilizadas pela chave única de origem/identificador, sem importar o catálogo.

## Publicações

O [contrato da etapa 3.6](posts.md) permite criar `IDEA`, `UPDATE` e `COMPLAINT`, consultar feed e detalhes públicos e listar, editar e excluir publicações próprias com JWT. O feed filtra categoria, gênero efetivo e jogo e ordena por data ou curtidas com paginação. Ideias sem jogo exigem gênero; atualizações e reclamações exigem jogo. Vínculos externos reutilizam o resolvedor RAWG sem duplicação, inclusive sob concorrência. Autor público, jogo, gênero efetivo e contagens acompanham as respostas para as telas. Excluir publicação remove suas interações em cascata e preserva o jogo.

## Comentários e curtidas

O [contrato da etapa 3.7](interactions.md) permite comentar em publicações, listar comentários por recentes ou curtidas com paginação e consultar contagens/estado individual. Qualquer conta autenticada pode curtir ou remover somente as próprias curtidas de publicações e comentários. Mutações são idempotentes, usam as chaves compostas existentes e serializam alterações concorrentes por alvo. JWT opcional nas consultas personaliza o estado; credencial informada inválida é rejeitada. Dados de outros usuários que curtiram não são expostos.

## Regras transversais

- Validar entradas e documentar contratos HTTP conforme a [arquitetura](architecture/overview.md).
- Verificar identidade, papel e propriedade no caso de uso. Normalizar e-mail e definir políticas de exclusão antes de expor as rotas correspondentes. Consulte o [guia de banco](database.md).
- Proteger referências de imagens gerenciadas em substituições concorrentes e preservar URLs externas conforme o [guia de armazenamento](storage.md).
- Manter a API verificável por testes unitários, E2E e de integração conforme o [fluxo de desenvolvimento](development-workflow.md).
- Preservar liveness independente e readiness PostgreSQL com timeout, sem cache e sem cota de requisições que prejudique o health check. Aplicar cotas de dez tentativas por minuto por IP e instância em cadastro/login e limitar hash/verificação Argon2 a duas operações simultâneas por instância (`503` em sobrecarga). A confiança em proxy é explícita por `TRUST_PROXY_CIDRS`, desabilitada por padrão; veja o [guia operacional](render.md).

Consulte o [estado atual](STATUS.md) antes de tratar uma capacidade prevista como disponível na API.
