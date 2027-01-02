# Banco de dados

O schema utiliza UUID nativo e timestamps com fuso. Nomes físicos seguem snake_case. O modelo é composto por nove tabelas: `users`, `developer_profiles`, `games`, `posts`, `comments`, `post_likes`, `comment_likes`, `developer_follows` e `password_recovery_tokens`. Perfis são opcionais para o usuário, com chave primária e estrangeira compartilhada. Campos descritivos complementares de perfil e jogo são opcionais.

A migration aplica unicidade de e-mail, unicidade do par de identificadores externos e chaves compostas para curtidas. Referências externas exigem os dois identificadores preenchidos ou ambos ausentes. Publicações exigem categoria, título e conteúdo. Uma IDEA sem jogo exige gênero. UPDATE e COMPLAINT exigem jogo. Toda publicação com jogo deriva o gênero do catálogo e mantém `posts.genre` nulo. Contagens usam relações.

Ao remover uma publicação, os comentários e curtidas associados são removidos em cascata. Jogos e autores com conteúdo associado têm exclusão restrita. Remover um perfil desvincula seu identificador dos jogos. As operações de exclusão devem ser definidas nos casos de uso antes de expor rotas.

A chave primária `developer_profiles.user_id` referencia `users.id` com exclusão em cascata e limita cada conta a um perfil. O serviço atualiza o papel para `DEVELOPER` e insere o perfil na mesma transação Prisma. Uma falha desfaz ambas as operações. A violação de unicidade (`P2002`) gera `409`, inclusive sob concorrência. A correspondência entre papel e perfil depende da aplicação e pode ser violada por escritas diretas no banco.

O [cadastro de jogos próprios](games.md) exige papel `DEVELOPER` e autorização por proprietário; a exclusão com publicações vinculadas retorna `409` por meio da FK restritiva existente. A aplicação normaliza o e-mail no cadastro da conta. A exportação futura deve selecionar campos públicos explicitamente e neutralizar células interpretadas como fórmulas, incluindo prefixos `=`, `+`, `-`, `@`, tabulação e quebras de linha. Teste também o escaping CSV de aspas e delimitadores.

## Pré-requisito de autor público nas publicações

A integração das etapas 3.5/3.6 já versionou a migration incremental `20261229000200_user_avatar`: adiciona `users.avatar_url` e `users.avatar_public_id`, ambos opcionais, e preserva o CHECK `users_avatar_reference_check` (identificador preenchido exige URL). `PostsService` seleciona apenas a URL para o autor público; o identificador de limpeza não é exposto. A etapa 3.9 reutiliza esses campos para a foto pessoal, sem nova migration de avatar. Versionar SQL não o aplica ao Neon nem a outro banco persistente.

## Seguir desenvolvedores

A migration recuperada `20261229000100_developer_follows` acrescenta a tabela `developer_follows`, com chave composta `(follower_id, developer_id)`, `created_at`, FKs para `users` e `developer_profiles` e exclusão em cascata. O CHECK manual `developer_follows_not_self` impede seguir a própria conta. Índices por origem/destino, data e ID apoiam a paginação. O schema expõe `DeveloperFollow`, `User.following` e `DeveloperProfile.followers`; os CHECKs anteriores foram preservados. A recuperação foi validada somente em PostgreSQL local descartável, sem aplicar migrations no Neon. O [índice dos diagramas](diagrams/README.md) registra a diferença em relação ao DER de referência preservado.

## Recuperação de senha

A migration incremental `20270102000000_password_recovery` adiciona `users.session_version` inteiro, obrigatório e com padrão zero, e a tabela `password_recovery_tokens`. Sua chave primária `user_id` também é FK para `users`, com exclusão em cascata; `token_hash` é SHA-256 hexadecimal único (`CHAR(64)`), acompanhado de `created_at` e `expires_at`. Um índice em `expires_at` apoia consultas por expiração. São quatro migrations no histórico atual; todas as tabelas e os seis CHECKs anteriores foram preservados.

