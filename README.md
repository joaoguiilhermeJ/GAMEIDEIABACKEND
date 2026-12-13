# Spaw Ideias API

Back-end NestJS do protótipo acadêmico Spaw Ideias.

- [Contexto do projeto](docs/PROJECT_CONTEXT.md)
- [Requisitos](docs/REQUIREMENTS.md)
- [Decisões de arquitetura](docs/DECISIONS.md)
- [Estado atual](docs/STATUS.md)
- [Fluxo de desenvolvimento](docs/development-workflow.md)
- [Diagramas](docs/diagrams/README.md)

## PostgreSQL local

No `.env` local, aponte `DATABASE_URL` e `DATABASE_URL_UNPOOLED` para `spaw_dev` e `TEST_DATABASE_URL` para `spaw_test`. Consulte o [guia de banco](docs/database.md) antes de aplicar migrations ou executar `npm run test:integration`.

## Pesquisa de jogos

Configure `RAWG_API_KEY` no `.env` do servidor. Com a API em execução, consulte a primeira página de até dez jogos pelo terminal ou pelo Swagger em `/api/v1/docs` no ambiente de desenvolvimento.

```sh
curl 'http://127.0.0.1:3000/api/v1/games/search?q=minecraft'
```

Consulte o [guia da RAWG](docs/rawg.md) para o contrato, os erros e a atribuição obrigatória em cada página que exibir dados ou imagens.
