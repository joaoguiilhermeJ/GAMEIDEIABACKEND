# ADR 002 — Prisma e isolamento de conexões

Status: aceito.

O Prisma 7 gera código TypeScript em formato CommonJS, compatível com a aplicação NestJS. A API usa `@prisma/adapter-pg` e a URL pooled. A CLI usa a URL direta. Validação e geração aceitam ambiente sem URL. Migrações exigem destino explícito.

A conexão da API abre sob demanda. Liveness indica que o processo responde. Os testes de integração usam banco local dedicado e migrations reais. Restrições de categoria e integridade de pares externos fazem parte do SQL da migration. Isso preserva invariantes mesmo em inserções fora da API.