Solicitação e reset bloqueiam a linha da conta com `SELECT ... FOR UPDATE` parametrizado. A solicitação substitui o único token da conta; o reset revalida hash e expiração e remove o token junto com a troca de senha e o incremento da versão na mesma transação. A validação incremental preservou dados sintéticos e foto existentes; a instalação do zero e as integrações passaram somente em `spaw_test` local descartável. Nenhuma migration foi aplicada no Neon. Veja o [contrato](password-recovery.md) e o [ADR 005](architecture/decisions/005-recuperacao-senha.md).

## PostgreSQL local

Use o Node indicado em `.nvmrc`. No `.env` ignorado pelo Git, configure `DATABASE_URL` (API) e `DATABASE_URL_UNPOOLED` (CLI Prisma) para o mesmo `spaw_dev` local. Configure `TEST_DATABASE_URL` para `spaw_test` dedicado. No Fedora, confira a porta 5432 e verifique se variáveis exportadas no shell apontam para os destinos pretendidos.

Se Ident recusar a conexão, peça ao administrador que confira o suporte da role do projeto a SCRAM. No `pg_hba.conf`, use regras `host` com `scram-sha-256` específicas para essa role e os bancos `spaw_dev,spaw_test`, uma para `127.0.0.1/32` e outra para `::1/128`, antes das regras gerais `ident`. Recarregue a configuração do PostgreSQL e teste novamente.

```sh
npm run prisma:validate
npm run prisma:generate
psql -h 127.0.0.1 -p 5432 -U ROLE_LOCAL -d spaw_dev -c 'SELECT current_database()' -c '\dn' -c '\d'
```

Substitua `ROLE_LOCAL` pela role do projeto e repita a inspeção em `spaw_test`. Confirme que cada banco é dedicado e examine os objetos em todos os schemas. Para a primeira instalação em `spaw_dev` vazio, revise o SQL e execute `npm run prisma:deploy`. Se já houver objetos, confira primeiro o histórico de migrations e investigue divergências antes de escrever.

```sh
npx prisma migrate status
npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code
npm run test:integration
```

Os dois primeiros comandos usam a conexão direta de desenvolvimento. A integração aplica as migrations e roda o Jest em `spaw_test`. O runner prioriza `TEST_DATABASE_URL` do ambiente sobre o `.env` e usa a porta 55432 do Compose ou CI quando o valor efetivo está vazio. Exige loopback sem parâmetros ou fragmento e fixa as três variáveis de conexão no destino de teste para os processos filhos.

## Neon e evolução

- Obtenha as duas URLs na mesma branch Neon de desenvolvimento. `DATABASE_URL` alimenta o adapter da API. `DATABASE_URL_UNPOOLED` alimenta `prisma.config.ts`.
- Use `npm run prisma:deploy` para aplicar migrations existentes no destino confirmado. Use `npm run prisma:migrate -- --name nome` para desenvolver uma nova migration em banco dedicado. Se a role não puder criar shadow database, configure `shadowDatabaseUrl` para outro banco dedicado de desenvolvimento na configuração Prisma.
- Revise o SQL antes de aplicar mudanças. Os CHECKs personalizados estão no SQL e devem ser preservados em migrations futuras. Gere novamente o Prisma Client após mudanças no schema.
- Mantenha a integração em PostgreSQL local dedicado. O Compose usa dados efêmeros e o CI disponibiliza um serviço PostgreSQL próprio.

## Referências de imagens

A foto pessoal é persistida em `users.avatar_url` e `users.avatar_public_id`. `developer_profiles.avatar_url` continua independente e somente leitura no contrato de perfil. Upload de logo e capa de jogo permanece planejado e ainda depende dos identificadores de limpeza correspondentes. O [guia de upload](storage.md) descreve o contrato ativo e como preservar URLs externas e substituir imagens com segurança.
