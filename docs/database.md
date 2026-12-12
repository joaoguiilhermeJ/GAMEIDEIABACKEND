# Banco de dados

O schema utiliza UUID nativo e timestamps com fuso. Nomes físicos seguem snake_case. O modelo é composto por `users`, `developer_profiles`, `games`, `posts`, `comments`, `post_likes` e `comment_likes`. Perfis são opcionais para o usuário, com chave primária e estrangeira compartilhada. Campos descritivos complementares de perfil e jogo são opcionais.

A migration aplica unicidade de e-mail, unicidade do par de identificadores externos e chaves compostas para curtidas. Referências externas exigem os dois identificadores preenchidos ou ambos ausentes. Publicações exigem categoria, título e conteúdo. Uma IDEA sem jogo exige gênero. UPDATE e COMPLAINT exigem jogo. Toda publicação com jogo deriva o gênero do catálogo e mantém `posts.genre` nulo. Contagens usam relações.

Ao remover uma publicação, os comentários e curtidas associados são removidos em cascata. Jogos e autores com conteúdo associado têm exclusão restrita. Remover um perfil desvincula seu identificador dos jogos. As operações de exclusão devem ser definidas nos casos de uso antes de expor rotas.

A aplicação deve garantir papel DEVELOPER para criação de perfil e cadastro de jogo próprio, autorização por proprietário e normalização de e-mail. A exportação futura deve selecionar campos públicos explicitamente e neutralizar células interpretadas como fórmulas, incluindo prefixos `=`, `+`, `-`, `@`, tabulação e quebras de linha. Teste também o escaping CSV de aspas e delimitadores.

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

As URLs HTTPS dos avatares e capas gerenciados serão persistidas em `developer_profiles.avatar_url` e `games.image_url`. A implementação dos endpoints incluirá uma migration incremental para os identificadores opcionais usados na limpeza. O [guia de upload](storage.md) descreve como preservar URLs externas e substituir imagens com segurança.
