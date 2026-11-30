# Banco de dados

O schema utiliza UUID nativo e timestamps com fuso. Nomes físicos seguem snake_case. O modelo é composto por `users`, `developer_profiles`, `games`, `posts`, `comments`, `post_likes` e `comment_likes`. Perfis são opcionais para o usuário, com chave primária e estrangeira compartilhada. Campos descritivos complementares de perfil e jogo são opcionais.

A migration aplica unicidade de e-mail, unicidade do par de identificadores externos e chaves compostas para curtidas. Referências externas exigem os dois identificadores preenchidos ou ambos ausentes. Publicações exigem categoria, título e conteúdo. Uma IDEA sem jogo exige gênero. UPDATE e COMPLAINT exigem jogo. Toda publicação com jogo deriva o gênero do catálogo e mantém `posts.genre` nulo. Contagens usam relações.

Ao remover uma publicação, os comentários e curtidas associados são removidos em cascata. Jogos e autores com conteúdo associado têm exclusão restrita. Remover um perfil desvincula seu identificador dos jogos. As operações de exclusão devem ser definidas nos casos de uso antes de expor rotas.

A aplicação deve garantir papel DEVELOPER para criação de perfil e cadastro de jogo próprio, autorização por proprietário e normalização de e-mail. A exportação futura deve selecionar campos públicos explicitamente e neutralizar células interpretadas como fórmulas, incluindo prefixos `=`, `+`, `-`, `@`, tabulação e quebras de linha. Teste também o escaping CSV de aspas e delimitadores.

## Conexão e evolução

- Obtenha as duas URLs na mesma branch Neon de desenvolvimento. `DATABASE_URL` alimenta o adapter da API. `DATABASE_URL_UNPOOLED` alimenta `prisma.config.ts`.
- Use `npm run prisma:deploy` para aplicar migrations existentes no destino confirmado. Use `npm run prisma:migrate -- --name nome` para desenvolver uma nova migration em banco dedicado. Se a role não puder criar shadow database, configure `shadowDatabaseUrl` para outro banco dedicado de desenvolvimento na configuração Prisma.
- Revise o SQL antes de aplicar mudanças. Os CHECKs personalizados estão no SQL e devem ser preservados em migrations futuras. Gere novamente o Prisma Client após mudanças no schema.
- O Compose sobe PostgreSQL com dados efêmeros em loopback. O runner de integração sobrescreve a URL direta e exige um host local com banco `spaw_test`. Para outro servidor local dedicado, informe `TEST_DATABASE_URL` com a porta correspondente. O CI executa a mesma suíte com um serviço PostgreSQL próprio.

## Referências de imagens

As URLs HTTPS dos avatares e capas gerenciados serão persistidas em `developer_profiles.avatar_url` e `games.image_url`. A implementação dos endpoints incluirá uma migration incremental para os identificadores opcionais usados na limpeza. O [guia de upload](storage.md) descreve como preservar URLs externas e substituir imagens com segurança.
