# Arquitetura

Uma aplicação NestJS e um PostgreSQL compõem o monólito modular. Os módulos são organizados por capacidade do produto. A aplicação pode ser compilada, testada e operada como uma unidade, o que se ajusta ao prazo acadêmico e mantém claras as fronteiras de negócio.

| Camada         | Responsabilidade                                                                         |
| -------------- | ---------------------------------------------------------------------------------------- |
| Interface HTTP | Controllers recebem DTOs validados, escolhem códigos HTTP e produzem DTOs de resposta.   |
| Aplicação      | Services executam casos de uso, verificam autorizações e delimitam as transações.        |
| Domínio        | Regras e tipos independentes do HTTP quando o caso de uso tiver complexidade suficiente. |
| Persistência   | PrismaService e consultas locais ao módulo aplicam a modelagem e as restrições do banco. |

Comece com controller, DTO e service. Isole consultas quando sua complexidade ou reutilização justificar. Para regras mais complexas, organize o módulo em `domain`, `application`, `infrastructure` e `presentation`. Exporte somente os serviços que outros módulos precisam e mantenha dependências unidirecionais.

| Módulo         | Responsabilidade                                                 |
| -------------- | ---------------------------------------------------------------- |
| `auth`         | Cadastro de `PLAYER`, login, JWT HS256 e recuperação de senha.   |
| `users`        | Identidade e dados de conta.                                     |
| `developers`   | Perfil próprio e promoção a `DEVELOPER`.                         |
| `games`        | Jogos independentes e referências externas.                      |
| `posts`        | Categorias, publicações, filtros e ordenação.                    |
| `comments`     | Comentários de publicações.                                      |
| `interactions` | Curtidas e contagens derivadas.                                  |
| `exports`      | CSV de publicações públicas para desenvolvedores.                |
| `health`       | Liveness do processo, independente de conectividade com o banco. |

Crie os diretórios de cada módulo planejado ao implementar seu primeiro caso de uso. Swagger e configuração HTTP ficam no bootstrap compartilhado pelos testes E2E. Erros retornam `statusCode`, `message` e, para validação, `details` com códigos por campo. Para endpoints paginados, use `items` e `pagination` com `page` de base 1, `pageSize`, `totalItems` e `totalPages`.

O `JwtAuthGuard` protege `GET /api/v1/auth/me` e as rotas autenticadas dos módulos. Exige um único cabeçalho `Authorization: Bearer <accessToken>` e verifica a assinatura HS256, a expiração e as quatro claims do login (`sub` UUID v4, `sv` inteiro não negativo, `iat` e `exp` com intervalo de 900 segundos). O guard consulta a conta por `sub`, compara `sv` com `sessionVersion` e atribui somente a identidade pública a `request.user`. JWT legado sem `sv` vale apenas enquanto a conta estiver na versão zero. Credencial inválida, revogada ou conta ausente gera `401`. Ambientes publicados devem exigir HTTPS.

A [recuperação de senha](../password-recovery.md) consome o token, troca o hash Argon2id e incrementa a versão de sessão na mesma transação, revogando JWTs anteriores. A entrega permanece indisponível com `503` até a integração de um provedor; veja o [ADR 005](decisions/005-recuperacao-senha.md).

O módulo `developers` importa `AuthModule` e usa exclusivamente `request.user.id` para gravar e consultar o perfil. O papel é lido do banco a cada requisição protegida, de modo que o mesmo JWT reflete a [promoção transacional](../database.md). A criação está aberta a jogadores e a leitura e a edição dependem da propriedade do perfil. Nenhuma dessas rotas exige um `RolesGuard`.

Helmet e CORS são globais. Cada instância limita as requisições em memória por IP e rota a 120 por minuto, com limite específico de 10 por minuto no login. Atrás de proxy, configure confiança apenas nos saltos conhecidos antes de passar a identificar clientes por cabeçalhos encaminhados.

O módulo compartilhado de armazenamento valida e envia avatares e capas para o Cloudinary. Os módulos de negócio coordenam a autorização e a troca da referência no Neon. Consulte o [guia de upload](../storage.md).
