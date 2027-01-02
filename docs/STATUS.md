# Estado atual

Verificação mais recente em 2 de janeiro de 2027 na branch `feature/password-recovery`, criada de `origin/main` (`7e339e5`). Código e testes verificados em `bdcaf81`. O checkout estava limpo antes da tarefa. Os registros anteriores abaixo preservam a evidência histórica de cada etapa.

## Recuperação de senha — etapa 1 — 02/01/2027

**Estrutura aprovada localmente; entrega real de e-mail pendente da etapa 2.** Implementados os [contratos de recuperação](password-recovery.md), token de 256 bits persistido somente como SHA-256, validade de 15 minutos, substituição e consumo único concorrente. O reset usa Argon2id e revoga JWTs anteriores pela versão de sessão, na mesma transação. O provider padrão retorna `503` para qualquer e-mail válido antes de consultar a conta; simulação de entrega existe somente nos testes. Revisão independente e auditoria defensiva aprovaram a versão sem achados impeditivos.

Com Node **22.22.2**, passaram:

| Comando                                                                                     | Evidência                                                                                   |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `npm run test:coverage`                                                                     | 151 unitários em 18 suítes; 88,59% das linhas e 87,88% dos statements. Executa `test:unit`. |
| `npm run test:e2e`                                                                          | 221 testes HTTP em 14 suítes.                                                               |
| `npm run test:integration`                                                                  | 48 testes em 13 suítes, PostgreSQL real e runner oficial.                                   |
| `npm run test:smoke-script`                                                                 | 2 testes.                                                                                   |
| `npm run lint`, `npm run typecheck`, `npm run build`, `npm run format:check`                | Aprovados.                                                                                  |
| `npm run prisma:validate`, `npm run prisma:generate`                                        | Schema válido e Client 7.10.1 gerado.                                                       |
| `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` | Sem divergência entre banco local e schema.                                                 |
| `git diff origin/main --check`                                                              | Aprovado, incluindo arquivos novos.                                                         |

São **422 testes distintos**, sem somar execuções direcionadas ou repetidas. A cobertura de linhas de `PasswordRecoveryService` foi de 97,77%; a de `JwtAuthGuard`, 100%. As integrações comprovam troca real de senha, rejeição da senha antiga, revogação de JWTs atuais e legados, solicitações e resets concorrentes, expiração durante o hash, rollback e limpeza condicional após falha de entrega. O caso HTTP em produção mantém o provider padrão e comprova `503` uniforme sem consulta à conta.

Todas as conexões foram fixadas no `spaw_test` descartável em loopback, porta 55447, PostgreSQL **18.6**. O ensaio incremental aplicou somente `20270102000000_password_recovery` sobre as três migrations anteriores, preservando usuário e foto sintéticos, versão inicial zero e os seis CHECKs. Após remover apenas uma linha em branco extra da migration, a versão final `bdcaf81` recebeu nova instalação das quatro migrations em banco vazio e repetiu os 48 testes pelo runner oficial, com sucesso. A conferência do QA registrou zero usuários e tokens residuais; o cluster foi encerrado após a validação. O ajuste de Prettier em um teste também foi somente de formatação, sem mudança semântica.

O [ADR 005](architecture/decisions/005-recuperacao-senha.md) registra os bloqueios por conta e a versão de sessão. Os limites de requisição são locais à instância; entrega assíncrona, proteção distribuída e tratamento operacional do provedor ficam para a próxima etapa. Não houve alteração de `.env`, front-end ou DER, acesso ao Neon, integração de serviços externos de e-mail ou deploy.

## Auditoria final e preparação para integração — 31/12/2026

**Aprovado localmente; publicação e integração visual pendentes.** Versão verificada de código/testes: `aebb6e9` (produção `7e795c9`, perfis públicos `2affc7d`), com base em `71b168b`. A auditoria confirmou a composição dos módulos de autenticação, perfis, jogos/RAWG, publicações, comentários/curtidas, follows e avatares. As correções acrescentaram descoberta pública de desenvolvedores, filtro público de jogos por desenvolvedor, readiness do PostgreSQL, limites operacionais de produção e o roteiro Bash. O [registro da auditoria e contrato para Fernanda](integration-audit.md) detalha as adaptações do front-end. Não houve alteração de `.env`, schema, DER ou migrations.

Revisor independente e auditoria defensiva aprovaram a implementação. Um achado P2 no script, que aceitava comparações CORS por prefixo e tokens incompletos no preflight, foi corrigido, coberto por cenários negativos e reaprovado. A API preserva JWT HS256, consulta do papel atual, autorização por proprietário, validações restritivas, seleção pública de campos e SQL parametrizado.

Com Node **22.22.2**, passaram:

| Comando                                                                      | Evidência                                                                                     |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `npm run test:coverage`                                                      | 130 unitários em 17 suítes; 87,74% das linhas e 86,97% dos statements. Executa `test:unit`.   |
| `npm run test:e2e`                                                           | 190 testes HTTP em 13 suítes, com mocks de persistência/provedores.                           |
| `npm run test:integration`                                                   | 38 testes em 12 suítes, com PostgreSQL local real e runner oficial.                           |
| `npm run test:smoke-script`                                                  | 2 testes com servidor simulado, incluindo recusas de escrita sem confirmação e CORS inválido. |
| `npm run prisma:validate` e `npm run prisma:generate`                        | Schema válido e Client 7.10.1 gerado.                                                         |
| `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build` | Aprovados.                                                                                    |

