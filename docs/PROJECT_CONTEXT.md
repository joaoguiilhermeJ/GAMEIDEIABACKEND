# Contexto do projeto

Spaw Ideias é o protótipo de TCC de uma plataforma web que centraliza ideias e feedback sobre jogos digitais. Jogadores contribuem com sugestões e discussões. Desenvolvedores, incluindo independentes, podem usar esse retorno para orientar a evolução dos jogos. Este repositório contém a API do protótipo.

## Mapa do back-end

| Local                                                                                                    | Responsabilidade                                                                     |
| -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| [`src/main.ts`](../src/main.ts) e [`src/configure-app.ts`](../src/configure-app.ts)                      | Inicialização, configuração HTTP compartilhada com E2E e Swagger em desenvolvimento. |
| [`src/app.module.ts`](../src/app.module.ts) e [`src/modules/`](../src/modules/)                          | Composição NestJS, liveness e infraestrutura de autenticação.                        |
| [`src/database/`](../src/database/), [`prisma/`](../prisma/) e [`prisma.config.ts`](../prisma.config.ts) | Integração Prisma/PostgreSQL, modelo, migrations e configuração da CLI.              |
| [`src/infrastructure/storage/`](../src/infrastructure/storage/)                                          | Validação, normalização e armazenamento de imagens em Cloudinary.                    |
| [`test/`](../test/) e [workflow de CI](../.github/workflows/ci.yml)                                      | Suítes unitária, E2E e de integração e configuração das verificações automatizadas.  |

A API usa NestJS, TypeScript, npm, Prisma e PostgreSQL em um monólito modular. O ambiente de desenvolvimento previsto usa Neon para dados relacionais. A entrega de imagens gerenciadas usa Cloudinary. As variáveis esperadas estão em [`.env.example`](../.env.example) e a versão local de Node está em [`.nvmrc`](../.nvmrc).

Os [requisitos](REQUIREMENTS.md) registram a proposta acadêmica e o escopo documentado. O [estado atual](STATUS.md) registra o que foi encontrado no checkout. O [índice de decisões](DECISIONS.md) aponta para os ADRs e guias técnicos existentes.
