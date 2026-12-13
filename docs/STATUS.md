# Estado atual

Verificação local em 12 de dezembro de 2026 sobre a base `1f1adfa` da branch `main`, com alterações de trabalho.

## Implementado no checkout

- `GET /api/v1/health` retorna `{"status":"ok"}` e verifica liveness do processo. Swagger é configurado em `/api/v1/docs` no ambiente de desenvolvimento.
- `GET /api/v1/games/search?q=minecraft` consulta a [RAWG](rawg.md) sem persistência. A primeira página traz até dez itens. Cadastro de jogos e vínculos com publicações permanecem pendentes.
- Configuração de ambiente, Helmet, CORS por origem configurada, validação de entradas, filtro de erros e rate limit global estão ligados à aplicação. Há um tipo compartilhado para respostas paginadas.
- O módulo `auth` fornece Argon2id e JWT HS256 com validade de 15 minutos. Cadastro, login e guards de autenticação e autorização continuam pendentes.
- O schema e a migration inicial definem sete tabelas, com chaves, relações e restrições descritas no [guia de banco](database.md). A presença da migration no Git atesta sua definição.
- O `StorageModule` fornece upload e exclusão por identificador do namespace e da finalidade esperados. A integração existe como módulo isolado, sem importação no `AppModule` ou em módulo de negócio ativo. As rotas e a troca de referências continuam planejadas.
- O checkout inclui testes unitários de saúde, ambiente, senha e armazenamento com mocks, E2E de saúde e comportamento HTTP e integração de relações e restrições do banco.

## Verificação da pesquisa RAWG

Com Node 22.22.2, passaram `npm run lint`, `npm run typecheck`, `npm run build`, Prettier dos arquivos TypeScript alterados, `npm run test:unit` (33/33) e `npm run test:e2e` (22/22). Os 24 testes de jogos usam mocks e cobrem validação, respostas válidas e vazias, falhas externas, timeout, chave ausente, proteção de logs e respostas e rejeição de imagens `blob:`. A revisão e a auditoria aprovaram a correção que exige HTTPS.

Antes do ajuste de protocolo das imagens, uma consulta manual do serviço à RAWG por `minecraft` retornou dez jogos. A suíte de integração com banco não foi executada nesta etapa sem persistência.

## Verificação do PostgreSQL e Prisma

**Etapa 2 concluída no Fedora em 12 de dezembro de 2026.** No [PostgreSQL local](database.md#postgresql-local) 18.6 em `localhost:5432`, `DATABASE_URL` e `DATABASE_URL_UNPOOLED` apontavam para `spaw_dev` e `TEST_DATABASE_URL` para `spaw_test`. Os dois bancos estavam vazios e sem histórico de migrations. O Neon permaneceu fora da validação.

A migration `20261130000000_init` foi aplicada em `spaw_dev` por `npm run prisma:deploy` e em `spaw_test` por `npm run test:integration`. Em ambos, `prisma migrate status` confirmou o histórico atualizado e `prisma migrate diff` não encontrou diferenças em relação ao schema. A inspeção confirmou sete chaves primárias, dez estrangeiras e quatro CHECKs por banco. As sete tabelas de negócio ficaram sem registros após a validação. O `PrismaService` consultou todas em `spaw_dev`. O DER não explicita a unicidade conjunta de `external_source` e `external_id` presente no schema e no SQL.

Com Node 22.22.2 e Prisma 7.8.0, passaram `npm run prisma:validate`, `npm run lint`, `npm run typecheck`, `npm run build`, `npm run test:unit` (33/33), `npm run test:e2e` (22/22) e `npm run test:integration` (8/8 exclusivamente em `spaw_test`). A validação preliminar em cluster temporário, já encerrado, também confirmou a geração do Prisma Client e o ajuste dos testes de CHECK para ler o SQLSTATE `23514` em `meta.driverAdapterError.cause.originalCode` do erro `P2010`.

## Lacunas e divergências

| Evidência                                                                                                                                                 | Consequência                                                                                                                                                |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Os objetivos acadêmicos incluem recomendações por preferências e redirecionamento de ideias repetidas. O schema e a API ainda carecem dessas capacidades. | Definições funcionais e implementação pendentes.                                                                                                            |
| A arquitetura e os guias descrevem módulos de negócio, exportação e troca de imagens. Os controllers ativos cobrem saúde e pesquisa externa.             | Tratar as capacidades descritas como planejadas e conferir os [requisitos](REQUIREMENTS.md).                                                                |
| O plano Cloudinary prevê `avatar_public_id` e `image_public_id`. A migration inicial e o schema atual possuem os campos de URL.                           | A persistência de identificadores e a limpeza associada à substituição dependem de implementação futura.                                                    |
| O PDF alterna entre “Spaw Ideia”, “Spaw Ideias” e “Spawn Ideias”.                                                                                         | A documentação do back-end usa “Spaw Ideias”, conforme o nome adotado na API.                                                                               |
| O ADR 001 registra a branch principal como questão em aberto no ambiente de origem.                                                                       | Este checkout confirmou `main`.                                                                                                                             |
| O CI chama `npm ci` e este checkout carece de `package-lock.json` versionado.                                                                             | A instalação reproduzível pelo CI permanece pendente de verificação.                                                                                        |
| A pasta de diagramas continha apenas o índice.                                                                                                            | O [DER de referência](diagrams/DER.md) documenta o modelo atual e a extensão prevista para Cloudinary. A revisão acadêmica do artefato permanece em aberto. |