São **360 testes automatizados distintos**, sem somar novamente os testes direcionados da implementação. As três URLs de conexão foram fixadas no `spaw_test` descartável em loopback, porta 55445; o runner aplicou somente as três migrations existentes nesse banco. O ensaio incremental separado aplicou `init` e `user_avatar`, depois apenas `developer_follows`, preservando dados sintéticos e os seis CHECKs. O schema desse ensaio foi removido; o cluster PostgreSQL descartável foi encerrado após a validação.

O coordenador validou instalação limpa por `npm ci --include=dev`, geração/validação Prisma e build em diretório temporário sem `.env`, além do Blueprint contra o schema oficial do Render. A validação real de `npm start` em produção local, porta 48579, passou 12 etapas no modo de leitura e 52 etapas na execução com `--write`, incluindo as leituras iniciais e o resumo final; as 52 etapas não correspondem somente a mutações. Restaram somente duas contas sintéticas locais; jogos, publicações, comentários e follows criados foram removidos. Swagger retornou 404; preflights PATCH/PUT aceitaram as origens Next.js local e Vercel configuradas. RAWG sem chave retornou 503 sanitizado, sem consultar o provedor.

Na prova de falha real do banco local, `/health/ready` passou de 200 para 503 enquanto `/health` permaneceu 200; reiniciar o PostgreSQL restaurou a readiness a 200. `SIGTERM` encerrou a aplicação em menos de cinco segundos, fechou a porta e liberou suas conexões PostgreSQL. O término do processo npm com 143 correspondeu ao sinal enviado.

