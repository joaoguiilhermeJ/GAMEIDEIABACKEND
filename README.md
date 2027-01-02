# Spaw Ideias API

Back-end NestJS do protótipo acadêmico Spaw Ideias.

- [Contexto do projeto](docs/PROJECT_CONTEXT.md)
- [Requisitos](docs/REQUIREMENTS.md)
- [Decisões de arquitetura](docs/DECISIONS.md)
- [Estado atual](docs/STATUS.md)
- [Fluxo de desenvolvimento](docs/development-workflow.md)
- [Diagramas](docs/diagrams/README.md)
- [Publicação no Render com Neon](docs/render.md)
- [Auditoria e integração com o front-end](docs/integration-audit.md)
- [Recuperação de senha — etapa 1](docs/password-recovery.md)

## PostgreSQL local

No `.env` local, aponte `DATABASE_URL` e `DATABASE_URL_UNPOOLED` para `spaw_dev` e `TEST_DATABASE_URL` para `spaw_test`. Consulte o [guia de banco](docs/database.md) antes de aplicar migrations ou executar `npm run test:integration`.

## Cadastro de usuários

Envie `POST /api/v1/auth/register` com `Content-Type: application/json`. A rota é pública e aceita somente os três campos obrigatórios abaixo. O Swagger está disponível em `/api/v1/docs` no ambiente de desenvolvimento.

| Campo      | Regra                                                                                                                                                                    |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `name`     | De 1 a 100 caracteres, com pelo menos um caractere que não seja espaço em branco. O servidor remove espaços nas extremidades antes de salvar.                            |
| `email`    | E-mail válido. O servidor remove espaços nas extremidades e salva o endereço em minúsculas.                                                                              |
| `password` | De 15 a 128 caracteres, com pelo menos um caractere que não seja espaço em branco. O servidor preserva os espaços ao calcular o hash Argon2id e armazena somente o hash. |

A resposta `201 Created` contém apenas `id`, `name`, `email` e `role`. O papel é sempre `PLAYER`. O cadastro não emite token.

Dados inválidos ou campos extras, inclusive `role`, resultam em `400`. Um e-mail já cadastrado após normalização gera `409`. O cadastro aceita até dez tentativas por minuto por IP e instância; exceder a cota gera `429`. Hash e verificação de senha compartilham capacidade de duas operações simultâneas por instância; excesso temporário gera `503`, sem reduzir os parâmetros do Argon2id. Falhas internas geram `500` sem detalhes técnicos. Os erros incluem `statusCode` e `message`. Erros de validação também incluem `details` com códigos por campo.

## Recuperação de senha

O back-end oferece `POST /api/v1/auth/forgot-password` e `POST /api/v1/auth/reset-password`, com token de uso único e revogação dos JWTs anteriores. Nesta etapa, a solicitação retorna `503` em qualquer ambiente porque não há provedor real de e-mail. Consulte os [contratos e as pendências para integrar o Resend](docs/password-recovery.md).

## Pesquisa de jogos

Configure `RAWG_API_KEY` no `.env` do servidor. Com a API em execução, consulte a primeira página de até dez jogos pelo terminal ou pelo Swagger em `/api/v1/docs` no ambiente de desenvolvimento.

```sh
curl 'http://127.0.0.1:3000/api/v1/games/search?q=minecraft'
```

Consulte o [guia da RAWG](docs/rawg.md) para o contrato, os erros e a atribuição obrigatória em cada página que exibir dados ou imagens.

## Saúde e testes públicos

`GET /api/v1/health` verifica o processo. `GET /api/v1/health/ready` retorna `{"status":"ok","database":"up"}` quando o PostgreSQL responde e `503` sanitizado em falha ou timeout. O Render usa a readiness; RAWG e Cloudinary opcionais não fazem parte dessa consulta.

O [roteiro Bash](scripts/public-smoke.sh) usa apenas leitura por padrão e exige confirmação explícita da base antes de criar dados sintéticos. Veja [execução, limites e testes de provedores reais](docs/integration-audit.md#roteiro-funcional-reutilizável).
