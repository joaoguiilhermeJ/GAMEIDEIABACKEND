# Spaw Ideias API

Back-end NestJS do protótipo acadêmico Spaw Ideias.

## Pesquisa de jogos

Configure `RAWG_API_KEY` no `.env` do servidor. Com a API em execução, consulte a primeira página de até dez jogos pelo terminal ou pelo Swagger em `/api/v1/docs` no ambiente de desenvolvimento.

```sh
curl 'http://127.0.0.1:3000/api/v1/games/search?q=minecraft'
```

Consulte o [guia da RAWG](docs/rawg.md) para o contrato, os erros e a atribuição obrigatória em cada página que exibir dados ou imagens.