RAWG e Cloudinary reais **não foram revalidados** nesta auditoria. Não houve acesso ao Neon, migration remota ou deploy. A aprovação local não comprova o estado do schema no Neon, a topologia de proxy do Render ou o serviço publicado. Seguem [pendências classificadas](integration-audit.md#pendências) e [passos de publicação](render.md).

Os três commits de código/testes foram preparados após a aprovação do QA. O push dos três commits foi concluído em `origin/feature/final-integration-audit` (`aebb6e9`); novo fetch confirmou três commits à frente e nenhum atrás da `main` remota. O [PR #10](https://github.com/joaoguiilhermeJ/GAMEIDEIABACKEND/pull/10) permanece aberto para `main`. Quatro commits foram enviados até a versão documental `d9e299a169be6463e782ad80bdeb57a824c362f3`; o [CI remoto, execução 28](https://github.com/joaoguiilhermeJ/GAMEIDEIABACKEND/actions/runs/53053891681), aprovou esse commit. A versão de código/testes verificada localmente permanece `aebb6e9`; a atualização seguinte altera somente este registro documental. Não houve merge nem deploy.

## Preparação para publicação das etapas 3.8 e 3.9

O fetch confirmou `HEAD = origin/main = d146abe` antes dos commits, com 22 arquivos restritos à recuperação de follows/avatares. Revisão independente e auditoria final aprovadas, sem impedimentos nem segredos encontrados. Na revalidação com Node 22.22.2, passaram **188 testes** (151 direcionados em 11 suítes e 37 integrações em 11 suítes), geração/validação Prisma, lint, typecheck, build, formatação e `git diff --check`. PostgreSQL foi limitado ao `spaw_test` dedicado em loopback, porta 55443; o ensaio incremental em schema descartável também passou: após `init` e `user_avatar`, o Prisma aplicou somente `developer_follows`, apesar do timestamp anterior, preservando usuários, foto e logo existentes. A nova relação funcionou e os seis CHECKs permaneceram presentes. O schema temporário foi removido e o schema `public` ficou sem resíduos.

O usuário informou que já validou a autenticação real do Cloudinary e o upload de avatar pela API. Esse é um relato de validação manual do usuário; os testes automatizados continuam usando mocks. A equipe não acessou Cloudinary nem Neon nesta preparação e preservou `.env`. Front-end não verificado; permanece a limitação de upload órfão quando a confirmação de escrita é incerta.

Publicação pendente por autenticação/permissão de escrita. Os três commits locais de follows, avatares e documentação estão organizados; push e abertura de PR não foram concluídos, sem alteração remota de branch. É necessário restaurar a autenticação Git ou autorizar a integração GitHub para escrita. A implementação e as verificações locais permanecem aprovadas.

## Recuperação das etapas 3.8 e 3.9

Follows e avatares pessoais foram recuperados de `../TCC BACKEND`, preservando a pasta original e comparando os conteúdos antes da transferência. As etapas 3.5, 3.6 e 3.7 já incorporadas à main ficaram intactas. Os dois serviços e a migration de follows foram aproveitados integralmente; o upload recebeu limite específico de dez requisições por minuto por IP e os testes foram ampliados.

A [etapa 3.8](REQUIREMENTS.md#seguir-desenvolvedores--etapa-38) oferece seguir/deixar de seguir e listas paginadas autenticadas. Acrescenta `DeveloperFollow`, suas relações e a migration `20261229000100_developer_follows`, com chave composta, cascatas e CHECK contra auto-follow. A [etapa 3.9](storage.md#foto-pessoal--contrato-ativo-da-etapa-39) oferece `GET`/`PUT`/`DELETE /api/v1/users/me/avatar`, multipart `photo`, para ambos os papéis. Reutiliza os campos e a migration `user_avatar` já presentes na main; a logo do perfil de desenvolvedor permanece separada e somente leitura. O DER de referência foi preservado e a diferença está registrada no [índice](diagrams/README.md).

Revisão independente de código e auditoria defensiva com `security-best-practices` aprovadas, sem impedimentos. Com Node 22.22.2 passaram **188 testes distintos**: 21 específicos (10 unitários, 7 HTTP e 4 integrações de follows/avatares) e 167 regressões. Comandos:

```sh
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath test/follows.unit.spec.ts test/avatars.unit.spec.ts
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath test/follows.e2e.spec.ts test/avatars.e2e.spec.ts test/posts.unit.spec.ts test/posts.e2e.spec.ts test/interactions.unit.spec.ts test/interactions.e2e.spec.ts test/developers.unit.spec.ts test/developers.e2e.spec.ts test/storage.unit.spec.ts
npm run test:integration
npm run lint
npm run typecheck
npm run build
npm run format:check
npm run prisma:validate
npm run prisma:generate
```

As duas execuções direcionadas somaram 10 e 141 testes; a integração completa somou 37 em 11 suítes. O runner oficial usou exclusivamente `spaw_test` em PostgreSQL descartável no loopback, porta 55443, com as três variáveis de conexão explicitamente locais. Aplicou `init`, `developer_follows` e `user_avatar` somente nesse banco. A inspeção confirmou os seis CHECKs e ausência de resíduos em usuários, perfis, follows e publicações; o cluster foi encerrado após a validação. Testes cobriram autenticação, seleção pública, paginação, cascatas, idempotência e disputa real de troca de avatar. Após os ajustes documentais, passaram novamente typecheck, build, lint e formatação. A conferência final do OpenAPI compilado aprovou as sete operações autenticadas, schemas de resposta, contrato multipart e cabeçalho de cache, sem rede ou banco. A ausência inicial do schema de resposta do GET de avatar foi corrigida somente nos metadados e a conferência repetida passou.

**Aprovado localmente.** Cloudinary e RAWG foram simulados; integração visual e provedor real não foram testados. Limitação herdada: confirmação incerta de escrita preserva arquivos e pode deixar upload órfão, sem reconciliação automática. Upload de logo/capa segue planejado. `.env` e Neon permaneceram intocados; não houve commit nem push.

## Preparação do Render

O [Blueprint](../render.yaml) passou pela leitura local de YAML, pela validação local com `jsonschema` contra o [schema oficial do Render](https://render.com/schema/render.yaml.json) e por revisão estática de código e segurança. O [guia de publicação](render.md) registra os passos futuros e as diferenças encontradas nos contratos do front-end. A revisão do schema e da migration confirmou sete tabelas, dez chaves estrangeiras e quatro CHECKs.

Em cópia limpa de `9e4ebec` sem `.env`, com Node 22.22.2 e npm 10.9.7, passaram `npm ci --include=dev` com cache offline e os scripts `prisma:validate`, `prisma:generate`, `build`, `lint`, `typecheck`, `format:check`, `test:unit` (63), `test:e2e` (91) e `test:coverage` (86,69% das linhas). A geração do Prisma 7.10.1 precisou de acesso a `binaries.prisma.sh`.

Com `npm start` em produção local na porta 48579 e URL PostgreSQL fictícia, a saúde retornou 200 e a documentação Swagger retornou 404. A origem permitida recebeu CORS, a outra ficou sem o cabeçalho e o preflight de PATCH retornou 204. Nenhum banco foi criado ou acessado nesta verificação. Ficaram pendentes a integração com PostgreSQL, a validação no Render e a publicação. Não foram executadas migrations.

## Implementado no checkout

- `GET /api/v1/health` verifica liveness do processo; `GET /api/v1/health/ready` verifica também a conexão PostgreSQL e é o health check do Render. Swagger é configurado em `/api/v1/docs` somente no ambiente de desenvolvimento.
- `GET /api/v1/games/search?q=minecraft` consulta a [RAWG](rawg.md) sem persistência. A primeira página traz até dez itens. O [catálogo local](games.md) oferece CRUD de jogos próprios, consulta pública paginada e resolução RAWG sob demanda para reutilização por publicações.
- O [módulo de publicações — etapa 3.6](posts.md) oferece criação de IDEA/UPDATE/COMPLAINT, feed e detalhes públicos, consulta de publicações próprias e edição/exclusão por autor. Reutiliza o resolver RAWG da etapa 3.5, com filtros de categoria, gênero e jogo, ordenação por data/curtidas e contagens de interações.
- O [módulo de interações — etapa 3.7](interactions.md) oferece comentários paginados e curtidas idempotentes, com estado por conta e contagens reais.
- Configuração de ambiente, Helmet, CORS por origem configurada, validação de entradas, filtro de erros e rate limit global estão ligados à aplicação. Há um tipo compartilhado para respostas paginadas.
- `POST /api/v1/auth/register` cria um `PLAYER` com e-mail normalizado e hash Argon2id. Veja o [contrato de cadastro](../README.md#cadastro-de-usuários).
- `POST /api/v1/auth/login` verifica a senha com Argon2id e emite JWT HS256 com validade de 15 minutos.
- A [recuperação de senha](password-recovery.md) oferece solicitação e reset com tokens de uso único e revogação de sessões; solicitar permanece indisponível (`503`) até a integração de um provedor real.
- `GET /api/v1/auth/me` exige um JWT Bearer e retorna somente `id`, `name`, `email` e `role` da conta atual.
- O módulo `developers` permite criar, consultar e editar o [próprio perfil](REQUIREMENTS.md#perfil-de-desenvolvedor), além de listar e consultar [perfis públicos](REQUIREMENTS.md#descoberta-pública-de-desenvolvedores). A criação promove a conta a `DEVELOPER`.
- O schema atual define nove tabelas com chaves, relações e restrições descritas no [guia de banco](database.md), incluindo `developer_follows` e `password_recovery_tokens`. As quatro migrations foram verificadas em PostgreSQL local dedicado.
- O `StorageModule` fornece upload e exclusão por identificador do namespace e da finalidade esperados, integrado ao `AvatarsModule`. A foto pessoal tem rotas e substituição concorrente ativas; logo e capa permanecem planejadas.
- O checkout inclui testes unitários de saúde, ambiente, senha e armazenamento com mocks, E2E de saúde e comportamento HTTP e integração de relações e restrições do banco.

## Comentários e curtidas — etapa 3.7

Implementação na branch `feature/3.7-interactions`, criada de `origin/main` em `4336ed9`, que já integra o PR #7. O módulo local preexistente foi preservado no checkout original e usado como base em worktree separada. Apenas interações, sua composição na aplicação, cobertura e documentação pertinentes integram esta etapa. Nenhuma mudança de schema, DER ou migration foi necessária.

O [contrato HTTP](interactions.md) cobre criação e listagem de comentários por publicação, ordenação `recent`/`popular`, paginação e `GET`/`PUT`/`DELETE` de estado de curtida para publicações e comentários. Consultas aceitam JWT opcional com `Cache-Control: no-store`; credencial inválida informada gera `401`. Escritas exigem JWT e usam apenas o usuário da sessão. Respostas incluem contagens derivadas e `liked`, sem expor quem mais curtiu. A estratégia transacional está no [ADR 004](architecture/decisions/004-curtidas-concorrentes.md).

Com Node 22.22.2, passaram os testes direcionados abaixo, sem repetir toda a suíte:

```sh
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath test/interactions.unit.spec.ts test/interactions.e2e.spec.ts
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath test/interactions.e2e.spec.ts test/posts.unit.spec.ts test/posts.e2e.spec.ts
node node_modules/jest/bin/jest.js --runInBand --testMatch '**/*.integration.spec.ts' --runTestsByPath test/interactions.integration.spec.ts test/posts.integration.spec.ts
```

São **104 testes distintos aprovados**: 39 unitários/HTTP de interações, 9 integrações de interações, 48 unitários/HTTP de publicações e 8 integrações de publicações. A suíte HTTP de interações foi repetida apenas após acrescentar dois testes de contrato/autenticação; a contagem de 104 não duplica execuções. Passaram também `npm run lint`, `npm run typecheck`, `npm run build`, `npm run format:check`, geração Prisma e `git diff --check`.

As integrações usaram somente `spaw_test` em PostgreSQL descartável em loopback (porta 55441), com as duas migrations já versionadas no PR #7. Cobriram curtidas repetidas, concorrência entre contas, intercalamento de `PUT`/`DELETE` mesmo sem curtida inicial, preservação de curtidas alheias, paginação/desempate, estado por observador, alvos/autores removidos e exclusão concorrente com cascatas. HTTP cobriu JWT ausente/inválido/expirado, conta removida, Authorization vazio, ambos os papéis, entrada extra e identidade forjada, UUID, conteúdo, paginação, ordenação, cache e Swagger. Revisão de código e segurança realizada pelo coordenador, sem subagentes.

Nenhum acesso ao Neon ou produção, nenhuma alteração de `.env` e nenhum segredo incluído. As demais alterações locais foram preservadas. A integração visual do front-end não foi executada. O CI do PR complementará a verificação local; nenhum merge automático será solicitado.

## Verificação do módulo de jogos em 30/12/2026

Implementação local preservada e complementada, com revisão de código e segurança feita pelo coordenador, sem subagentes. As escritas exigem JWT válido, papel atual `DEVELOPER` e propriedade no predicado SQL. Jogos externos ficam separados do catálogo de jogos próprios. A exclusão retorna `409` quando há publicações, usando a FK `ON DELETE RESTRICT` existente; não foram necessárias novas migrations ou mudanças no DER.

Com Node 22.22.2, passaram os comandos abaixo, limitados ao módulo solicitado:

```sh
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath test/games.unit.spec.ts test/games.e2e.spec.ts test/catalog.unit.spec.ts test/catalog.e2e.spec.ts test/rawg-resolver.unit.spec.ts
node node_modules/jest/bin/jest.js --runInBand --testMatch '**/*.integration.spec.ts' --runTestsByPath test/catalog.integration.spec.ts test/rawg-resolver.integration.spec.ts
npm run build
```

Resultado: 60 testes unitários/HTTP e 4 de integração aprovados. A integração usou `TEST_DATABASE_URL` exclusivamente em `spaw_test` num cluster PostgreSQL descartável em loopback, com as migrations existentes. Cobriu isolamento entre proprietários, filtros literais e gênero, paginação, exclusão com publicações, concorrência entre exclusão e publicação e deduplicação RAWG entre instâncias. Os testes HTTP cobriram token inválido/expirado, papel insuficiente, propriedade, validação e preservação da busca externa. A RAWG foi simulada; não houve consulta ao provedor real. O sandbox inicialmente bloqueou sockets com `EPERM`; a reexecução autorizada com sockets locais passou. `.env`, Neon e produção não foram alterados ou usados. As outras alterações locais não fazem parte desta validação.

## Preparação Git isolada da etapa 3.5 em 30/12/2026

A branch `feature/3.5-games` foi preparada em worktree separada a partir de `origin/main` (`7510cdc`). Contém apenas catálogo de jogos, extensão do cliente/resolvedor RAWG, testes e documentação relacionados. Publicações, avatares, follows, interações e suas mudanças de schema/migrations foram mantidos no checkout original, fora deste commit.

Na versão isolada passaram os 60 testes unitários/HTTP e 4 integrações de jogos/RAWG pelos comandos listados acima, além de `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run build` e `git diff --check`. O Prisma Client foi gerado a partir do schema da branch. Um novo PostgreSQL descartável em loopback recebeu somente a migration inicial para `spaw_test`; as duas migrations locais de outras funcionalidades não foram copiadas. Nenhum banco remoto ou `.env` foi utilizado.

## Verificação de publicações (etapa 3.6) em 30/12/2026

A base local de publicações foi preservada e complementada com DTOs de resposta tipados, contratos Swagger, validação explícita de textos e limite de inteiro seguro no identificador RAWG. Não houve alteração de schema, migrations, DER, autenticação, jogos ou módulos não relacionados nesta etapa. A composição existente do `AppModule` já inclui `PostsModule`. Revisão de código e segurança realizada pelo coordenador, em sequência e sem subagentes.

Com Node 22.22.2, passaram:

```sh
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath test/posts.unit.spec.ts test/posts.e2e.spec.ts test/games.unit.spec.ts test/games.e2e.spec.ts test/catalog.unit.spec.ts test/catalog.e2e.spec.ts test/rawg-resolver.unit.spec.ts
node node_modules/jest/bin/jest.js --runInBand --testMatch '**/*.integration.spec.ts' --runTestsByPath test/posts.integration.spec.ts test/rawg-resolver.integration.spec.ts
node node_modules/eslint/bin/eslint.js src/modules/posts/*.ts test/posts.*.spec.ts
npm run typecheck
npm run build
```

Resultado: **117 testes direcionados aprovados** — 48 unitários/HTTP de publicações, 60 regressões unitárias/HTTP de jogos/RAWG e 9 integrações (8 de publicações e 1 do resolver). Também passaram Prettier nos arquivos alterados e `git diff --check`. As integrações usaram somente `TEST_DATABASE_URL` no PostgreSQL descartável `spaw_test` em loopback, já migrado durante a etapa 3.5. O cluster foi encerrado após a validação. Nenhuma migration foi aplicada nesta etapa.

As evidências incluem todas as categorias; validação do estado final de edição; JWT ausente, inválido e expirado; conta removida; isolamento entre autores; paginação com desempate e páginas vazias; filtros literais e gênero derivado; ordenação por curtidas; retorno de dados públicos; contratos OpenAPI; exclusão em cascata de comentários e curtidas preservando jogos; CHECKs SQL; e conflito `409` em edição com associação obsoleta. Duas instâncias de publicações criaram conteúdo concorrente para o mesmo ID RAWG e reutilizaram uma única linha de jogo. Referência existente foi reutilizada com a rede indisponível.

RAWG simulada nos testes, sem consulta ao provedor real. A integração visual com o front-end não foi executada; os campos necessários estão descritos no [contrato HTTP](posts.md#dados-para-as-telas). `.env`, produção, Neon e Git remoto permaneceram fora das operações. As demais alterações locais foram preservadas e não integram a validação desta etapa. Status: aprovado localmente, sem falhas ou bloqueios nos critérios desta etapa.

## Versionamento integrado das etapas 3.5 e 3.6

A branch `integration/3.5-3.6` parte da `main` em `d10b845`, que já contém o commit de jogos `e6a3315` via PR #6. Esse commit é preservado no histórico, sem duplicação ou reescrita. O novo commit contém publicações, sua ligação ao `AppModule`, cobertura Jest e documentação pertinentes.

Para manter o código funcional de publicações idêntico ao checkout testado, a integração inclui o pré-requisito de persistência já existente: `User.avatarUrl`, `User.avatarPublicId` e a migration `20261229000200_user_avatar`, com seu CHECK manual. A consulta pública de autor usa `avatarUrl`. O identificador de limpeza acompanha a migration existente sem modificar seu SQL. Rotas de avatares, follows, interações e seus demais arquivos permanecem fora do PR e preservados no checkout original.

Uma tentativa anterior sem os campos de avatar passou no build, mas falhou em 5 das 8 integrações de publicações por `Unknown field avatarUrl` no modelo `User`. A integração atual versiona explicitamente esse pré-requisito, sem alterar o serviço para contorná-lo. Reutiliza a evidência dos 117 testes anteriores do checkout completo e os 64 testes de jogos isolados. As suítes completas não foram repetidas nesta preparação, conforme instrução do usuário; a validação da composição exata da branch fica a cargo do CI do novo PR. A aprovação anterior não deve ser confundida com um resultado de CI desta branch.

Nesta preparação, com Node 22.22.2, passaram `npm run lint`, `npm run build`, `npm run format:check`, `npm run prisma:validate`, `npm run prisma:generate` e `git diff --check`. A geração e a validação usaram URL local fictícia, sem conexão com banco. Fontes e SQL foram comparados byte a byte com o checkout local já testado.

Nenhuma migration foi aplicada nesta preparação. Neon, `.env` e arquivos sensíveis permaneceram fora das operações. O checkout original foi preservado; a organização ocorre em worktree separada. A aplicação da migration em ambiente persistente exige operação posterior autorizada. Nenhum merge automático será solicitado.

## Verificação do perfil de desenvolvedor (etapa 3.4)

### Verificação de 15/12/2026

Revisão, segurança e QA aprovaram a implementação local. A integração em PostgreSQL temporário `spaw_test` confirmou que duas criações concorrentes geram um `201` e um `409`. Com o mesmo JWT, `/api/v1/auth/me` retornou `DEVELOPER`. O teste também confirmou o isolamento entre contas e a reversão da promoção em caso de conflito na inserção. Após a limpeza, `users` e `developer_profiles` ficaram vazias.

Com Node 22.22.2, passaram `npm run lint`, `npm run typecheck`, `npm run format:check`, `npm run prisma:validate`, `npm run prisma:generate`, `npm run build` e `git diff --check`. Passaram 166 testes em `npm run test:unit` (63), `npm run test:e2e` (91) e `npm run test:integration` (12). O comando `npm run test:coverage` registrou 86,69% das linhas do conjunto medido. Em `DevelopersService`, a cobertura foi de 95,83% das linhas e 92,85% dos ramos. O comando `npm audit --omit=dev` encontrou zero vulnerabilidades.

### Revalidação para publicação em 28/12/2026

A revisão independente e a auditoria estática aprovaram o código. Com Node 22.22.2, passaram `npm run lint`, `npm run format:check`, `npm run prisma:validate` e `npm run prisma:generate`. Os 166 testes passaram, com 63 unitários, 91 E2E e 12 de integração em PostgreSQL temporário `spaw_test`. A cobertura de linhas foi de 86,69%.

O comando `npm audit --omit=dev` reportou duas ocorrências de gravidade alta associadas ao [alerta de mysql2](https://github.com/advisories/GHSA-f763-mv98-7rv9), dependência transitiva do Prisma. A atualização sugerida para Prisma 8 está fora do escopo da etapa 3.4 e permanece pendente.

## Verificação da identidade autenticada (etapa 3.3)

Na etapa 3.3, somente `GET /api/v1/auth/me` usava o `JwtAuthGuard`. A revisão e a auditoria de segurança aprovaram a implementação local. Os testes cobrem cabeçalhos duplicados, assinatura, algoritmo, expiração, claims e tentativas de substituir a identidade por outros dados da requisição. A integração HTTP confirmou cadastro, login, consulta com sucesso e rejeição do mesmo token com `401` após remover a conta de teste. O PostgreSQL local temporário `spaw_test` ficou com zero usuários após o rollback.

Na revalidação para publicação com Node 22.22.2 e npm 10.9.7, passaram `npm ci`, `npm run lint`, `npm run typecheck`, `npm run format:check`, `npm run prisma:validate`, `npm run prisma:generate`, `npm run build` e `git diff --check`. Passaram 132 testes em `npm run test:unit` (48), `npm run test:e2e` (73) e `npm run test:integration` (11). O comando `npm run test:coverage` registrou 85,47% das linhas do conjunto medido e, no guard, 100% das linhas e 84,21% dos ramos. O comando `npm audit --omit=dev` encontrou zero vulnerabilidades.

O usuário confirmou a validação manual da etapa 3.3 sem detalhar os cenários. Os 132 testes contabilizados são exclusivamente automatizados.

## Verificação do login com JWT (etapa 3.2)

O login aceita apenas `email` e `password`. A consulta usa o e-mail em minúsculas, sem espaços nas extremidades. A senha mantém os espaços e aceita de 1 a 128 caracteres, com pelo menos um caractere não branco. A resposta `200` usa `Cache-Control: no-store` e contém `accessToken`, `tokenType` igual a `Bearer` e `expiresIn` igual a 900 segundos. O token contém somente `sub` (ID do banco), `iat` e `exp`.

Na revalidação para publicação com Node 22.22.2 e npm 10.9.7, passaram `npm ci`, `npm run prisma:validate`, `npm run prisma:generate`, `npm run lint`, `npm run typecheck`, `npm run format:check`, `npm run build`, `git diff --check` e 104 testes. Foram 37/37 em `npm run test:unit`, 57/57 em `npm run test:e2e` e 10/10 em `npm run test:integration`. O comando `npm run test:coverage` registrou 83% das linhas do conjunto medido e 100% das linhas de `LoginService`. A integração usou exclusivamente o PostgreSQL local temporário `spaw_test`. O cadastro e o login usaram Argon2id real e a tabela `users` ficou vazia após o rollback.

Os testes cobrem assinatura e expiração, normalização, campos inválidos ou extras (`400`), credenciais inválidas (`401`), bloqueio da 11ª tentativa (`429`), falhas do banco (`500`), proteção de dados e regressão do cadastro. A revisão e a auditoria de segurança aprovaram a implementação local.

A instalação completa reportou 19 vulnerabilidades moderadas. A auditoria com `npm audit --omit=dev` não encontrou vulnerabilidades.

O usuário informou que realizou testes manuais de login, sem detalhar os cenários ou os resultados. A contagem de 104 testes inclui apenas as suítes automatizadas.

O login retorna o mesmo `401` para conta ausente e senha incorreta. Verificar um hash fictício na ausência da conta reduz diferenças de tempo sem garantir latências idênticas. O cadastro ainda indica duplicidade pelo `409`. O limite de 10 requisições de login por minuto por IP é local a cada instância e tem alcance limitado contra tentativas distribuídas. A validação exige ao menos 32 bytes em `JWT_SECRET` após remover espaços externos. A entropia depende da geração segura do segredo na implantação.

## Verificação do cadastro de usuários

Em 13 de dezembro de 2026, a revisão e a auditoria de segurança aprovaram a etapa 3.1 após a correção da validação de Unicode. E-mail ou senha com substitutos UTF-16 isolados geram HTTP 400 antes do hash e da persistência.

Na revalidação para publicação com Node 22.22.2, passaram `git diff --check`, `npm run lint`, `npm run typecheck`, `npm run build`, `npm run test:unit` (34/34), `npm run test:e2e` (41/41) e `npm run test:integration` (9/9). Os 84 testes incluem a rejeição de campos extras e senhas fracas, conflito de e-mail e tratamento de falhas de persistência sem expor dados sensíveis na resposta ou nos logs. O usuário também relatou sete testes manuais aprovados no ambiente local.

Após a formatação de `docs/DECISIONS.md` e `docs/PROJECT_CONTEXT.md`, `npm run format:check` passou em todo o projeto.

A integração usou exclusivamente `spaw_test` em PostgreSQL local temporário. O teste verificou o papel, a persistência e a verificação do hash Argon2id e o conflito de unicidade. Após o rollback, a tabela `users` permaneceu vazia. O DER e as migrations permaneceram inalterados.

### Publicação da etapa 3.1

O [PR #1](https://github.com/joaoguiilhermeJ/GAMEIDEIABACKEND/pull/1) foi aberto de `feature/auth-register` para `main` após a confirmação do push da implementação (`cb4c004`) e dos testes (`97e4c48`). O PR foi integrado à `main` em `40363b7`.

O [workflow de CI](../.github/workflows/ci.yml) é acionado por pull requests ou pushes para `main` e `master`. O push da branch de funcionalidade, por si só, não dispara esse workflow. Em uma cópia local isolada de `package.json`, `npm ci --dry-run --ignore-scripts --offline` falhou com `EUSAGE` por falta de lockfile. No commit `97e4c48`, a [execução do GitHub Actions](https://github.com/joaoguiilhermeJ/GAMEIDEIABACKEND/actions/runs/49174459261) falhou em `Run npm ci` no job `verify`, antes dos testes. Acompanhe as execuções posteriores no [PR #1](https://github.com/joaoguiilhermeJ/GAMEIDEIABACKEND/pull/1).

Com o novo `package-lock.json`, duas instalações limpas com `npm ci` (a segunda em modo offline) reproduziram a mesma árvore de dependências no Node 22.22.2 com npm 10.8.2. Passaram `npm run format:check`, `npm run lint`, `npm run prisma:validate`, `npm run prisma:generate`, `npm run typecheck`, `npm run build` e os testes unitários (34/34), E2E (41/41) e de integração (9/9, exclusivamente em `spaw_test`). A cobertura de linhas foi de 81,15%. O npm reportou 22 vulnerabilidades moderadas e 7 altas. As versões das dependências foram preservadas.

### Auditoria de dependências em 13/12/2026

O `npm audit` passou de 29 pacotes sinalizados (7 de gravidade alta e 22 moderada) para 19 moderados. O `npm audit --omit=dev` passou de 10 para zero. A árvore inicial incluía a CLI `prisma` como dependência de par de `@prisma/client`, mesmo com a omissão de dependências de desenvolvimento. Dos 16 avisos GHSA distintos, 15 foram resolvidos. As gravidades abaixo são individuais, enquanto o npm também contabiliza pacotes afetados indiretamente.

Entre as versões verificadas, `@nestjs/platform-express` 11.2.9 foi a primeira com Multer 2.5.0 e Prisma 7.10.1 foi a primeira com versões fixadas corrigidas de `mysql2` e `deepmerge-ts`. O NestJS passou de 11.1.28 para 11.2.9 e o Prisma de 7.8.0 para 7.10.1.

- **`@nestjs/platform-express → multer`** (2.2.0 → 2.5.0). A API não expõe upload multipart. Os riscos de negação de serviço envolviam nomes de campos [GHSA-wc9g-mqfw-jrwm](https://github.com/advisories/GHSA-wc9g-mqfw-jrwm) (alta), descritores vazados [GHSA-qfvm-cv95-jqjf](https://github.com/advisories/GHSA-qfvm-cv95-jqjf) (alta), índices excessivos [GHSA-535w-7cp7-47q4](https://github.com/advisories/GHSA-535w-7cp7-47q4) (alta), gravações órfãs [GHSA-3pph-fpjx-jg34](https://github.com/advisories/GHSA-3pph-fpjx-jg34) (moderada) e filtros pendentes [GHSA-q7qp-rjg7-q26m](https://github.com/advisories/GHSA-q7qp-rjg7-q26m) (alta). A corrida no filtro assíncrono permitia contornar o limite de tamanho [GHSA-qvfw-j98x-7q72](https://github.com/advisories/GHSA-qvfw-j98x-7q72) (baixa).
- **`prisma → mysql2`** (3.15.3 → 3.24.4). Rebaixamento da autenticação com exposição de credenciais [GHSA-3f6p-5ww8-9rcr](https://github.com/advisories/GHSA-3f6p-5ww8-9rcr) (alta) e esgotamento de recursos na descompressão [GHSA-rgwj-5xj2-c3m3](https://github.com/advisories/GHSA-rgwj-5xj2-c3m3) (moderada). A API usa PostgreSQL.
- **`prisma → @prisma/config → deepmerge-ts`** (7.1.5 → 8.0.2). Objetos recursivos podiam esgotar a pilha [GHSA-ggr8-5vv4-36mx](https://github.com/advisories/GHSA-ggr8-5vv4-36mx) (alta). A configuração da CLI é local.
- **`prisma → @prisma/config → effect`** (3.20.0 → 3.22.1). Expressões regulares geradas por `Schema.TemplateLiteral` podiam consumir CPU excessiva [GHSA-7589-6fvf-x4pw](https://github.com/advisories/GHSA-7589-6fvf-x4pw) (alta). A API não usa esse gerador de expressões nos DTOs. O override limita-se a `@prisma/config@7.10.1`, pois esse pacote ainda exige exatamente `effect@3.20.0`. Reavaliar sua necessidade na próxima atualização do Prisma.
- **`prisma → @prisma/dev → @hono/node-server`** (1.19.11 removido). A API usa Express. No servidor de desenvolvimento, barras repetidas [GHSA-92pp-h63x-v22m](https://github.com/advisories/GHSA-92pp-h63x-v22m) (moderada), dupla decodificação [GHSA-rmxm-3fg6-px4f](https://github.com/advisories/GHSA-rmxm-3fg6-px4f) (moderada) e barras invertidas [GHSA-jpvv-r467-5p4w](https://github.com/advisories/GHSA-jpvv-r467-5p4w) (moderada) podiam contornar controles de acesso. No Windows havia risco de acesso fora do diretório estático [GHSA-frvp-7c67-39w9](https://github.com/advisories/GHSA-frvp-7c67-39w9) (moderada).
- **`prisma → @prisma/dev → valibot`** (1.2.0 → 1.4.2). Propriedades herdadas podiam provocar exceções em `flatten()` [GHSA-5qjj-4xww-7phc](https://github.com/advisories/GHSA-5qjj-4xww-7phc) (moderada). A API valida DTOs com `class-validator`.
- **`jest → @jest/core → @jest/reporters → glob`** (7.2.3 mantido). O único aviso residual [GHSA-c6wh-w8c3-cv3g](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g) (moderada) se propaga pela árvore de testes. Um padrão absoluto de exclusão pode ser ignorado quando `cwd` ou `root` contém chaves. Essa combinação não está configurada no projeto. A correção começa em `glob@14.0.6`, fora da faixa suportada pelo Jest 29 e por `ts-jest → @jest/transform → babel-plugin-istanbul → test-exclude`. Manter Jest 29.7.0 sem o downgrade para 25 sugerido pelo npm e acompanhar a atualização de `glob` nas duas cadeias.

Com Node 22.22.2 e npm 10.8.2, passaram `npm ci`, `npm ls --all`, `npm run prisma:validate`, `npm run prisma:generate`, `npm run lint`, `npm run typecheck`, `npm run format:check` e `npm run build`. Passaram 34/34 testes unitários, 41/41 E2E e 9/9 de integração com rollback em `spaw_test`. A cobertura de linhas foi de 81,15%. Consulte as verificações remotas no [PR #1](https://github.com/joaoguiilhermeJ/GAMEIDEIABACKEND/pull/1).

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
| Exportação, upload de logo/capa e recomendações ainda não possuem contratos ativos.                                                                       | Manter essas capacidades como planejadas; follows e foto pessoal estão implementados conforme os [requisitos](REQUIREMENTS.md).                             |
| Foto pessoal já possui URL e identificador em `users`; logo do perfil e capa ainda não possuem identificadores de limpeza.                                | Implementar futuramente persistência e troca de logo/capa; falhas de confirmação da foto pessoal podem deixar uploads órfãos.                               |
| O PDF alterna entre “Spaw Ideia”, “Spaw Ideias” e “Spawn Ideias”.                                                                                         | A documentação do back-end usa “Spaw Ideias”, conforme o nome adotado na API.                                                                               |
| O ADR 001 registra a branch principal como questão em aberto no ambiente de origem.                                                                       | Este checkout confirmou `main`.                                                                                                                             |
| A pasta de diagramas continha apenas o índice.                                                                                                            | O [DER de referência](diagrams/DER.md) documenta o modelo atual e a extensão prevista para Cloudinary. A revisão acadêmica do artefato permanece em aberto. |
