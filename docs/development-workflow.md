# Fluxo de desenvolvimento

1. Comece por um caso de uso e identifique as regras, os dados e as autorizações.
2. Implemente DTOs separados dos modelos Prisma e registre códigos HTTP e formatos no Swagger.
3. Se alterar persistência, gere uma migration em banco dedicado de desenvolvimento, revise o SQL e regenere o Client.
4. Cubra regras com teste unitário, relações e transações com integração e contratos HTTP com E2E. Use a mesma configuração Jest para as três suítes.
5. Execute format, lint, typecheck, suites e build antes de abrir o PR. Inclua a motivação, os comandos executados e eventuais mudanças de schema.
6. Na revisão, verifique vazamento de dados em respostas, comportamento quando faltam campos opcionais e atualizações concorrentes. Use transações quando uma operação exigir atomicidade.

Para autenticação e autorização, cubra token inválido ou expirado, papel insuficiente e tentativa de editar jogo ou publicação alheia. O CI valida PRs e atualizações da branch principal usando PostgreSQL descartável. Mantenha segredos em variáveis de ambiente e arquivos locais ignorados.
